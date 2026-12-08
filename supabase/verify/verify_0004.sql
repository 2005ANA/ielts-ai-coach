-- ============================================================
-- 0004 迁移后验证：ai_usage.kind 支持 planning
-- 用法：Supabase Dashboard → SQL Editor 新建 query，粘贴全文执行
-- 本脚本只读（第 ③ 段在事务内插入并回滚，不留数据）。
-- ============================================================

-- ① kind 约束：应包含 writing / speaking / planning
select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.ai_usage'::regclass
  and conname = 'ai_usage_kind_check';
-- 期望：CHECK ((kind = ANY (ARRAY['writing'::text, 'speaking'::text, 'planning'::text])))

-- ② RLS 仍启用
select tablename, rowsecurity
from pg_tables
where schemaname = 'public' and tablename = 'ai_usage';
-- 期望：ai_usage | true

-- ③ 事务内写入 planning 再回滚（不留下数据）
begin;
insert into public.ai_usage (user_id, kind)
values ('<任一存在的 profiles.id>', 'planning');
rollback;
-- 期望：INSERT 0 1，随后 ROLLBACK

-- ④ 未知 kind 应被拒绝
-- 手动执行（会被约束拦截，不会写入）：
--   insert into public.ai_usage (user_id, kind)
--   values ('<任一存在的 profiles.id>', 'unknown');
-- 期望：new row for relation "ai_usage" violates check constraint "ai_usage_kind_check"

-- ⑤ 普通用户不能直接写流水（无 insert 策略，仅 service_role 可写）
-- 用登录用户的客户端执行：
--   insert into public.ai_usage (user_id, kind) values (auth.uid(), 'planning');
-- 期望：new row violates row-level security policy for table "ai_usage"
