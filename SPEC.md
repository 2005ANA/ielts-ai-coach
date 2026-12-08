# 雅思学习网站 · 技术规格说明书（Spec）

| 项目 | 内容 |
|---|---|
| 文档版本 | v1.0 |
| 状态 | 待评审 → 用于拆 Ticket |
| 日期 | 2026-12-02 |
| 上游文档 | `PRD.md`（v1.0，F1–F10） |
| 适用阶段 | 阶段二：原型 → 真实产品 |
| 读者 | AI 编码助手（施工方）、项目所有者（决策与验收） |

---

## 0. 本文档的作用
<!-- #region 0. 本文档的作用 -->

PRD 定义了「做什么」，Spec 定义「怎么做」。本文之后不再讨论产品范围，只讨论实现约定。所有 Ticket 必须以本文为准；与 PRD 冲突时，以 PRD 的功能与验收标准为准，以本文为实现细节依据。

**三条不可违背的约束**（来自 PRD 与阶段一经验）：

1. 前端不换栈，继续 React 19 + Vite 6 + TypeScript + Tailwind v4。
2. 任何密钥不得出现在前端代码、构建产物或 Git 仓库中。
3. 数据访问集中封装，页面组件不直接写 SQL 或直连数据库。

---

## 1. 架构总览
<!-- #endregion -->
<!-- #region 1. 架构总览 -->

```
┌──────────────────────────────────────────────────────────────┐
│  浏览器（电脑 / 平板）                                        │
│  React SPA · 路由守卫 · Supabase JS Client                   │
└───────────────┬──────────────────────────┬───────────────────┘
                │ ① 数据读写（带用户 JWT）  │ ② 批改请求（带 JWT）
                ▼                          ▼
┌───────────────────────────┐   ┌──────────────────────────────┐
│  Supabase Postgres        │   │  Supabase Edge Function      │
│  - Auth（用户 / 会话）     │   │  ai-correct                  │
│  - 业务表（RLS 隔离）      │◄──┤  - 校验 JWT / 角色           │
│  - ai_usage（限次+成本）   │   │  - 查当日限次 / 月度预算      │
└───────────────────────────┘   │  - 调 DeepSeek（密钥仅此处）  │
                                │  - 结构化结果写回数据库       │
                                └──────────┬───────────────────┘
                                           ▼
                                   ┌──────────────────┐
                                   │  DeepSeek API    │
                                   └──────────────────┘
```

**关键设计决定**：批改必须经过 Edge Function，前端绝不直接调用 DeepSeek。原因有三——密钥安全、限次与预算只能在服务端强制、结果由服务端统一落库防止伪造。

**写作批改完整链路**（口语同构）：

```
提交作文 → 前端调用 ai-correct(kind='writing') → Edge Function 校验 JWT
→ 查 ai_usage 当日次数与本月累计成本 → 未超限则调 DeepSeek
→ 解析 JSON 报告 → 写 writing_submissions + ai_usage → 返回报告
→ 前端展示报告并更新个人中心数据
```

---

## 2. 技术栈与依赖
<!-- #endregion -->
<!-- #region 2. 技术栈与依赖 -->

### 2.1 沿用（不改动）

| 项 | 版本 | 说明 |
|---|---|---|
| React / react-dom | 19 | 现有 |
| Vite | 6.x（现有 6.4.6） | 不升级大版本，避免破坏现有配置 |
| TypeScript | ~5.7（strict） | 现有 |
| Tailwind CSS | v4（`@tailwindcss/vite`，CSS-first `@theme`） | 现有，无 `tailwind.config.js` |
| react-router-dom | v7 | 现有 |
| lucide-react / clsx | 现有 | 图标与类名 |

### 2.2 新增依赖

| 包 | 用途 | 安装位置 |
|---|---|---|
| `@supabase/supabase-js` | 前端 Auth + 数据库访问 | 前端 dependencies |
| `papaparse` | 后台 CSV 解析（字段映射预览） | 前端 dependencies |
| `xlsx` | Excel 导入（**可选**，先做 CSV，Excel 可后续用「另存为 CSV」替代） | 前端 dependencies |

