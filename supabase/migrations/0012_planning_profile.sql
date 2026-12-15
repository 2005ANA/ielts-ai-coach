-- ============================================================
-- 0012_planning_profile.sql
-- 备考规划接入当前水平：study_goals 增加可空字段，plan_weeks 预留 week_index
-- 全部可空、不回填，老用户数据不受影响。
-- 在 Supabase SQL Editor 手动执行（不要用 supabase db push）。
-- 回滚：见文件末尾注释。
-- ============================================================

alter table public.study_goals
  add column if not exists current_level text
    check (current_level is null or current_level in ('foundation','intermediate','advanced','expert')),
  add column if not exists mock_band numeric(2,1)
    check (mock_band is null or mock_band between 4.0 and 9.0),
  add column if not exists subject_self_ratings jsonb;

comment on column public.study_goals.current_level is '当前水平自评（可选）：foundation 基础 / intermediate 中等 / advanced 良好 / expert 优秀';
comment on column public.study_goals.mock_band is '模考 Band 分（可选），4.0–9.0 一位小数';
comment on column public.study_goals.subject_self_ratings is '各科自评（可选，预留字段；当前前端不写入）';

alter table public.plan_weeks
  add column if not exists week_index int
    check (week_index is null or week_index > 0);

comment on column public.plan_weeks.week_index is '预留：第几周（当前为 null，后续自动生成多周时使用）';

-- ============================================================
-- 回滚（在 SQL Editor 手动执行）：
--   alter table public.study_goals drop column if exists current_level;
--   alter table public.study_goals drop column if exists mock_band;
--   alter table public.study_goals drop column if exists subject_self_ratings;
--   alter table public.plan_weeks drop column if exists week_index;
-- ============================================================
