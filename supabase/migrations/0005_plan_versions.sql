-- ============================================================
-- 0005_plan_versions.sql
-- 首期 F12：确认蓝图 → 蓝图版本 + 第 1 周任务
-- 版本按用户递增，每用户只有一个当前版本；旧版归档一版，保留 24 小时撤销窗口。
-- 三张表仅本人可读，写入只走 security definer 函数 confirm_plan_version。
-- 回滚：见文件末尾注释。
-- ============================================================

create table if not exists public.plan_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  version int not null check (version > 0),
  goal_snapshot jsonb not null,
  blueprint jsonb not null,
  is_current boolean not null default true,
  archived_at timestamptz,
  undo_deadline timestamptz,
  created_at timestamptz not null default now(),
  constraint plan_versions_user_version_unique unique (user_id, version),
  constraint plan_versions_current_state check (
    (is_current and archived_at is null and undo_deadline is null)
    or (not is_current and archived_at is not null and undo_deadline is not null)
  )
);

comment on table public.plan_versions is '备考蓝图版本：每用户一个当前版本，旧版归档一版供撤销';
comment on column public.plan_versions.version is '用户内递增版本号，从 1 开始';
comment on column public.plan_versions.goal_snapshot is '确认时的备考目标快照';
comment on column public.plan_versions.blueprint is '确认的蓝图阶段与每周主题';
comment on column public.plan_versions.undo_deadline is '归档版本的撤销截止时间（归档后 24 小时）';

create unique index if not exists plan_versions_one_current
  on public.plan_versions(user_id) where is_current;

create table if not exists public.plan_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  version_id uuid not null references public.plan_versions(id) on delete cascade,
  week_no int not null check (week_no > 0),
  week_start date not null,
  week_end date not null,
  theme text not null,
  focus jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint plan_weeks_version_week_unique unique (version_id, week_no),
  constraint plan_weeks_range_valid check (week_end >= week_start)
);

comment on table public.plan_weeks is '蓝图版本下的周计划；日期由代码计算，AI 只填主题与重点';

create table if not exists public.plan_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_id uuid not null references public.plan_weeks(id) on delete cascade,
  plan_date date not null,
  title text not null,
  type text not null check (type in ('dictation','listening','reading','writing','speaking','review')),
  duration_minutes int not null check (duration_minutes > 0),
  set_id uuid references public.question_sets(id) on delete set null,
  set_title text,
  set_subject text,
  resource_id uuid,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

comment on table public.plan_tasks is '周计划任务：首期只读，不绑定每日打卡';
comment on column public.plan_tasks.set_id is '绑定的题集；题集删除或校验不通过时为 null，任务保留';
comment on column public.plan_tasks.resource_id is '资料 ID 占位：本期恒为空、不加外键，F15 资料库开放后启用';

create index if not exists plan_tasks_user_date on public.plan_tasks(user_id, plan_date);
create index if not exists plan_tasks_week_order on public.plan_tasks(week_id, plan_date, sort_order);

alter table public.plan_versions enable row level security;
alter table public.plan_weeks enable row level security;
alter table public.plan_tasks enable row level security;

drop policy if exists "plan_versions_own_read" on public.plan_versions;
create policy "plan_versions_own_read" on public.plan_versions for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "plan_weeks_own_read" on public.plan_weeks;
create policy "plan_weeks_own_read" on public.plan_weeks for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "plan_tasks_own_read" on public.plan_tasks;
create policy "plan_tasks_own_read" on public.plan_tasks for select to authenticated
  using (user_id = auth.uid());

