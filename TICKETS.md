# 雅思学习网站 · 阶段二 Ticket 清单

| 项目 | 内容 |
|---|---|
| 文档版本 | v1.0 |
| 日期 | 2026-12-02 |
| 上游文档 | `PRD.md`（F1–F10）、`SPEC.md`（技术方案） |
| Ticket 数量 | 18 个（T01–T18），符合「不超过 20 个」约束 |
| 使用方式 | 一次只做一个 Ticket，验收通过后再开下一个 |

---

## 一、怎么用这份清单（零基础版）

**每个 Ticket 的标准循环：**

```
复制该 Ticket 的提示词 → 发给 Kimi Code → 等它做完
→ 跑 npm run build → 按「验收点」在浏览器/Supabase 里点一遍
→ 勾掉这个 Ticket → 再做下一个
```

**每个 Ticket 都必须满足的统一完成标准（Definition of Done）：**

1. `npm run build` 通过，无 TypeScript 报错。
2. 浏览器里实际操作过「验收点」里的每一步，能看到预期结果。
3. 没有引入计划外功能（不加词汇模块、不做真实录音、不接额外 API）。
4. 没有把任何密钥写进前端代码或 Git 仓库。
5. 新增或修改的配置都同步写进了 `.env.example` / `SPEC.md`（如有变化）。

**推荐执行顺序**（按依赖排，主线一条走到底）：

```
T01 → T02 → T03 → T04 → T05 → T06 → T07 → T08 → T09 → T10
→ T11 → T12 → T13 → T14 → T15 → T16 → T17 → T18
```

其中 T09–T12 是 AI 批改主线，T13/T14 依赖前面产生的数据，T16 之后才是部署与总验收。**不要跳票**——后面的 Ticket 会用到前面的表结构和类型。

**关于阻塞**：T01 需要你先提供 Supabase 项目和 DeepSeek 密钥（见 T01「开工前你要准备的东西」）。在拿到之前，可以让 Kimi Code 先做 T01 的本地部分（装依赖、建目录、写 `.env.example`），但表里的数据要等 Supabase 项目建好才能验。

---

## 二、Ticket 总览

| ID | 标题 | 对应 PRD | 前置 |
|---|---|---|---|
| T01 | 初始化 Supabase 项目与工程配置 | F10 | — |
| T02 | 建表、触发器与 RLS | F2/F8/F9 | T01 |
| T03 | Supabase Client 与认证上下文 | F1 | T02 |
| T04 | 路由守卫与角色 | F1 | T03 |
| T05 | 题库数据层改造与筛选 | F3 | T04 |
| T06 | 后台 CSV 导入 | F3 | T05 |
| T07 | 听力/阅读判分改造 | F4 | T05 |
| T08 | 结果页改造 | F4/F2 | T07 |
| T09 | ai-correct 骨架：鉴权与限流 | F5/F9 | T03 |
| T10 | DeepSeek 调用与写作批改 | F5 | T09 |
| T11 | 写作页改造 | F5 | T10 |
| T12 | 口语批改 | F6 | T10 |
| T13 | 个人中心与学习统计 | F7/F2 | T07/T08/T11/T12 |
| T14 | 后台管理页 | F8 | T06 |
| T15 | 统一错误处理 | F9 | T09–T14 |
| T16 | CI 与部署 | F10 | T15 |
| T17 | 多端回归与冒烟测试 | 非功能 | T16 |
| T18 | 端到端总验收 | 全部 | T17 |

---

## 三、逐个 Ticket

### T01 · 初始化 Supabase 项目与工程配置
<!-- #region T01 · 初始化 Supabase 项目与工程配置 -->

