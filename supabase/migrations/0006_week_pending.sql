-- ============================================================
-- 0006_week_pending.sql
-- 票 04：周五至周日确认、以及当日只剩 1 次额度时，蓝图先确认生效，
-- 第 1 周标记为待生成；次日补生成成功后才写任务并扣 1 次。
-- 只加列与函数，不改既有数据；三张表沿用 0005 的 RLS。
-- 回滚：见文件末尾注释。
-- ============================================================

alter table public.plan_weeks
  add column if not exists status text not null default 'ready',
  add column if not exists pending_reason text;

alter table public.plan_weeks
  add constraint plan_weeks_status_valid check (status in ('pending', 'ready'));

alter table public.plan_weeks
  add constraint plan_weeks_pending_reason_valid check (
    (status = 'pending' and pending_reason in ('weekend', 'quota'))
    or (status = 'ready' and pending_reason is null)
  );

comment on column public.plan_weeks.status is 'ready = 任务已生成；pending = 待生成（周末确认或额度不足）';
comment on column public.plan_weeks.pending_reason is 'weekend = 周五至周日确认；quota = 确认当日只剩 1 次额度';

-- 确认蓝图但不生成第 1 周：版本照常递增、旧版归档，不写任务、不写用量。
create or replace function public.confirm_plan_pending(
  p_user_id uuid,
  p_goal_snapshot jsonb,
  p_blueprint jsonb,
  p_week_start date,
  p_week_end date,
  p_week_no int,
  p_theme text,
  p_pending_reason text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_version int;
  v_version_id uuid;
  v_week_id uuid;
  v_undo_deadline timestamptz;
begin
  if p_pending_reason not in ('weekend', 'quota') then
    raise exception 'invalid pending reason: %', p_pending_reason;
  end if;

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

  insert into public.plan_weeks (
    user_id, version_id, week_no, week_start, week_end, theme, focus, status, pending_reason
  )
  values (
    p_user_id, v_version_id, p_week_no, p_week_start, p_week_end, p_theme,
    '[]'::jsonb, 'pending', p_pending_reason
  )
  returning id into v_week_id;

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
    'status', 'pending',
    'pendingReason', p_pending_reason,
    'tasks', '[]'::jsonb
  );
end;
$$;

revoke all on function public.confirm_plan_pending(
  uuid, jsonb, jsonb, date, date, int, text, text
) from public, anon, authenticated;
grant execute on function public.confirm_plan_pending(
  uuid, jsonb, jsonb, date, date, int, text, text
) to service_role;

-- 补生成第 1 周：只在 pending 周上生效；已 ready 的周直接返回既有任务，
-- 不重复插任务、不重复写用量（幂等）。任一步失败整体回滚。
create or replace function public.save_plan_week(
  p_user_id uuid,
  p_week_no int,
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
  v_version_id uuid;
  v_version int;
  v_undo_deadline timestamptz;
  v_week_id uuid;
  v_status text;
  v_tasks jsonb;
begin
  select id, version into v_version_id, v_version
  from public.plan_versions
  where user_id = p_user_id and is_current
  for update;

  if v_version_id is null then
    return null;
  end if;

  select id, status into v_week_id, v_status
  from public.plan_weeks
  where version_id = v_version_id and week_no = p_week_no
  for update;

  if v_week_id is null then
    return null;
  end if;

  select undo_deadline into v_undo_deadline
  from public.plan_versions
  where user_id = p_user_id and not is_current
  order by version desc
  limit 1;

  -- 幂等：这一周已经生成过，直接回读既有任务
  if v_status = 'ready' then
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
    from public.plan_tasks
    where week_id = v_week_id;

    return jsonb_build_object(
      'versionId', v_version_id,
      'version', v_version,
      'undoDeadline', v_undo_deadline,
      'weekId', v_week_id,
      'status', 'ready',
      'pendingReason', null,
      'tasks', v_tasks
    );
  end if;

  update public.plan_weeks
  set status = 'ready',
      pending_reason = null,
      focus = coalesce(p_focus, '[]'::jsonb)
  where id = v_week_id;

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

  return jsonb_build_object(
    'versionId', v_version_id,
    'version', v_version,
    'undoDeadline', v_undo_deadline,
    'weekId', v_week_id,
    'status', 'ready',
    'pendingReason', null,
    'tasks', v_tasks
  );
end;
$$;

revoke all on function public.save_plan_week(
  uuid, int, jsonb, jsonb, int, int, numeric, text
) from public, anon, authenticated;
grant execute on function public.save_plan_week(
  uuid, int, jsonb, jsonb, int, int, numeric, text
) to service_role;

-- ============================================================
-- 回滚（在 SQL Editor 手动执行）：
--   drop function if exists public.save_plan_week(
--     uuid, int, jsonb, jsonb, int, int, numeric, text
--   );
--   drop function if exists public.confirm_plan_pending(
--     uuid, jsonb, jsonb, date, date, int, text, text
--   );
--   alter table public.plan_weeks drop constraint if exists plan_weeks_pending_reason_valid;
--   alter table public.plan_weeks drop constraint if exists plan_weeks_status_valid;
--   -- 先清掉 pending 周：没有 status 列后它们会变成「ready 且零任务」，
--   -- 前端按 ready 校验会判定计划非法并加载失败。
--   delete from public.plan_weeks where status = 'pending';
--   alter table public.plan_weeks drop column if exists pending_reason;
--   alter table public.plan_weeks drop column if exists status;
--   -- planning 类型的 ai_usage 行清理见 0004 回滚说明。
-- ============================================================
