-- ============================================================
-- 0004_ai_usage_planning.sql
-- 票 02：AI 额度池新增 planning（备考蓝图生成）
-- 计划、写作、口语共用同一张 ai_usage 与每日额度；
-- 现有 RLS 不变（本人可读、管理员可读，写入仅 service_role）。
-- 回滚：见文件末尾注释。
-- ============================================================

alter table public.ai_usage drop constraint if exists ai_usage_kind_check;

alter table public.ai_usage add constraint ai_usage_kind_check
  check (kind in ('writing', 'speaking', 'planning'));

comment on column public.ai_usage.kind is 'AI 调用类型：writing / speaking / planning，三处共用每日额度';

-- ============================================================
-- 回滚（在 SQL Editor 手动执行）：
--   -- 旧约束不接受 planning，先清理这类流水：
--   delete from public.ai_usage where kind = 'planning';
--   alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
--   alter table public.ai_usage add constraint ai_usage_kind_check
--     check (kind in ('writing', 'speaking'));
-- ============================================================