- **对应 PRD**：F10（部署与 CI 的前置）
- **前置**：无
- **目标**：让本地工程连得上 Supabase，密钥只在环境变量里，Git 仓库干净。
- **改动文件**：`package.json`、`.env.example`、`.gitignore`、`src/lib/supabase.ts`、`supabase/` 目录骨架。
- **实施要点**：
  - 安装 `@supabase/supabase-js`、`papaparse`、`xlsx`（xlsx 可先不装）。
  - 按 `SPEC.md §7` 写 `.env.example`（只有变量名和占位值），`.env.local` 加入 `.gitignore`。
  - `src/lib/supabase.ts` 只用 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_ANON_KEY`，绝不出现 service_role key。
- **开工前你要准备的东西**：
  1. 去 supabase.com 注册 → New project（区域选 Singapore 或离你近的）→ 记下 **Project URL** 和 **anon public key**（在 Settings → API 里）。
  2. 去 platform.deepseek.com 注册并充值少量金额 → 创建 API Key。
  3. 这两个值先只填进本地 `.env.local`（Supabase）和 Supabase Edge Function Secrets（DeepSeek，到 T09 再填），不要发给我或写进文档。
- **验收点**：
  - `npm run build` 通过。
  - `.env.example` 里有全部变量名，`.env.local` 不在 `git status` 里。
  - 前端代码里搜不到 `service_role` 字样。

**给 Kimi Code 的提示词**
```
请先完整阅读当前工作区里的 PRD.md 和 SPEC.md（只读），然后实现 T01：初始化 Supabase 项目与工程配置。
按 SPEC.md §2.2 安装 @supabase/supabase-js 和 papaparse；按 §7 写 .env.example（只含占位值）并把 .env.local 加入 .gitignore；按 §6.1 创建 src/lib/supabase.ts，只使用 VITE_SUPABASE_URL 与 VITE_SUPABASE_ANON_KEY，禁止出现 service_role key；建立 supabase/migrations 与 supabase/functions/ai-correct 目录骨架。
约束：不换现有前端栈（Vite 6 / React 19 / TS strict / Tailwind v4）；不接任何额外 API；不做计划外功能；密钥不得进入前端代码或 Git。
完成后跑 npm run build，并告诉我修改了哪些文件、构建是否通过。先不要提交 Git。
```

---

### T02 · 建表、触发器与 RLS
<!-- #endregion -->
<!-- #region T02 · 建表、触发器与 RLS -->

- **对应 PRD**：F2 / F8 / F9
- **前置**：T01
- **目标**：Supabase 里有 7 张业务表和完整行级安全，用户数据天然隔离。
- **改动文件**：`supabase/migrations/0001_init.sql`。
- **实施要点**：
  - 严格照 `SPEC.md §3.2` 建表、`§3.4` 建 RLS 策略，含 `handle_new_user` 与 `guard_role_change` 两个触发器。
  - 所有表 `enable row level security`，不遗漏。
  - 在文件顶部写注释说明这是阶段二初始 schema。
- **验收点**：
  - 在 Supabase SQL Editor 执行该 migration 无报错。
  - Table Editor 里能看到 7 张表。
  - 注册两个测试账号 A/B，各自插入一条 attempt，A 登录后查不到 B 的记录（RLS 生效）。
  - 尝试把 A 自己的 `profiles.role` 改成 `admin`，被触发器拒绝。

**给 Kimi Code 的提示词**
```
请先阅读 SPEC.md §3（数据库设计）与 §3.4（RLS），然后实现 T02：建表、触发器与 RLS。
在 supabase/migrations/0001_init.sql 中按 §3.2 逐字建表（7 张表、索引、约束），按 §3.4 启用 RLS 并创建全部策略，包含 handle_new_user 和 guard_role_change 两个触发器。不要遗漏任何一张表的 RLS。
约束：不改动 SPEC.md 定义的表名和字段名；不写 mock 数据；不做计划外表。
完成后告诉我 SQL 文件路径和你核对过的 RLS 策略清单。不要尝试连接我本地的 Supabase（我会自己在 Dashboard 执行）。
```

---

### T03 · Supabase Client 与认证上下文
<!-- #endregion -->
<!-- #region T03 · Supabase Client 与认证上下文 -->

- **对应 PRD**：F1
- **前置**：T02
- **目标**：注册 / 登录 / 退出 / 刷新保持会话，前端拿到用户与角色。
- **改动文件**：`src/context/AuthContext.tsx`、`src/main.tsx`、`src/pages/Login.tsx`。
- **实施要点**：
  - 用 `signUp` / `signInWithPassword` / `signOut` / `getSession` / `onAuthStateChange`。
  - 登录后查一次 `profiles` 得到 `role`，缓存在 Context。
  - 注册成功后提示「请查收验证邮件」或按 Supabase 项目设置处理（关闭邮箱验证时直接登录）。
  - 登录页保留阶段一视觉，不重做 UI。
- **验收点**：
  - 注册新账号 → 能登录 → 刷新页面仍是登录态 → 退出后需重新登录。
  - 在 Supabase Table Editor 的 `profiles` 里能看到这个用户，`role=student`。
  - 密码在数据库里不是明文（Supabase Auth 自动处理）。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §4 与现有 src/pages/Login.tsx、src/context 结构，实现 T03：Supabase Client 与认证上下文。
创建 src/context/AuthContext.tsx，用 Supabase Auth 实现 signUp / signInWithPassword / signOut / getSession / onAuthStateChange，登录后查询 profiles.role 并缓存；在 src/main.tsx 挂载 AuthProvider；改造 src/pages/Login.tsx 接入真实认证，保留阶段一视觉样式。
约束：只用 anon key；禁止 service_role；不做手机号登录、不做第三方登录；错误提示用中文。
完成后跑 npm run build，说明登录流程如何测试。
```

