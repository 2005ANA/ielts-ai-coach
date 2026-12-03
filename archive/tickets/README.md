# 工单索引（Tickets）

[← 返回项目首页](../README.md)

本目录把需求拆成可独立验收的工单。每张工单包含目标、范围、实现要点、验收标准与状态。

## 状态说明

| 状态 | 含义 |
|---|---|
| `Done` | 已实现并通过验收 |
| `Backlog` | 已定义范围，尚未开始 |
| `Blocked` | 存在外部依赖，暂时无法推进 |

## 阶段一：前端原型（全部 Done）

[打开阶段一索引](phase-1/README.md)

| 工单 | 内容 | 依赖 | 状态 |
|---|---|---|---|
| [P1-01](phase-1/P1-01-scaffold.md) | 项目骨架与技术栈 | 无 | Done |
| [P1-02](phase-1/P1-02-mock-data-state.md) | 类型、假数据、状态与工具函数 | P1-01 | Done |
| [P1-03](phase-1/P1-03-layout-ui.md) | 布局、导航与通用 UI | P1-01、P1-02 | Done |
| [P1-04](phase-1/P1-04-home-bank.md) | 首页与题库列表 | P1-03 | Done |
| [P1-05](phase-1/P1-05-listening.md) | 听力练习与交卷 | P1-04 | Done |
| [P1-06](phase-1/P1-06-reading.md) | 阅读练习与交卷 | P1-04 | Done |
| [P1-07](phase-1/P1-07-results.md) | 模考结果与错题解析 | P1-05、P1-06 | Done |
| [P1-08](phase-1/P1-08-writing.md) | 写作批改与报告 | P1-03 | Done |
| [P1-09](phase-1/P1-09-speaking.md) | 口语练习与反馈 | P1-03 | Done |
| [P1-10](phase-1/P1-10-login-profile.md) | 登录界面与个人中心 | P1-02、P1-03 | Done |
| [P1-11](phase-1/P1-11-admin.md) | 后台导入占位与管理列表 | P1-03 | Done |
| [P1-12](phase-1/P1-12-responsive-verification.md) | 构建、响应式走查与零 API 审计 | 全部阶段一工单 | Done |

## 阶段二：完整功能（全部 Backlog）

[打开阶段二索引](phase-2/README.md)

| 工单 | 内容 | 依赖 | 状态 |
|---|---|---|---|
| [P2-01](phase-2/P2-01-auth.md) | Supabase 账号系统 | 阶段一验收 | Backlog |
| [P2-02](phase-2/P2-02-cloud-sync.md) | 云端做题记录与批改历史 | P2-01 | Backlog |
| [P2-03](phase-2/P2-03-question-import.md) | 题库批量导入 | P2-01、字段模板 | Backlog |
| [P2-04](phase-2/P2-04-ai-grading.md) | 写作 / 口语 AI 批改 | P2-01、P2-03、API 预算 | Backlog |
| [P2-05](phase-2/P2-05-learning-stats.md) | 学习统计与薄弱分析 | P2-02 | Backlog |
| [P2-06](phase-2/P2-06-cost-control-deploy.md) | 成本控制与上线部署 | P2-01、P2-04 | Backlog |

## 工单约定

- 一张工单只对应一个可独立验收的产出。
- 验收项使用复选框；阶段一工单全部勾选。
- 代码路径以仓库相对路径记录。
- 阶段二工单在开工前需要补充字段设计、接口约定与成本上限。