### 2.3 明确不引入

- 状态管理库（Zustand/Redux）：现有 Context 够用。
- UI 组件库、图表库：阶段一已用 Tailwind + 手写 SVG/CSS，继续保持。
- axios：Supabase Client 与原生 `fetch` 足够。
- 任何在前端读取的密钥环境变量（除 `VITE_SUPABASE_ANON_KEY`，它是公开可泄露的匿名公钥，安全边界靠 RLS）。

### 2.4 Edge Function 运行时

Supabase Edge Functions 使用 **Deno** 运行时，不写 `package.json`，依赖通过 `npm:` 或 `jsr:` 导入。DeepSeek 调用用原生 `fetch`，无需 SDK。

---

## 3. 数据库设计
<!-- #endregion -->
<!-- #region 3. 数据库设计 -->

所有表在 `supabase/migrations/` 下以编号 SQL 文件管理（如 `0001_init.sql`），纳入 Git。表名统一小写下划线，主键统一 `uuid` 且 `default gen_random_uuid()`，时间统一 `timestamptz default now()`。

### 3.1 表清单与关系

```
auth.users（Supabase 内置）
   └── profiles            1:1   用户资料与角色
   ├── attempts            1:N   做题记录
   ├── writing_submissions 1:N   写作提交与报告
   ├── speaking_submissions 1:N  口语提交与报告
   └── ai_usage            1:N   AI 调用流水（限次 / 成本）

question_sets  1:N  questions
```

### 3.2 建表要点（字段定义）

```sql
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
  title_en text,
  type_label text,
  difficulty text check (difficulty in ('easy','medium','hard')),
  duration_min int,
  description text,
  audio jsonb,                    -- {durationSec, sections[]}，对应前端 QuestionSet.audio
  passage jsonb,                  -- {title, paragraphs[]}，对应前端 QuestionSet.passage
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- 题目
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.question_sets(id) on delete cascade,
  "index" int not null,
  grp text,                       -- 对应现有类型 group，如 "Questions 1–4"
  group_hint text,                -- 对应前端 Question.groupHint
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
```

> **迁移说明**：`0001_init.sql` 已执行，后续补充的 `title_en` / `audio` / `passage` / `group_hint` 四个字段由 `supabase/migrations/0002_content_fields.sql` 增量添加，需在 Supabase Dashboard 再执行一次。上方字段定义是执行完 0001 + 0002 后的最终结构。

### 3.3 与现有 TypeScript 类型的映射

阶段一 `src/types/index.ts` 已定义 `QuestionSet`、`Question`、`WritingPrompt`、`BandReport`、`SpeakingTopic`、`SpeakingFeedback`、`AttemptRecord`。阶段二约定：

- 保留这些类型作为**前端契约**，字段尽量不改；数据库字段名与之一一对应。
- 唯一重命名：`Question.group` 在数据库中为 `grp`（避免 SQL 保留词歧义），在 `src/lib/mappers.ts` 中做映射转换。
- 新增 `Profile`、`AiUsage` 类型。
- 页面只依赖这些类型，不依赖数据库行结构；转换集中在 `src/lib/mappers.ts`。

### 3.4 行级安全（RLS）—— 所有表必须启用

```sql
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
```

> 注意：`question_sets` / `questions` 的 select 策略用 `to authenticated`，即访客读不到题库数据。首页若需展示题库概览，使用静态 `src/data/subjects.ts`（科目元信息），不查库。这与 PRD「访客只读题库介绍」一致。

---

## 4. 认证与权限
<!-- #endregion -->
<!-- #region 4. 认证与权限 -->

### 4.1 认证方式

Supabase Auth，邮箱 + 密码。前端只使用 `signUp` / `signInWithPassword` / `signOut` / `getSession` / `onAuthStateChange`。**禁止**在前端使用 service_role key。

