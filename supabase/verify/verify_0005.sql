-- ============================================================
-- 0005 迁移后验证：蓝图版本 / 第 1 周 / 任务表
-- 用法：Supabase Dashboard → SQL Editor 新建 query，粘贴全文执行
-- 本脚本只读；第 ⑥ 段在事务内写入并回滚，不留数据。
-- 凡写入处都要把 '<任一存在的 profiles.id>' 换成真实用户 ID。
-- ============================================================

-- ① 三张表都启用 RLS
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('plan_versions', 'plan_weeks', 'plan_tasks')
order by tablename;
-- 期望三行均为 true

-- ② 只读策略：每张表一条本人可读的 select 策略
select tablename, policyname, cmd, qual
from pg_policies
where schemaname = 'public'
  and tablename in ('plan_versions', 'plan_weeks', 'plan_tasks')
order by tablename, policyname;
-- 期望：
--   plan_versions | plan_versions_own_read | SELECT | (user_id = auth.uid())
--   plan_tasks    | plan_tasks_own_read    | SELECT | (user_id = auth.uid())
--   plan_weeks    | plan_weeks_own_read    | SELECT | (user_id = auth.uid())
-- 且不应出现 INSERT / UPDATE / DELETE 策略

-- ③ 每用户只有一个当前版本：部分唯一索引存在
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'plan_versions'
  and indexname = 'plan_versions_one_current';
-- 期望：CREATE UNIQUE INDEX plan_versions_one_current ON public.plan_versions USING btree (user_id) WHERE is_current

-- ④ 状态约束与任务类型约束的定义
select conrelid::regclass as table_name,
       conname,
       pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in ('public.plan_versions'::regclass, 'public.plan_tasks'::regclass)
  and conname in ('plan_versions_current_state', 'plan_tasks_type_check');
-- 期望：
--   plan_versions_current_state：
--     CHECK (((is_current AND (archived_at IS NULL) AND (undo_deadline IS NULL))
--          OR ((NOT is_current) AND (archived_at IS NOT NULL) AND (undo_deadline IS NOT NULL))))
--   plan_tasks_type_check：
--     CHECK type IN ('dictation','listening','reading','writing','speaking','review')

-- ④-2 资料 ID 只保留占位列，本期恒为空
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'plan_tasks'
  and column_name in ('set_id', 'resource_id')
order by column_name;
-- 期望：resource_id 为 uuid 且可空；没有指向资料表的外键

-- ⑤ 写入函数只有 service_role 可执行
select has_function_privilege(
         'authenticated',
         'public.confirm_plan_version(uuid,jsonb,jsonb,date,date,int,text,jsonb,jsonb,int,int,numeric,text)',
         'EXECUTE'
       ) as authenticated_can_execute,
       has_function_privilege(
         'service_role',
         'public.confirm_plan_version(uuid,jsonb,jsonb,date,date,int,text,jsonb,jsonb,int,int,numeric,text)',
         'EXECUTE'
       ) as service_role_can_execute;
-- 期望：authenticated_can_execute = false，service_role_can_execute = true

-- ⑥ 事务内验证版本行为，随后回滚（不留数据）
begin;

-- ⑥-1 同一用户第二个当前版本应被部分唯一索引拦截
insert into public.plan_versions (user_id, version, goal_snapshot, blueprint, is_current)
values ('<任一存在的 profiles.id>', 1, '{}'::jsonb, '{}'::jsonb, true);

do $$
declare
  blocked boolean := false;
begin
  begin
    insert into public.plan_versions (user_id, version, goal_snapshot, blueprint, is_current)
    values ('<任一存在的 profiles.id>', 2, '{}'::jsonb, '{}'::jsonb, true);
  exception when unique_violation then
    blocked := true;
  end;

  if not blocked then
    raise exception 'plan_versions_one_current 未拦截第二个当前版本';
  end if;
end $$;
-- 期望：不报错；第二个当前版本被 plan_versions_one_current 拦截

-- ⑥-2 归档行必须同时带 archived_at 与约 24 小时后的 undo_deadline
update public.plan_versions
set is_current = false,
    archived_at = now(),
    undo_deadline = now() + interval '24 hours'
where user_id = '<任一存在的 profiles.id>' and is_current;

select version,
       is_current,
       archived_at is not null as has_archived_at,
       round(extract(epoch from (undo_deadline - archived_at)) / 3600) as undo_window_hours
from public.plan_versions
where user_id = '<任一存在的 profiles.id>';
-- 期望：刚归档的一行 is_current = false、has_archived_at = true、undo_window_hours = 24

-- ⑥-3 删周会级联删除任务
insert into public.plan_weeks (user_id, version_id, week_no, week_start, week_end, theme, focus)
select user_id, id, 1, current_date, current_date + 6, '验证用周', '[]'::jsonb
from public.plan_versions
where user_id = '<任一存在的 profiles.id>'
order by version desc
limit 1;

insert into public.plan_tasks (user_id, week_id, plan_date, title, type, duration_minutes, sort_order)
select user_id, id, current_date, '验证用任务', 'review', 15, 0
from public.plan_weeks
where user_id = '<任一存在的 profiles.id>'
order by created_at desc
limit 1;

delete from public.plan_weeks where user_id = '<任一存在的 profiles.id>';

select count(*) as remaining_tasks
from public.plan_tasks
where user_id = '<任一存在的 profiles.id>';
-- 期望：remaining_tasks = 0（任务随周级联删除）

-- ⑥-4 题集被删后任务保留、set_id 置空
insert into public.plan_weeks (user_id, version_id, week_no, week_start, week_end, theme, focus)
select user_id, id, 1, current_date, current_date + 6, '验证用周 2', '[]'::jsonb
from public.plan_versions
where user_id = '<任一存在的 profiles.id>'
order by version desc
limit 1;

insert into public.plan_tasks (
  user_id, week_id, plan_date, title, type, duration_minutes, set_id, set_title, sort_order
)
select user_id, id, current_date, '绑题集的任务', 'reading', 30,
       (select id from public.question_sets limit 1),
       (select title from public.question_sets limit 1),
       0
from public.plan_weeks
where user_id = '<任一存在的 profiles.id>'
order by created_at desc
limit 1;

delete from public.question_sets
where id = (select set_id from public.plan_tasks
            where user_id = '<任一存在的 profiles.id>' and set_id is not null
            limit 1);

select title, set_id, set_title
from public.plan_tasks
where user_id = '<任一存在的 profiles.id>'
  and title = '绑题集的任务';
-- 期望：任务仍在，set_id 为 null（set_title 是快照文案，保留）

rollback;

-- ⑦ 普通用户不能直接写入三张表（无写策略，只走 security definer 函数）
-- 用登录用户的客户端执行：
--   insert into public.plan_versions (user_id, version, goal_snapshot, blueprint)
--   values (auth.uid(), 1, '{}'::jsonb, '{}'::jsonb);
-- 期望：new row violates row-level security policy for table "plan_versions"
