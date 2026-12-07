# IELTS Studio · 雅思学习网站

面向电脑和平板的雅思练习网站。阶段一是**纯前端原型**：题目、范文、批改与口语反馈都来自本地假数据，不接 API、不接后端。阶段二已完成改造为真实产品：Supabase 账号与数据库 + DeepSeek AI 批改。

## 当前状态

- **阶段一：已完成并通过验证**。10 个页面、完整学习流程、响应式布局、本地记录持久化。
- **阶段二：进行中**。T01（工程配置）、T02（建表 / RLS / 触发器，已在 Supabase Dashboard 执行并验证）、T03（Supabase Auth 认证上下文，本地登录实测通过）、T04（路由守卫与角色）、T05（题库数据层与筛选，含练习页断链修复）、T06（后台 CSV 导入，已用 10 行示例 CSV 实测入库）、T07（听力/阅读判分改造，attempts 已落库）、T08（结果页改为按 attemptId 读数据库，含越权与空态处理）、T09（ai-correct 骨架：Bearer 鉴权、UTC+8 当日限次、全站月度预算）、T10（DeepSeek 写作批改：prompt、BandReport 校验、submissions 与 ai_usage 落库、前端 api 封装）、T11（写作页接入 AI 批改：批改中/失败态、真实 BandReport 渲染、`?submission=` 深链从数据库回看）、T12（口语批改接入 AI：SpeakingFeedback 校验、speaking_submissions 与 ai_usage 落库、口语页批改中/失败态与 `?submission=` 深链）、T13（个人中心统计改从 Supabase 聚合，趋势图/频次/薄弱题型/历史列表全部按 user_id 隔离）、T14（后台管理页：SQL 收口到 admin.ts、CSV 解析与写库职责拆分、题集删除与失败回滚、错误码中文映射、RLS 管理员策略兜底）、T15（统一错误处理：AI 错误码与 Auth 错误集中映射中文、页面级兜底文案集中化、13 个文件补齐 loading/失败态）、T16（CI：push/PR 到 main 自动跑 `npm ci` 与 `npm run build`；`vercel.json` SPA 回退已确认）、T17（多端适配：触屏目标 ≥44px、平板输入改 text-base、宽表格横向滚动兜底，逐页核对 375/768/1024/1280/1440）、T18（端到端总验收：F1–F10 逐条核对，首页与后台补齐真实数据，报告见 [`验收报告.md`](验收报告.md)）已完成。阶段二验收通过。

- **真实链路已部署验证**：`ai-correct` 已部署到 Supabase 项目 `hzpkpbhqsxzrzaxoilih`，写作与口语批改均端到端跑通；因 DeepSeek V4 默认开启思考模式导致 25s 超时，已改为关闭思考 + 45s 超时（`21ac73d`）。数据库已确认 submissions 落库、`ai_usage` 成本非 0。

## 文档导航（唯一事实来源）

阶段二以根目录这几份为准，给 Kimi Code 的指令也只引用它们：

| 文档 | 作用 |
|---|---|
| [PRD.md](PRD.md) | 产品需求，F1–F10 与非目标 |
| [SPEC.md](SPEC.md) | 技术规格：数据库、RLS、Edge Function、环境变量、目录结构 |
| [TICKETS.md](TICKETS.md) | 执行清单 T01–T18，每票含验收点与给 Kimi 的提示词 |
| [Kimi指令集.html](Kimi指令集.html) | 把 Ticket 提示词拆成可复制卡片，带完成进度标记 |
| [文档阅读器.html](文档阅读器.html) | PRD / SPEC / TICKETS 的折叠阅读器 |
| [雅思学习网站-需求说明书.md](雅思学习网站-需求说明书.md) | 阶段一原始需求，历史资料 |

**注意**：[`archive/`](archive/README.md) 里的 `spec/` 和 `tickets/` 是过期草案，与现行规格有实质冲突，**不要按它们实施**。

## 快速开始

```bash
npm install
npm run dev        # 本地开发，默认 http://localhost:5173
npm run build      # 类型检查 + 生产构建
npm run preview    # 预览生产构建
```

阶段二还需要本地 `.env.local`（复制 `.env.example` 后填入 Supabase Project URL 与 anon key）。该文件已被 Git 忽略，绝不提交。

## 技术栈

- React 19 + TypeScript（strict）
- Vite 6
- Tailwind CSS v4（`@tailwindcss/vite`，CSS-first `@theme`）
- React Router v7
- lucide-react、clsx
- 阶段二新增：@supabase/supabase-js、papaparse；Supabase Edge Functions（Deno）

## 项目结构

```text
.
├── README.md                    # 本文件，文档总入口
├── PRD.md / SPEC.md / TICKETS.md # 阶段二唯一事实来源
├── Kimi指令集.html / .txt        # 可复制的逐票指令
├── 文档阅读器.html               # 折叠阅读器
├── 雅思学习网站-需求说明书.md     # 阶段一原始需求
├── archive/                     # 过期草案，只读，勿按此实施
│   ├── spec/                    # 阶段一主题规格
│   └── tickets/                 # P1 / P2 旧工单
├── supabase/
│   ├── migrations/              # 数据库迁移（0001_init.sql）
│   └── functions/ai-correct/    # AI 批改 Edge Function
├── src/
│   ├── components/              # 布局、通用 UI、练习组件
│   ├── context/                 # 全局状态与 localStorage
│   ├── data/                    # 四科假数据与管理端示例
│   ├── hooks/                   # 倒计时、本地存储
│   ├── lib/                     # 计分、格式化、Supabase Client
│   ├── pages/                   # 10 个页面
│   ├── types/                   # 领域类型
│   ├── App.tsx                  # 路由
│   └── index.css                # Tailwind 与设计令牌
└── public/
```

## 阶段一验证摘要

- `npm run build` 通过：`tsc --noEmit` 无错误，Vite 构建成功。
- 无头 Chrome 冒烟测试 84/84 通过：路由渲染、写作 / 口语流程、听力交卷、登录跳转、重置弹窗、管理页模拟导入。
- 1440px / 1024px / 768px 三档宽度逐页检查：无页面级横向溢出，无运行时异常。
- 源码审计：无 `fetch`、axios、WebSocket 或外部 API 地址。

## 阶段一边界（阶段二正在逐项解除）

- 登录、录音、音频播放、写作批改、口语反馈、题库导入均为**本地模拟**。
- 登录不拦截路由，记录只存在当前浏览器 `localStorage`。
- 后台“上传”不解析真实文件，导入结果不写入题库。
- 响应式验证基于无头 Chrome 视口，尚未在真实 iPad / 安卓平板上实测。

## Git

首次提交：`9b5a3d8 chore: 初始化仓库，纳入阶段一原型与 T01/T02 产物`。建议每个 Ticket 完成后单独提交一次，便于回滚。
