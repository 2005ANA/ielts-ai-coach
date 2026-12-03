# IELTS Studio · 雅思学习网站

面向电脑和平板的雅思练习网站。阶段一是**纯前端原型**：全部题目、范文、批改与口语反馈都来自本地假数据，**不接 API、不接后端、零成本**。

## 当前状态

- **阶段一：已完成**。10 个页面、完整学习流程、响应式布局、本地记录持久化均已实现并通过验证。
- **阶段二：未开始**。账号、云端同步、题库导入、AI 批改与成本控制已拆成 Backlog 工单。

## 快速开始

```bash
npm install
npm run dev        # 本地开发，默认 http://localhost:5173
npm run build      # 类型检查 + 生产构建
npm run preview    # 预览生产构建
```

## 文档导航

### 需求规格（spec）

[打开 spec 索引](spec/README.md)

- [01 · 项目目标与定位](spec/01-product-goal.md) — 产品定位、目标用户、三个核心模块
- [02 · 约束与技术选型](spec/02-constraints-stack.md) — 开发方式、部署、技术栈、预算与密钥约束
- [03 · 阶段一范围](spec/03-scope-phase-1.md) — 前端原型范围、非目标与完成标准
- [04 · 阶段二范围](spec/04-scope-phase-2.md) — 后端、API、云端与成本控制范围
- [05 · 页面结构](spec/05-pages.md) — 页面树、核心元素与当前路由映射
- [06 · 开发顺序](spec/06-delivery-order.md) — 六步交付顺序
- [07 · 多端适配验收](spec/07-responsive-acceptance.md) — 电脑 / 平板验收口径与验证记录
- [08 · 风险与合规](spec/08-risks-compliance.md) — 版权、API 成本与方向建议

### 实施工单（tickets）

[打开 tickets 索引](tickets/README.md)

#### 阶段一 · 前端原型（全部 Done）

- [P1-01 · 项目骨架与技术栈](tickets/phase-1/P1-01-scaffold.md)
- [P1-02 · 类型、假数据、状态与工具函数](tickets/phase-1/P1-02-mock-data-state.md)
- [P1-03 · 布局、导航与通用 UI](tickets/phase-1/P1-03-layout-ui.md)
- [P1-04 · 首页与题库列表](tickets/phase-1/P1-04-home-bank.md)
- [P1-05 · 听力练习与交卷](tickets/phase-1/P1-05-listening.md)
- [P1-06 · 阅读练习与交卷](tickets/phase-1/P1-06-reading.md)
- [P1-07 · 模考结果与错题解析](tickets/phase-1/P1-07-results.md)
- [P1-08 · 写作批改与报告](tickets/phase-1/P1-08-writing.md)
- [P1-09 · 口语练习与模拟反馈](tickets/phase-1/P1-09-speaking.md)
- [P1-10 · 登录界面与个人中心](tickets/phase-1/P1-10-login-profile.md)
- [P1-11 · 后台导入占位与管理列表](tickets/phase-1/P1-11-admin.md)
- [P1-12 · 构建、响应式走查与零 API 审计](tickets/phase-1/P1-12-responsive-verification.md)

#### 阶段二 · 完整功能（全部 Backlog）

- [P2-01 · Supabase 账号系统](tickets/phase-2/P2-01-auth.md)
- [P2-02 · 云端做题记录与批改历史](tickets/phase-2/P2-02-cloud-sync.md)
- [P2-03 · 题库批量导入](tickets/phase-2/P2-03-question-import.md)
- [P2-04 · 写作 / 口语 AI 批改](tickets/phase-2/P2-04-ai-grading.md)
- [P2-05 · 学习统计与薄弱分析](tickets/phase-2/P2-05-learning-stats.md)
- [P2-06 · 成本控制与上线部署](tickets/phase-2/P2-06-cost-control-deploy.md)

## 技术栈

- React 19 + TypeScript（strict）
- Vite 6
- Tailwind CSS v4（`@tailwindcss/vite`，CSS-first `@theme`）
- React Router v7
- lucide-react
- clsx

## 项目结构

```text
.
├── README.md                 # 本文件，文档总入口
├── 雅思学习网站-需求说明书.md  # 原始需求，唯一事实来源
├── spec/                     # 需求规格分段
├── tickets/                  # 实施工单
│   ├── phase-1/              # 阶段一，已完成
│   └── phase-2/              # 阶段二，待办
├── src/
│   ├── components/           # 布局、通用 UI、练习组件
│   ├── context/              # 全局状态与 localStorage
│   ├── data/                 # 四科假数据与管理端示例
│   ├── hooks/                # 倒计时、本地存储
│   ├── lib/                  # 计分、格式化、样式工具
│   ├── pages/                # 10 个页面
│   ├── types/                # 领域类型
│   ├── App.tsx               # 路由
│   └── index.css             # Tailwind 与设计令牌
├── public/
└── dist/                     # 生产构建产物
```

## 验证摘要

- `npm run build` 通过：`tsc --noEmit` 无错误，Vite 构建成功。
- 无头 Chrome 冒烟测试 84/84 通过：路由渲染、写作 / 口语流程、听力交卷、登录跳转、重置弹窗、管理页模拟导入。
- 1440px / 1024px / 768px 三档宽度逐页检查：无页面级横向溢出，无运行时异常。
- 源码审计：无 `fetch`、axios、WebSocket 或外部 API 地址。

## 边界与限制

- 登录、录音、音频播放、写作批改、口语反馈、题库导入均为**本地模拟**。
- 登录不拦截路由，记录只存在当前浏览器 `localStorage`。
- 后台“上传”不解析真实文件，导入结果不写入题库。
- 响应式验证基于无头 Chrome 视口，尚未在真实 iPad / 安卓平板上实测。

## 原始需求

完整需求见 [雅思学习网站-需求说明书.md](雅思学习网站-需求说明书.md)。`spec/` 是它的主题分段，若两者冲突，以原始说明书为准。
