-- ============================================================
-- 0001_init.sql
-- 雅思学习网站 · 阶段二数据库初始化
-- 依据 SPEC.md §3.2（建表）与 §3.4（RLS / 触发器）
-- ============================================================

-- 用户资料：与 auth.users 一一对应
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'student' check (role in ('student','admin')),
  created_at timestamptz not null default now()
);

-- 新用户注册时自动建 profile（触发器）
create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)));
  return new;
end $$;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- 题集
create table public.question_sets (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (subject in ('listening','reading','writing','speaking')),
  title text not null,
  type_label text,
  difficulty text check (difficulty in ('easy','medium','hard')),
  duration_min int,
  description text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- 题目
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.question_sets(id) on delete cascade,
  "index" int not null,
  grp text,                       -- 对应现有类型 group，如 "Questions 1–4"
  type text not null check (type in ('single','multiple','fill')),
  stem text not null,
  options jsonb,                  -- [{label:'A',text:'...'}]
  answer jsonb not null,          -- 字符串或字符串数组
  explanation text,
  tag text,                       -- 薄弱题型分析用
  unique (set_id, "index")
);

-- 做题记录（听力/阅读）
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null check (subject in ('listening','reading')),
  set_id uuid not null references public.question_sets(id),
  score int not null,
  total int not null,
  accuracy numeric(5,2) not null,
  duration_sec int not null,
  answers jsonb not null,         -- [{questionId, yourAnswer, correct}]
  finished_at timestamptz not null default now()
);
create index attempts_user_time on public.attempts(user_id, finished_at desc);

-- 写作提交（报告由 Edge Function 写回）
create table public.writing_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  prompt_id text not null,
  task text not null check (task in ('task1','task2')),
  content text not null,
  word_count int not null,
  report jsonb,                   -- BandReport 结构，见 §5.3
  status text not null default 'pending' check (status in ('pending','done','failed')),
  created_at timestamptz not null default now()
);

-- 口语提交
create table public.speaking_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id text not null,
  transcript text not null,
  report jsonb,                   -- SpeakingFeedback 结构
  duration_sec int,
  status text not null default 'pending' check (status in ('pending','done','failed')),
  created_at timestamptz not null default now()
);

-- AI 调用流水：限次、预算、后台用量都读这张表
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('writing','speaking')),
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  cost_cny numeric(10,4) not null default 0,
  model text,
  created_at timestamptz not null default now()
);
create index ai_usage_user_time on public.ai_usage(user_id, created_at desc);

-- ============================================================
-- 行级安全（RLS）—— 所有表必须启用
-- ============================================================

alter table public.profiles enable row level security;
alter table public.question_sets enable row level security;
alter table public.questions enable row level security;
alter table public.attempts enable row level security;
alter table public.writing_submissions enable row level security;
alter table public.speaking_submissions enable row level security;
alter table public.ai_usage enable row level security;

-- 管理员判定函数（security definer 避免递归 RLS）
create or replace function public.is_admin()
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'admin');
$$;

-- profiles：本人可读；管理员可读全部；本人可改自己的非 role 字段
create policy "profile_read_own" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profile_update_own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- 防止用户把自己改成管理员
create or replace function public.guard_role_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'role change not allowed';
  end if;
  return new;
end $$;
create trigger guard_profile_role
  before update on public.profiles for each row execute function public.guard_role_change();

-- 题库：登录用户可读；仅管理员可写
create policy "sets_read" on public.question_sets for select to authenticated using (true);
create policy "sets_write_admin" on public.question_sets for all to authenticated using (public.is_admin());
create policy "questions_read" on public.questions for select to authenticated using (true);
create policy "questions_write_admin" on public.questions for all to authenticated using (public.is_admin());

-- 个人数据：仅本人可读写
create policy "attempts_own" on public.attempts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "writing_own" on public.writing_submissions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "speaking_own" on public.speaking_submissions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "usage_own" on public.ai_usage for select to authenticated using (user_id = auth.uid());

-- 管理员读全部用量/记录
create policy "usage_admin" on public.ai_usage for select to authenticated using (public.is_admin());
create policy "attempts_admin" on public.attempts for select to authenticated using (public.is_admin());