### 4.2 角色

- 角色存 `profiles.role`，取值 `student` / `admin`。
- 新用户注册默认 `student`，由 `handle_new_user` 触发器写入。
- 首个管理员由项目所有者在 Supabase Dashboard 手动把对应 `profiles.role` 改为 `admin`（不提供前端自助升级入口）。
- 前端角色读取：`src/context/AuthContext.tsx` 登录后查询 `profiles` 获取 role 并缓存。

### 4.3 路由守卫

| 路由 | 访客 | 学员 | 管理员 |
|---|---|---|---|
| `/`、`/login`、`/bank/:subject`（介绍） | 允许 | 允许 | 允许 |
| `/listening/:id`、`/reading/:id`、`/writing`、`/speaking` | 跳 `/login?next=当前路径` | 允许 | 允许 |
| `/results/:id`、`/profile` | 跳登录 | 仅本人数据 | 允许 |
| `/admin` | 跳登录 | 跳首页 | 允许 |

实现：`src/components/layout/RequireAuth.tsx` 与 `RequireAdmin.tsx`，在 `App.tsx` 中以 `<Outlet/>` 包裹对应路由组。登录后读取 `?next=` 跳回原页面。

---

## 5. 服务端 API（Supabase Edge Function）
<!-- #endregion -->
<!-- #region 5. 服务端 API（Supabase Edge Function） -->

### 5.1 唯一函数：`ai-correct`

目录：`supabase/functions/ai-correct/index.ts`。写作与口语共用一个函数，用 `kind` 区分，避免重复部署与重复鉴权逻辑。

**请求契约**

```ts
type CorrectRequest =
  | { kind: 'writing'; task: 'task1' | 'task2'; promptId: string; content: string }
  | { kind: 'speaking'; topicId: string; transcript: string; durationSec?: number };

// Header: Authorization: Bearer <用户 access_token>（必须）
```

**响应契约**

```ts
type CorrectResponse =
  | { ok: true; submissionId: string; report: BandReport | SpeakingFeedback; remainingToday: number }
  | { ok: false; error: 'unauthorized' | 'limit_exceeded' | 'budget_exceeded' | 'upstream_error' | 'invalid_input';
      message: string; reason?: string; remainingToday?: number };
```

`reason` 是服务端给出的结构化原因（如 `plan_expired`、`weekend_confirm`），供前端做控制流判断；`message` 只用于展示。前端若出现 `expired` 之类的标记，是由 `reason` 派生出的客户端字段，不属于响应体。

**服务端执行顺序（不可调换）**

1. 校验 `Authorization`，用 `supabase.auth.getUser(token)` 得到真实用户；失败返回 `unauthorized`。
2. 查 `ai_usage` 中该用户**当天**（`created_at >= 当日 00:00`，按 UTC+8 计算）记录数；≥ `DAILY_LIMIT`（默认 5）返回 `limit_exceeded`。
3. 查本月累计 `cost_cny`；≥ `MONTHLY_BUDGET_CNY`（默认 100）返回 `budget_exceeded`。
4. 组装 prompt（见 §5.3），调用 DeepSeek。
5. 解析返回 JSON，校验结构；失败返回 `upstream_error`。
6. 写入 `writing_submissions` / `speaking_submissions`（`status='done'`, `report=...`）与 `ai_usage`（token 数、成本、模型名）。
7. 返回报告与剩余次数。

**错误兜底**：任何步骤抛错都返回结构化 `ok:false`，不返回 HTML；前端据此显示友好中文提示。上游超时上限 25 秒，超时返回 `upstream_error`。

### 5.2 DeepSeek 调用约定

```ts
const res = await fetch('https://api.deepseek.com/chat/completions', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${Deno.env.get('DEEPSEEK_API_KEY')}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    model: Deno.env.get('DEEPSEEK_MODEL') || 'deepseek-v4-pro',
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.3,
    max_tokens: 2000,
    stream: false,
  }),
});
```

