-- ============================================================
-- T02 迁移后验证脚本
-- 用法：在 Supabase Dashboard → SQL Editor 新建 query，粘贴全文执行
-- 期望结果见每段注释，执行后把四段输出贴给 WorkBuddy 验收
-- 注意：本脚本只读，不修改任何数据
-- ============================================================

-- ① 表清单：应返回 7 行，正好是这 7 张表
select tablename
from pg_tables
where schemaname = 'public'
order by tablename;
-- 期望：ai_usage, attempts, profiles, question_sets, questions,
--       speaking_submissions, writing_submissions

-- ② RLS 状态：每行的 rowsecurity 都应为 true
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
-- 期望：7 行全部 true

-- ③ 策略清单：应返回 12 行，表名与策略名逐条对应下表
select schemaname, tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
-- 期望 12 条：
-- profiles: profile_read_own(SELECT), profile_update_own(UPDATE)
-- question_sets: sets_read(SELECT), sets_write_admin(ALL)
-- questions: questions_read(SELECT), questions_write_admin(ALL)
-- attempts: attempts_admin(SELECT), attempts_own(ALL)
-- writing_submissions: writing_own(ALL)
-- speaking_submissions: speaking_own(ALL)
-- ai_usage: usage_admin(SELECT), usage_own(SELECT)

-- ④ 函数与触发器：确认 3 个函数和 2 个业务触发器都存在
select p.proname as function_name
from pg_proc p
join pg_namespace n on p.pronamespace = n.oid
where n.nspname = 'public'
order by p.proname;
-- 期望：guard_role_change, handle_new_user, is_admin

select c.relname as table_name, t.tgname as trigger_name
from pg_trigger t
join pg_class c on t.tgrelid = c.oid
join pg_namespace n on c.relnamespace = n.oid
where n.nspname = 'public' and not t.tgisinternal
order by c.relname, t.tgname;
-- 期望：profiles / guard_profile_role
--       （on_auth_user_created 挂在 auth.users 上，不在 public schema，
--        见下方第 ⑤ 段单独验证）

-- ⑤ auth.users 上的注册触发器：应返回 on_auth_user_created
select t.tgname as trigger_name
from pg_trigger t
join pg_class c on t.tgrelid = c.oid
join pg_namespace n on c.relnamespace = n.oid
where n.nspname = 'auth'
  and c.relname = 'users'
  and not t.tgisinternal;
-- 期望：on_auth_user_created
