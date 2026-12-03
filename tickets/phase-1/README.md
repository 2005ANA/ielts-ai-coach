# 阶段一 · 前端原型工单

[← 返回工单总索引](../README.md) · [← 返回项目首页](../../README.md)

阶段一目标是做出界面漂亮、交互完整、可点击演示的纯前端原型：**不接 API、不接后端、零成本**。本阶段 12 张工单已全部完成。

## 工单列表

| 工单 | 内容 | 依赖 | 状态 |
|---|---|---|---|
| [P1-01](P1-01-scaffold.md) | 项目骨架与技术栈 | 无 | Done |
| [P1-02](P1-02-mock-data-state.md) | 类型、假数据、状态与工具函数 | P1-01 | Done |
| [P1-03](P1-03-layout-ui.md) | 布局、导航与通用 UI | P1-01、P1-02 | Done |
| [P1-04](P1-04-home-bank.md) | 首页与题库列表 | P1-03 | Done |
| [P1-05](P1-05-listening.md) | 听力练习与交卷 | P1-04 | Done |
| [P1-06](P1-06-reading.md) | 阅读练习与交卷 | P1-04 | Done |
| [P1-07](P1-07-results.md) | 模考结果与错题解析 | P1-05、P1-06 | Done |
| [P1-08](P1-08-writing.md) | 写作批改与报告 | P1-03 | Done |
| [P1-09](P1-09-speaking.md) | 口语练习与模拟反馈 | P1-03 | Done |
| [P1-10](P1-10-login-profile.md) | 登录界面与个人中心 | P1-02、P1-03 | Done |
| [P1-11](P1-11-admin.md) | 后台导入占位与管理列表 | P1-03 | Done |
| [P1-12](P1-12-responsive-verification.md) | 构建、响应式走查与零 API 审计 | P1-01 至 P1-11 | Done |

## 推荐阅读顺序

1. 先看 [P1-01](P1-01-scaffold.md) 与 [P1-02](P1-02-mock-data-state.md)，了解工程与数据基线。
2. 再看 [P1-03](P1-03-layout-ui.md) 至 [P1-07](P1-07-results.md)，走通模考闭环。
3. 接着看 [P1-08](P1-08-writing.md) 至 [P1-11](P1-11-admin.md)，走通写作、口语、账户与管理端。
4. 最后看 [P1-12](P1-12-responsive-verification.md)，确认验证范围与未覆盖项。

## 验收结论

- 10 个页面可访问，核心流程可点击走通。
- 构建通过，冒烟测试 84/84 通过。
- 768 / 1024 / 1440px 无页面级横向溢出。
- 源码无任何网络请求。