- 模型名用环境变量配置，便于切换轻量模型（`deepseek-flash`）控制成本；**具体可用模型名以 DeepSeek 官方文档为准**，发现变更时只改环境变量。
- 必须使用 `response_format: json_object` 强制结构化输出。
- 成本估算：`cost_cny = tokens_in * UNIT_PRICE_IN + tokens_out * UNIT_PRICE_OUT`，两个单价从环境变量读取（单位：元/token），便于后续按官方调价调整。

### 5.3 Prompt 与报告结构

Prompt 模板集中放在 `supabase/functions/ai-correct/prompts.ts`，与代码分离，方便单独调。要求模型严格返回以下 JSON（中文反馈，评分 0–9，可含 0.5）：

**BandReport（写作）**

```json
{
  "overall": 6.5,
  "criteria": [
    { "key": "task", "label": "任务回应", "band": 6.5, "comment": "..." },
    { "key": "coherence", "label": "连贯与衔接", "band": 6.0, "comment": "..." },
    { "key": "lexical", "label": "词汇丰富度", "band": 7.0, "comment": "..." },
    { "key": "grammar", "label": "语法多样性与准确性", "band": 6.0, "comment": "..." }
  ],
  "strengths": ["..."],
  "improvements": [{ "quote": "原句", "suggestion": "建议" }],
  "upgradedSentences": [{ "before": "...", "after": "...", "reason": "..." }]
}
```

**SpeakingFeedback（口语）**

```json
{
  "overall": 6.5,
  "fluency": 6.5, "lexical": 6.0, "grammar": 6.0, "pronunciation": 6.5,
  "transcript": "原文",
  "highlights": ["..."],
  "improvements": ["..."]
}
```

> 结构必须与阶段一 `src/types/index.ts` 中的 `BandReport` / `SpeakingFeedback` 完全一致，前端组件无需重写。

---

## 6. 前端改造清单
<!-- #endregion -->
<!-- #region 6. 前端改造清单 -->

### 6.1 新增文件

| 文件 | 职责 |
|---|---|
| `src/lib/supabase.ts` | 创建并导出 Supabase Client（只用 anon key） |
| `src/lib/api.ts` | 封装 `ai-correct` 调用、错误码 → 中文提示 |
| `src/lib/mappers.ts` | 数据库行 ↔ 前端类型映射（如 `grp` ↔ `group`） |
| `src/context/AuthContext.tsx` | 会话、profile、role、login/logout |
| `src/components/layout/RequireAuth.tsx` | 登录守卫 |
| `src/components/layout/RequireAdmin.tsx` | 管理员守卫 |
| `src/data/subjects.ts` | 保留静态科目元信息（首页用，不查库） |

### 6.2 改造现有文件

| 文件 | 改动 |
|---|---|
| `src/main.tsx` | 挂载 `AuthProvider` |
| `src/App.tsx` | 接入路由守卫；写作用 `?submission=` 深链读历史报告 |
| `src/context/AppStateContext.tsx` | **去掉 localStorage 作为主数据源**，改为从 Supabase 读写；保留一个 `demoMode` 开关供未登录浏览演示（不产生真实记录） |
| `src/data/listening.ts` / `reading.ts` / `writing.ts` / `speaking.ts` | 从静态假数据改为「默认种子 + Supabase 查询」适配层；页面调用签名不变 |
| `src/pages/ProfilePage.tsx` | 统计改从 `attempts` 等表聚合 |
| `src/pages/Admin.tsx` | CSV 导入走 papaparse + 字段映射 + 批量入库；用户列表与用量从数据库读 |
| `src/pages/Writing.tsx` / `Speaking.tsx` | 提交改为调用 `src/lib/api.ts`，不再生成假报告 |

### 6.3 数据迁移策略

