-- ============================================================
-- 0003_study_goals.sql
-- 首期 F11：备考目标（考试日期 / 目标分数 / 每日可用时长 / 薄弱项）
-- 一人一行，仅本人可读写；RLS 兜底，数据层仍二次校验 user_id。
-- 回滚：见文件末尾注释。
-- ============================================================

create table if not exists public.study_goals (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  exam_date date not null,
  target_band numeric(2,1) not null check (target_band between 4.0 and 9.0),
  daily_minutes int not null check (daily_minutes between 15 and 600),
  weak_subjects text[] not null default '{}'
    check (weak_subjects <@ array['listening','reading','writing','speaking']::text[]),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.study_goals is '备考目标：每个用户一行，仅本人可见';
comment on column public.study_goals.exam_date is '考试日期（YYYY-MM-DD）';
comment on column public.study_goals.target_band is '目标 Band，4.0–9.0 一位小数';
comment on column public.study_goals.daily_minutes is '每日可用学习时长（分钟），15–600';
comment on column public.study_goals.weak_subjects is '薄弱项，listening/reading/writing/speaking 的子集';

alter table public.study_goals enable row level security;

drop policy if exists "study_goals_own" on public.study_goals;
create policy "study_goals_own" on public.study_goals for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 更新时间：客户端 upsert 不写 updated_at，由触发器维护
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists study_goals_touch on public.study_goals;
create trigger study_goals_touch before update on public.study_goals
  for each row execute function public.touch_updated_at();

-- ============================================================
-- 回滚（在 SQL Editor 手动执行）：
--   drop trigger if exists study_goals_touch on public.study_goals;
--   drop table if exists public.study_goals;
--   -- touch_updated_at 若已被其它表复用，请勿删除：
--   -- drop function if exists public.touch_updated_at();
-- ============================================================
