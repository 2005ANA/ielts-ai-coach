-- ============================================================
-- 0003 迁移后验证：备考目标（study_goals）
-- 用法：Supabase Dashboard → SQL Editor 新建 query，粘贴全文执行
-- 本脚本只读，不修改任何数据；隔离验证需分别在两个账号下执行。
-- ============================================================

-- ① 表与列：应返回 7 列，类型与期望一致
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'study_goals'
order by ordinal_position;
-- 期望：
-- user_id       uuid        NO   （主键，无默认）
-- exam_date     date        NO
-- target_band   numeric     NO
-- daily_minutes integer     NO
-- weak_subjects ARRAY       NO   '{}'::text[]
-- created_at    timestamptz NO   now()
-- updated_at    timestamptz NO   now()

-- ② RLS：rowsecurity 应为 true
select tablename, rowsecurity
from pg_tables
where schemaname = 'public' and tablename = 'study_goals';
-- 期望：study_goals | true

-- ③ 策略：应返回 study_goals_own，cmd = ALL，roles 含 authenticated
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'study_goals';
-- 期望：study_goals_own | ALL | {authenticated}
--       qual 与 with_check 均为 (user_id = auth.uid())

-- ④ 约束：应包含主键、分数范围、时长范围、薄弱项取值
select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.study_goals'::regclass
order by conname;
-- 期望包含：
-- study_goals_pkey   PRIMARY KEY (user_id)
-- 外键 user_id → profiles(id) ON DELETE CASCADE
-- target_band  CHECK (target_band >= 4.0 AND target_band <= 9.0)
-- daily_minutes CHECK (daily_minutes >= 15 AND daily_minutes <= 600)
-- weak_subjects CHECK (weak_subjects <@ ARRAY['listening','reading','writing','speaking'])

-- ⑤ 触发器：updated_at 自动维护
select c.relname as table_name, t.tgname as trigger_name
from pg_trigger t
join pg_class c on t.tgrelid = c.oid
join pg_namespace n on c.relnamespace = n.oid
where n.nspname = 'public' and c.relname = 'study_goals' and not t.tgisinternal;
-- 期望：study_goals | study_goals_touch

-- ============================================================
-- 以下两段用于「两个账号隔离」的人工验收（分别在账号 A / B 的
-- SQL Editor 会话或匿名/登录客户端里执行，不要用 service_role）：
--
-- 账号 A 保存目标后：
--   select user_id, exam_date, target_band, daily_minutes, weak_subjects
--   from public.study_goals;
--   期望：只看到 A 自己的一行。
--
-- 账号 B 执行：
--   select * from public.study_goals;
--   期望：0 行（查不到 A 的目标）。
--
--   update public.study_goals
--   set target_band = 9.0
--   where user_id = '<账号 A 的 user_id>';
--   期望：UPDATE 0（改不了 A 的目标）。
--
--   insert into public.study_goals (user_id, exam_date, target_band, daily_minutes)
--   values ('<账号 A 的 user_id>', current_date + 30, 7.0, 60);
--   期望：报错 new row violates row-level security policy。
-- ============================================================