- 阶段一的 localStorage 数据（`ielts-studio-demo-v1`）为演示数据，**不迁移**，登录后以数据库为准。
- 题库初始数据：把阶段一 `src/data/*.ts` 中的题目导出为一份 CSV（20–30 行自编题），通过后台导入功能入库，作为初始化验收。
- 迁移完成后移除 `useLocalStorage` 的写逻辑，只保留只读兼容（可选）。

---

## 7. 环境变量与配置
<!-- #endregion -->
<!-- #region 7. 环境变量与配置 -->

### 7.1 前端（Vercel 项目环境变量，前缀 `VITE_`）

| 变量 | 说明 |
|---|---|
| `VITE_SUPABASE_URL` | Supabase 项目 URL |
| `VITE_SUPABASE_ANON_KEY` | 匿名公钥（可公开，安全靠 RLS） |

### 7.2 Edge Function（Supabase 项目 Secrets，前端不可见）

| 变量 | 说明 | 默认值 |
|---|---|---|
| `DEEPSEEK_API_KEY` | DeepSeek 密钥 | 必填 |
| `DEEPSEEK_MODEL` | 模型名 | `deepseek-v4-pro` |
| `UNIT_PRICE_IN` / `UNIT_PRICE_OUT` | 输入/输出单价（元/token） | 按官方价填写 |
| `DAILY_LIMIT` | 每人每日批改次数 | `5` |
| `MONTHLY_BUDGET_CNY` | 全站月度预算上限（元） | `100` |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Edge Function 写库用（Supabase 自动注入） | — |

> `.env.example` 提交到 Git（只含变量名和占位值），`.env.local` 加入 `.gitignore`。任何真实密钥不得入库。

---

## 8. 目录结构（阶段二新增部分）
<!-- #endregion -->
<!-- #region 8. 目录结构（阶段二新增部分） -->

```
雅思学习网站/
├── PRD.md
├── SPEC.md                       ← 本文
├── supabase/
│   ├── migrations/
│   │   └── 0001_init.sql         ← 建表 + RLS + 触发器
│   └── functions/
│       └── ai-correct/
│           ├── index.ts
│           └── prompts.ts
├── .github/workflows/ci.yml      ← 类型检查 + 构建（+ 冒烟）
├── .env.example
├── vercel.json                   ← SPA 回退
└── src/
    ├── lib/{supabase,api,mappers}.ts
    ├── context/AuthContext.tsx
    └── components/layout/{RequireAuth,RequireAdmin}.tsx
```

---

## 9. CI / 部署
<!-- #endregion -->
<!-- #region 9. CI / 部署 -->

### 9.1 GitHub Actions（`ci.yml`）

触发：`push` 与 `pull_request` 到 `main`。步骤：

1. `actions/checkout` → `actions/setup-node`（Node 20+，带 npm cache）
2. `npm ci`
3. `npm run build`（含 `tsc --noEmit`）
4. 可选：`npm run test:smoke`（沿用阶段一无头 Chrome 冒烟脚本，迁移后保持通过）

**分支保护**：`main` 只允许通过 PR 合并，CI 全绿才可合并——对应作业要求的「用 loop 流程，一个个 ticket 实现」。

### 9.2 部署

- Vercel 导入 GitHub 仓库，框架预设 Vite，构建命令 `npm run build`，输出 `dist`。
- `vercel.json` 配置 SPA 回退（所有路径 → `index.html`），保证刷新子路由不 404。
- 生产环境变量在 Vercel 后台填入 §7.1 两项。
- Edge Function 用 `supabase functions deploy ai-correct` 单独部署，Secrets 用 `supabase secrets set` 配置。

---

## 10. Ticket 拆分建议（映射到 F1–F10）
<!-- #endregion -->
<!-- #region 10. Ticket 拆分建议（映射到 F1–F10） -->

共 **18 个**，控制在 20 以内。写作与口语共用一套 AI 调用，不重复造轮子。