-- 确认蓝图 + 落库第 1 周 + 记 1 次 planning 用量，单事务完成。
-- 任一步失败整体回滚：旧版本不受影响，也不产生用量记录。
create or replace function public.confirm_plan_version(
  p_user_id uuid,
  p_goal_snapshot jsonb,
  p_blueprint jsonb,
  p_week_start date,
  p_week_end date,
  p_week_no int,
  p_theme text,
  p_focus jsonb,
  p_tasks jsonb,
  p_tokens_in int,
  p_tokens_out int,
  p_cost_cny numeric,
  p_model text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_version int;
  v_version_id uuid;
  v_week_id uuid;
  v_tasks jsonb;
  v_undo_deadline timestamptz;
begin
  select coalesce(max(version), 0) + 1 into v_version
  from public.plan_versions where user_id = p_user_id;

  update public.plan_versions
  set is_current = false,
      archived_at = now(),
      undo_deadline = now() + interval '24 hours'
  where user_id = p_user_id and is_current;

  -- 只保留最近一版归档供撤销，更早的归档连同周与任务一起级联删除
  delete from public.plan_versions
  where user_id = p_user_id
    and not is_current
    and version < (
      select max(version) from public.plan_versions
      where user_id = p_user_id and not is_current
    );

  insert into public.plan_versions (user_id, version, goal_snapshot, blueprint, is_current)
  values (p_user_id, v_version, p_goal_snapshot, p_blueprint, true)
  returning id into v_version_id;

  insert into public.plan_weeks (user_id, version_id, week_no, week_start, week_end, theme, focus)
  values (p_user_id, v_version_id, p_week_no, p_week_start, p_week_end, p_theme, coalesce(p_focus, '[]'::jsonb))
  returning id into v_week_id;

  with inserted as (
    insert into public.plan_tasks (
      user_id, week_id, plan_date, title, type, duration_minutes,
      set_id, set_title, set_subject, sort_order
    )
    select
      p_user_id, v_week_id, t.plan_date, t.title, t.type, t.duration_minutes,
      t.set_id, t.set_title, t.set_subject, coalesce(t.sort_order, 0)
    from jsonb_to_recordset(coalesce(p_tasks, '[]'::jsonb)) as t(
      plan_date date,
      title text,
      type text,
      duration_minutes int,
      set_id uuid,
      set_title text,
      set_subject text,
      sort_order int
    )
    returning id, plan_date, title, type, duration_minutes, set_id, set_title, sort_order
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', id,
        'date', plan_date,
        'title', title,
        'type', type,
        'durationMinutes', duration_minutes,
        'setId', set_id,
        'setTitle', set_title
      ) order by plan_date, sort_order
    ),
    '[]'::jsonb
  )
  into v_tasks
  from inserted;

  insert into public.ai_usage (user_id, kind, tokens_in, tokens_out, cost_cny, model)
  values (
    p_user_id,
    'planning',
    greatest(coalesce(p_tokens_in, 0), 0),
    greatest(coalesce(p_tokens_out, 0), 0),
    greatest(coalesce(p_cost_cny, 0), 0),
    p_model
  );

  select undo_deadline into v_undo_deadline
  from public.plan_versions
  where user_id = p_user_id and not is_current
  order by version desc
  limit 1;

  return jsonb_build_object(
    'versionId', v_version_id,
    'version', v_version,
    'undoDeadline', v_undo_deadline,
    'weekId', v_week_id,
    'tasks', v_tasks
  );
end;
$$;

revoke all on function public.confirm_plan_version(
  uuid, jsonb, jsonb, date, date, int, text, jsonb, jsonb, int, int, numeric, text
) from public, anon, authenticated;
grant execute on function public.confirm_plan_version(
  uuid, jsonb, jsonb, date, date, int, text, jsonb, jsonb, int, int, numeric, text
) to service_role;

-- ============================================================
-- 回滚（在 SQL Editor 手动执行）：
--   drop function if exists public.confirm_plan_version(
--     uuid, jsonb, jsonb, date, date, int, text, jsonb, jsonb, int, int, numeric, text
--   );
--   drop table if exists public.plan_tasks;
--   drop table if exists public.plan_weeks;
--   drop table if exists public.plan_versions;
--   -- planning 类型的 ai_usage 行是否需要清理，见 0004 回滚说明。
-- ============================================================