---

### T04 · 路由守卫与角色
<!-- #endregion -->
<!-- #region T04 · 路由守卫与角色 -->

- **对应 PRD**：F1
- **前置**：T03
- **目标**：未登录访问练习页被拦截并跳回原页面；普通学员进不了后台。
- **改动文件**：`src/App.tsx`、`src/components/layout/RequireAuth.tsx`、`RequireAdmin.tsx`。
- **实施要点**：
  - 按 `SPEC.md §4.3` 的权限表逐条设置守卫。
  - 跳登录时带 `?next=原路径`，登录成功后跳回。
  - 加载用户状态时显示 loading，不要闪一下登录页。
- **验收点**：
  - 未登录直接访问 `/writing` → 跳到 `/login?next=%2Fwriting`；登录后回到写作页。
  - 学员账号访问 `/admin` → 跳首页。
  - 访客能看首页和题库介绍，但不能进练习。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §4.3 权限表，实现 T04：路由守卫与角色。
创建 RequireAuth.tsx 与 RequireAdmin.tsx，在 src/App.tsx 中按权限表包裹对应路由；未登录访问受限页跳转 /login?next=<原路径>，登录成功后回跳；学员访问 /admin 跳首页；会话加载期间显示 loading 态避免闪烁。
约束：不改变现有路由路径和页面组件；不新增页面；角色只从 AuthContext 读取。
完成后跑 npm run build，并列出你设置的路由权限表。
```

---

### T05 · 题库数据层改造与筛选
<!-- #endregion -->
<!-- #region T05 · 题库数据层改造与筛选 -->

- **对应 PRD**：F3
- **前置**：T04
- **目标**：题库列表从数据库读取，筛选可用；阶段一假数据退出主路径。
- **改动文件**：`src/lib/mappers.ts`、`src/data/listening.ts|reading.ts|writing.ts|speaking.ts`、`src/pages/BankPage.tsx`。
- **前置数据**：先在 Supabase Dashboard 执行 `supabase/migrations/0002_content_fields.sql`，补齐 `title_en` / `audio` / `passage` / `group_hint`。
- **实施要点**：
  - 按 `SPEC.md §3.3` 在 `mappers.ts` 里做 `grp` ↔ `group` 等字段映射，并映射 `group_hint` ↔ `groupHint`、`title_en` ↔ `titleEn`、`audio` / `passage`。
  - `src/data/*.ts` 改为「从 Supabase 查询」的函数，保持原有导出签名，页面改动最小。
  - 筛选（科目 / 题型 / 难度）在前端对查询结果过滤即可，不必写复杂 SQL。
  - 空结果沿用阶段一 `EmptyState`。
- **验收点**：
  - 在 Supabase 里手工插入 1 条 `question_sets` + 2 条 `questions`，学员端题库页能看到并进入练习。
  - 三个筛选维度组合可用，空结果有提示。
  - `src/data/*.ts` 中不再有写死的题目数组作为主数据源。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §3.3 与 §6.2，实现 T05：题库数据层改造与筛选。数据库结构以执行完 0001_init.sql + 0002_content_fields.sql 后的最终定义为准，question_sets 已含 title_en / audio / passage，questions 已含 group_hint。
创建 src/lib/mappers.ts 处理数据库行与前端类型的映射（grp↔group、group_hint↔groupHint、title_en↔titleEn、audio / passage 原样映射，缺值时给类型安全的默认值）；把 src/data/listening.ts、reading.ts、writing.ts、speaking.ts 从静态假数据改为从 Supabase 查询的函数，保持原有导出签名；改造 src/pages/BankPage.tsx（工单正文里的 Bank.tsx 是笔误，实际文件名是 BankPage.tsx）使用新数据源，保留现有筛选交互与 EmptyState。
约束：页面组件不直接写 SQL；类型严格，禁止 any；保留阶段一视觉；不改 AdminPage。
完成后跑 npm run build，并说明我会怎样在 Supabase 里插入一条测试数据来验证。
```

---

### T06 · 后台 CSV 导入
<!-- #endregion -->
<!-- #region T06 · 后台 CSV 导入 -->

- **对应 PRD**：F3
- **前置**：T05
- **目标**：管理员上传 CSV → 字段映射预览 → 确认后批量入库。
- **改动文件**：`src/pages/Admin.tsx`、新增 `src/components/admin/ImportCsv.tsx`（可选拆分）。
- **实施要点**：
  - 用 `papaparse` 解析；字段映射下拉：科目、题型、题干、选项、答案、解析、音频链接、难度、时长。
  - 预览前几行，确认后按 `question_sets` + `questions` 结构插入。
  - 每份 CSV 生成一个题集；题干/选项/答案做基本非空校验，错误行跳过并提示。
  - 保持阶段一的拖拽上传视觉。
- **验收点**：
  - 用一份 10 行自编题 CSV（可从阶段一 `src/data/*.ts` 导出）导入成功。
  - 学员端题库能看到导入的题集，进入练习题目正确。
  - 故意传一份缺字段的 CSV，有清晰错误提示，不产生脏数据。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §3.2 题集/题目表结构与现有 src/pages/Admin.tsx，实现 T06：后台 CSV 导入。
用 papaparse 解析 CSV，做字段映射预览（下拉选择列→系统字段）、前几行预览、确认后批量插入 question_sets 与 questions；做非空校验，错误行跳过并汇总提示；保留阶段一拖拽上传视觉。
约束：只有管理员可用；不做真实 Excel 解析（用 CSV）；不做计划外的题目字段；数据只用我提供的自编题。
完成后跑 npm run build，并给我一份 10 行 CSV 示例用于验收。
```

---

### T07 · 听力/阅读判分改造
<!-- #endregion -->
<!-- #region T07 · 听力/阅读判分改造 -->

- **对应 PRD**：F4
- **前置**：T05
- **目标**：交卷后真实判分，结果写入 `attempts` 表。
- **改动文件**：`src/lib/score.ts`（改为通用判分）、`src/pages/Listening.tsx`、`Reading.tsx`。
- **实施要点**：
  - 判分逻辑保持纯函数，输入 `questions + answers`，输出 `score / total / accuracy / wrong`。
  - 交卷后先写 `attempts`，拿到 `attempt.id` 再跳结果页。
  - 听力/阅读计时与答题卡沿用阶段一，不重写。
- **验收点**：
  - 故意答错 2 题，得分和错题解析正确。
  - 在 Supabase `attempts` 表里能看到这条记录，`user_id` 是当前用户。
  - 刷新后记录仍在（来自数据库，不是 localStorage）。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §3.2 attempts 表与现有 src/lib/score.ts、练习页，实现 T07：听力/阅读判分改造。
把判分改为纯函数（输入题目与作答，输出分数/总数/正确率/错题列表）；交卷后写入 Supabase attempts 表，拿到记录 id 后跳转结果页；保留阶段一计时器、答题卡、交卷确认交互。
约束：页面不直接拼 SQL，统一走数据层；禁止 any；不做新题型。
完成后跑 npm run build，说明验收时该故意答错几题、在哪张表看记录。
```

---

### T08 · 结果页改造
<!-- #endregion -->
<!-- #region T08 · 结果页改造 -->

- **对应 PRD**：F4 / F2
- **前置**：T07
- **目标**：结果页从数据库读取 attempt，展示正确率与逐题解析。
- **改动文件**：`src/pages/Results.tsx`。
- **实施要点**：
  - 按 URL 的 `attemptId` 从数据库读取；查不到时显示友好空态，不要白屏。
  - 校验该记录属于当前用户（RLS 已兜底，前端再判一次）。
  - 环形分数、错题解析卡片沿用阶段一组件。
- **验收点**：
  - T07 交卷后跳到结果页，分数与错题解析正确。
  - 直接复制别人的 `attemptId` 访问 → 显示空态，看不到他人数据。
  - 刷新结果页仍正常。

**给 Kimi Code 的提示词**
```
请阅读现有 src/pages/Results.tsx 与 SPEC.md §3.2，实现 T08：结果页改造。
按 attemptId 从 Supabase 读取记录（不再读 localStorage），保留阶段一环形分数与错题解析组件；记录不存在或不属于当前用户时显示友好空态而非白屏。
约束：不新增页面；不改路由；数据访问走数据层。
完成后跑 npm run build，说明三种情况（正常/无记录/他人记录）分别显示什么。
```

---

### T09 · ai-correct 骨架：鉴权与限流
<!-- #endregion -->
<!-- #region T09 · ai-correct 骨架：鉴权与限流 -->

- **对应 PRD**：F5 / F9
- **前置**：T03
- **目标**：Edge Function 能校验用户、拦截超额请求，密钥只在服务端。
- **改动文件**：`supabase/functions/ai-correct/index.ts`、Supabase Secrets 配置。
- **实施要点**：
  - 严格按 `SPEC.md §5.1` 的执行顺序：JWT 校验 → 当日限次 → 月度预算 → 后续业务。
  - 从环境变量读 `DAILY_LIMIT`、`MONTHLY_BUDGET_CNY`、`DEEPSEEK_API_KEY`，不写死。
  - 此刻先返回「功能建设中」占位成功响应，用于验证闸门；真正的模型调用在 T10。
  - 限次按 UTC+8 自然日计算。
- **开工前你要准备的东西**：在 Supabase Dashboard → Edge Functions → Secrets 里填入 DeepSeek API Key（名字 `DEEPSEEK_API_KEY`），以及 `DAILY_LIMIT=5`、`MONTHLY_BUDGET_CNY=100`。
- **验收点**：
  - 不带 token 调用 → `401 unauthorized`。
  - 带有效 token 连续调用 6 次 → 第 6 次返回 `limit_exceeded`。
  - 前端代码与 `dist/` 里搜不到 DeepSeek 密钥。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §5.1 与 §7.2，实现 T09：ai-correct 骨架。
在 supabase/functions/ai-correct/index.ts 中实现：校验 Authorization Bearer token（用 supabase.auth.getUser）；按 UTC+8 当日查 ai_usage 计数，达到 DAILY_LIMIT 返回 limit_exceeded；查本月累计 cost_cny 达到 MONTHLY_BUDGET_CNY 返回 budget_exceeded；全部从 Deno.env 读取配置，不写死。此步先返回占位成功响应，模型调用留到下一个 Ticket。
约束：所有错误返回 §5.1 的 {ok:false,error,message} 结构；密钥绝不下发前端；不调用外部模型。
完成后告诉我如何本地调用这个函数做鉴权与限次测试。
```

---

### T10 · DeepSeek 调用与写作批改
<!-- #endregion -->
<!-- #region T10 · DeepSeek 调用与写作批改 -->

- **对应 PRD**：F5
- **前置**：T09
- **目标**：写作提交后拿到真实的分项评分报告，并落库。
- **改动文件**：`supabase/functions/ai-correct/index.ts`、`prompts.ts`、`src/lib/api.ts`。
- **实施要点**：
  - 按 `SPEC.md §5.2` 调 DeepSeek：强制 `response_format: json_object`、`temperature 0.3`、`max_tokens 2000`。
  - 按 `§5.3` 写 `BandReport` 结构校验与 prompt 模板（prompt 单独放 `prompts.ts`）。
  - 成功后写 `writing_submissions.status='done'` 和 `ai_usage`（token、成本、模型名）。
  - 失败写 `status='failed'`，返回 `upstream_error`。
  - 前端 `src/lib/api.ts` 封装调用与错误码 → 中文提示。
- **验收点**：
  - 在 Supabase 函数控制台用示例作文调用，30 秒内返回完整 JSON 报告。
  - `writing_submissions` 与 `ai_usage` 各多一条记录，成本字段非 0。
  - 故意传空内容 → 返回 `invalid_input` 友好提示。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §5.2、§5.3，实现 T10：DeepSeek 调用与写作批改。
在 ai-correct 中实现 kind='writing' 分支：按 §5.2 用 fetch 调 DeepSeek（response_format json_object，模型从 DEEPSEEK_MODEL 读取）；prompt 模板单独放 prompts.ts；解析并校验 BandReport 结构（与 src/types/index.ts 一致）；成功后写 writing_submissions(status=done,report) 和 ai_usage(tokens_in/out,cost_cny,model)，失败写 status=failed 并返回 {ok:false,error:'upstream_error'}。创建 src/lib/api.ts 封装前端调用与中文错误映射。
约束：密钥只在 Deno.env；超时 25 秒；不做口语分支（下一个 Ticket）；不加额外依赖。
完成后跑 npm run build（前端部分），说明如何测试并核对用量记录。
```

---

### T11 · 写作页改造
<!-- #endregion -->
<!-- #region T11 · 写作页改造 -->

- **对应 PRD**：F5
- **前置**：T10
- **目标**：写作页提交走真实 API，报告入库并可在个人中心回看。
- **改动文件**：`src/pages/Writing.tsx`。
- **实施要点**：
  - 提交调用 `src/lib/api.ts`，显示批改中状态（避免用户以为卡住）。
  - 渲染真实 `BandReport`：四项评分条、优点、改进、句子升级卡（沿用阶段一组件）。
  - 支持 `?submission=<id>` 深链回看历史报告。
  - 大小作文切换与草稿保留沿用阶段一。
- **验收点**：
  - 提交一篇作文 → 30 秒内出现真实报告。
  - 刷新页面或带 `?submission=` 重新打开 → 报告仍在。
  - 未登录访问 → 被 T04 的守卫拦截。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §5.3 与现有 src/pages/Writing.tsx，实现 T11：写作页改造。
提交改为调用 src/lib/api.ts 的批改接口，显示批改中 loading 态；用返回的 BandReport 渲染四项评分、优点、改进、句子升级（复用阶段一组件）；支持 ?submission=<id> 深链读取历史报告；保留 Task1/2 切换与草稿保留。
约束：不在前端调用 DeepSeek；错误提示走 api.ts 统一映射；不加新页面。
完成后跑 npm run build，说明批改中和失败态分别显示什么。
```

---

### T12 · 口语批改
<!-- #endregion -->
<!-- #region T12 · 口语批改 -->

- **对应 PRD**：F6
- **前置**：T10
- **目标**：口语文本提交后返回四维真实反馈，与写作共用一套调用。
- **改动文件**：`supabase/functions/ai-correct/prompts.ts`、`index.ts`、`src/pages/Speaking.tsx`。
- **实施要点**：
  - 在 `ai-correct` 增加 `kind='speaking'` 分支，复用 T09/T10 的鉴权、限次、模型调用、落库逻辑。
  - 按 `SPEC.md §5.3` 的 `SpeakingFeedback` 结构输出并校验。
  - 口语页提交的是转写文本（真实录音仍按 PRD 非目标，沿用占位交互）。
  - 计入同一个每日限次池。
- **验收点**：
  - 提交一段口语文本 → 返回四维评分与建议。
  - `speaking_submissions` 和 `ai_usage` 各多一条记录。
  - 写作+口语合计第 6 次调用被限次拦截（共用配额）。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §5.1/§5.3 与现有 src/pages/Speaking.tsx，实现 T12：口语批改。
在 ai-correct 中新增 kind='speaking' 分支，复用已有的鉴权/限次/预算/落库逻辑；新增口语 prompt 到 prompts.ts；按 SpeakingFeedback 结构校验输出并写 speaking_submissions；改造口语页提交走 src/lib/api.ts，保留阶段一模拟录音交互（不申请麦克风权限）。
约束：写作与口语共用同一每日限次池；不做真实语音识别；不加新依赖。
完成后跑 npm run build，说明口语反馈的字段和展示位置。
```

---

### T13 · 个人中心与学习统计
<!-- #endregion -->
<!-- #region T13 · 个人中心与学习统计 -->

- **对应 PRD**：F7 / F2
- **前置**：T07、T08、T11、T12
- **目标**：个人中心从数据库读数据，趋势图与薄弱项随做题更新。
- **改动文件**：`src/pages/ProfilePage.tsx`、`src/lib/score.ts`（统计纯函数）。
- **实施要点**：
  - 从 `attempts`、`writing_submissions`、`speaking_submissions` 聚合统计。
  - 正确率趋势（近 14 天）、练习频次、薄弱题型按正确率排序。
  - 保留阶段一图表视觉（SVG/CSS 手写，不引入图表库）。
  - 移除个人中心对 localStorage 的依赖。
- **验收点**：
  - 做完一套听力 → 个人中心记录数 +1，趋势图更新。
  - 换设备登录同一账号 → 看到相同记录。
  - 薄弱题型列表按正确率从低到高排序。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §3.1、§3.4、§6.2 与现有 src/pages/ProfilePage.tsx，实现 T13：个人中心与学习统计。
把数据源从 localStorage 改为 Supabase：聚合 attempts、writing_submissions、speaking_submissions，展示近 14 天正确率趋势、练习频次、薄弱题型排序；统计逻辑放 src/lib/score.ts 作为纯函数；保留阶段一 SVG/CSS 图表视觉。
约束：不引入图表库；每个用户只看自己数据；禁止 any。
完成后跑 npm run build，说明哪些统计会随做题实时更新。
```

---

### T14 · 后台管理页
<!-- #endregion -->
<!-- #region T14 · 后台管理页 -->

- **对应 PRD**：F8
- **前置**：T06
- **目标**：管理员看用户列表、维护题库、看用量与估算成本。
- **改动文件**：`src/pages/Admin.tsx`。
- **实施要点**：
  - 用户列表：从 `profiles` 读注册时间，联表统计练习/批改次数。
  - 题库：列出题集与题目，支持删除（管理员权限，RLS 已限制）。
  - 用量：`ai_usage` 汇总本月调用次数、token、估算成本；显示月度预算余量。
  - 保留 T06 的 CSV 导入入口。
- **验收点**：
  - 管理员登录 → 能看到全部用户和用量。
  - 学员账号访问 `/admin` → 被守卫拦截（T04）。
  - 删除一套题后，学员端题库不再显示。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §3.2/§3.4 与现有 src/pages/Admin.tsx，实现 T14：后台管理页。
从 Supabase 读取：profiles 用户列表（含各自练习/批改次数）、题集与题目列表（支持删除）、ai_usage 本月汇总（次数/token/估算成本/预算余量）；保留 T06 的 CSV 导入入口。
约束：仅管理员可见（依赖 T04 守卫）；不写复杂报表；不做批量编辑；新增数据访问走数据层。
完成后跑 npm run build，说明管理员与学员分别看到什么。
```

---

### T15 · 统一错误处理
<!-- #endregion -->
<!-- #region T15 · 统一错误处理 -->

- **对应 PRD**：F9
- **前置**：T09–T14
- **目标**：所有失败都有中文友好提示，不出现白屏或英文报错。
- **改动文件**：`src/lib/api.ts`、各页面的错误分支、`src/components/ui/`（如有 Toast）。
- **实施要点**：
  - 把 `unauthorized / limit_exceeded / budget_exceeded / upstream_error / invalid_input` 全部映射为中文提示。
  - 网络失败、超时、数据库错误统一兜底。
  - 所有数据库/API 调用都有 loading 与失败态。
- **验收点**：
  - 断网后提交作文 → 显示友好提示，页面不崩。
  - 超过每日限次 → 提示「今日批改次数已用完，明天再来」。
  - 全站随手点一遍，没有英文原始报错或白屏。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §5.1/§11 与现有 src/lib/api.ts，实现 T15：统一错误处理。
把全部错误码映射为中文友好提示（含 unauthorized/limit_exceeded/budget_exceeded/upstream_error/invalid_input），网络失败与超时统一兜底；检查所有涉及数据库/API 的页面，确保有 loading 与失败态，不出现白屏或英文原始报错。
约束：错误文案集中在 api.ts，不在组件里散落硬编码；不加新功能。
完成后跑 npm run build，列出你补过错误态的页面清单。
```

---

### T16 · CI 与部署
<!-- #endregion -->
<!-- #region T16 · CI 与部署 -->

- **对应 PRD**：F10
- **前置**：T15
- **目标**：push 自动跑类型检查与构建，线上可访问且刷新子路由不 404。
- **改动文件**：`.github/workflows/ci.yml`、`vercel.json`。
- **实施要点**：
  - GitHub Actions：checkout → setup-node(20+) → `npm ci` → `npm run build`。
  - Vercel 导入仓库，构建命令 `npm run build`，输出 `dist`。
  - `vercel.json` 配 SPA 回退。
  - Edge Function 用 `supabase functions deploy ai-correct` 单独部署。
- **验收点**：
  - push 到 GitHub → CI 全绿。
  - Vercel 线上能注册登录、能练习。
  - 线上直接访问 `/profile` 或刷新子路由 → 不 404。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §9，实现 T16：CI 与部署配置。
创建 .github/workflows/ci.yml（push/PR 到 main 时跑 npm ci 与 npm run build，Node 20+）；创建 vercel.json 配置 SPA 回退；给出 Vercel 部署与 supabase functions deploy ai-correct 的操作说明（不需要你真的执行部署）。
约束：CI 只跑构建与类型检查，不接额外服务；不把任何密钥写进 workflow 文件。
完成后跑 npm run build，并把部署步骤写成一段我能照着点的内容。
```

---

### T17 · 多端回归与冒烟测试
<!-- #endregion -->
<!-- #region T17 · 多端回归与冒烟测试 -->

- **对应 PRD**：非功能需求
- **前置**：T16
- **目标**：电脑与平板两端跑通完整闭环，无横向溢出。
- **改动文件**：冒烟测试脚本、`src/` 中发现的适配问题修复。
- **实施要点**：
  - 沿用阶段一无头 Chrome 冒烟脚本，补上登录后的流程（做题 → 结果 → 批改 → 个人中心）。
  - 在 375 / 768 / 1024 / 1280 / 1440 宽度逐页检查 `scrollWidth === clientWidth`。
  - 触屏目标 ≥ 44px；iPad 输入框字号 `text-base` 防自动放大。
- **验收点**：
  - 电脑和平板都能完成「登录 → 练习 → 批改 → 看统计」闭环。
  - 各宽度无横向滚动条、无文字溢出。
  - 冒烟测试全绿，无 console.error。

**给 Kimi Code 的提示词**
```
请阅读 SPEC.md §6（非功能需求在 PRD.md §6）与阶段一遗留的冒烟测试脚本，实现 T17：多端回归与冒烟测试。
把冒烟脚本扩展到登录后的完整流程；在 375/768/1024/1280/1440 宽度逐页检测横向溢出（scrollWidth === clientWidth）；修复发现的适配问题（触屏目标≥44px、输入框 text-base、表格 overflow-x-auto）。
约束：不引入新测试框架；不改视觉风格；修复要最小化。
完成后跑冒烟测试与 npm run build，报告通过率和修复的问题。
```

---

### T18 · 端到端总验收
<!-- #endregion -->
<!-- #region T18 · 端到端总验收 -->

- **对应 PRD**：F1–F10 全部
- **前置**：T17
- **目标**：按 PRD 的验收标准逐条确认，项目达到「真实产品」状态。
- **改动文件**：无（只验收与必要修补）。
- **验收点**（逐条对照 PRD §5）：
  - F1 注册登录、刷新保持、退出、未登录拦截 —— 通过。
  - F2 电脑做题平板可见、A 看不到 B —— 通过。
  - F3 导入 10 行 CSV，学员端可筛到并练习 —— 通过。
  - F4 答错 2 题得分与解析正确、记录入库 —— 通过。
  - F5 作文 30 秒内返回结构化报告、未登录被拒 —— 通过。
  - F6 口语返回四维反馈、计入限次 —— 通过。
  - F7 做题后趋势图与薄弱项更新 —— 通过。
  - F8 管理员看全量、学员访问后台被拒 —— 通过。
  - F9 前后端都搜不到密钥、超限有友好提示 —— 通过。
  - F10 CI 全绿、线上可访问、子路由不 404 —— 通过。
- **收尾**：把最终的环境变量清单、部署地址、管理员邮箱、月度成本记入项目文档。

**给 Kimi Code 的提示词**
```
请阅读 PRD.md §5 的 F1–F10 验收标准与 SPEC.md §12，执行 T18：端到端总验收。
逐条核对 F1–F10 的验收点，做只读检查与必要的最小修补；输出一份验收报告，标明每条是通过还是有问题，有问题的给出具体原因；最后整理环境变量清单、部署地址、管理员邮箱、当前月度成本估算。
约束：不要大改代码；只修补阻断验收的问题；不要引入计划外功能。
```

---

## 四、执行纪律（给自己看的）

1. **一次一个 Ticket**。做完、验完、勾掉，再开下一个。
2. **每个 Ticket 结束都跑 `npm run build`**，不要攒到最后一起查。
3. **遇到 Kimi Code 报错，先把报错原文发给我**，不要自己乱改配置——之前 Kimi 模型那次就是这么查出来的。
4. **密钥类操作**（Supabase Secrets、DeepSeek Key）你自己来做，不要交给 AI 写进代码。
5. **不要发散**：中途冒出来的新想法记在备忘录里，等 T18 之后再考虑。

---

*上游：SPEC.md · 下一步：从 T01 开始，先准备 Supabase 项目和 DeepSeek Key。*

<!-- #endregion -->