| Ticket | 内容 | 对应 PRD |
|---|---|---|
| T01 | 初始化 Supabase 项目、环境变量、migration 框架、`.env.example` | F10 |
| T02 | 建表 + 触发器 + RLS 全量（§3） | F2/F8/F9 |
| T03 | Supabase Client + AuthContext（注册/登录/退出/会话恢复） | F1 |
| T04 | 路由守卫 + `?next=` 回跳 + 角色读取 | F1 |
| T05 | 题库数据层改造 + 学员端筛选（从 DB 读） | F3 |
| T06 | 后台 CSV 导入（papaparse + 字段映射 + 批量入库） | F3 |
| T07 | 听力/阅读判分改造，写入 `attempts` | F4 |
| T08 | 结果页改造（从 DB 读记录 + 错题解析） | F4/F2 |
| T09 | `ai-correct` 骨架：JWT 校验 + 限次 + 预算闸门 | F5/F9 |
| T10 | DeepSeek 调用封装 + 写作 prompt + 报告落库 | F5 |
| T11 | 写作页改造：提交走 API、深链读历史报告 | F5 |
| T12 | 口语 prompt + 口语页改造（同构 T10/T11） | F6 |
| T13 | 个人中心改造：DB 数据源 + 趋势图 + 薄弱题型 | F7/F2 |
| T14 | 后台管理页改造：用户列表 + 题库删除 + 用量概览 | F8 |
| T15 | 错误处理统一：限额/超限/网络/未登录友好提示 | F9 |
| T16 | CI（GitHub Actions）+ Vercel 部署 + `vercel.json` | F10 |
| T17 | 多端回归（电脑/平板横竖屏）+ 冒烟测试补齐 | 非功能 |
| T18 | 端到端验收：按 F1–F10 逐条跑验收标准 | 全部 |

**实施纪律**：一次只做一个 Ticket；每个 Ticket 完成后跑 `npm run build`，并在浏览器里验证该 Ticket 的验收点，再开下一个。

---

## 11. 统一约定
<!-- #endregion -->
<!-- #region 11. 统一约定 -->

- **错误处理**：所有 API 返回 §5.1 的 `{ok, error, message, reason?}` 结构。`error` 是错误码，`message` 只用于展示，`reason` 是可选的结构化原因（如 `plan_expired`、`weekend_confirm`）；前端控制流只读 `error` 与 `reason`，不得比对 `message` 文案。前端在 `src/lib/api.ts` 中把错误码映射为中文提示，组件不得自行拼错误文案。
- **加载态**：所有数据库/API 调用必须有 loading 与失败态，禁止空白页。
- **时间**：数据库存 UTC；前端展示按 `Asia/Shanghai` 格式化（复用阶段一 `src/lib/format.ts`）。限次判断在服务端按 UTC+8 自然日计算。
- **类型**：严格 TS，禁止 `any`；确需宽松时用 `unknown` + 类型守卫。
- **可复现**：题库种子、prompt 模板、错误文案都写进代码库，不放在对话里。

---

## 12. 待提供 / 开放问题
<!-- #endregion -->
<!-- #region 12. 待提供 / 开放问题 -->

以下需要项目所有者提供，否则相关 Ticket 无法完成：

1. **Supabase 项目**：注册并创建项目，提供 URL 与 anon key（T01）。
2. **DeepSeek 账号与 API Key**：充值少量金额，密钥只填到 Supabase Edge Function Secrets（T09）。
3. **首个管理员账号**：注册后提供邮箱，由所有者在 Supabase Dashboard 将其 `profiles.role` 改为 `admin`（T04/T14）。
4. **题库内容**：确认使用阶段一自编题导出 CSV，还是另行准备（T06）。

**默认决策**（如无异议即按此执行）：模型用 `deepseek-v4-pro`；每日限次 5；月度预算 100 元；不做 Excel 导入（用 CSV）；不做真实录音；阶段一演示数据不迁移。

---

*下一步：按 §10 拆出 18 个 Ticket（每个含目标、改动文件、验收点），逐个实现。*

<!-- #endregion -->