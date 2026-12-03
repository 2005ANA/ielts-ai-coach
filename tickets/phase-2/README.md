# 阶段二 · 完整功能工单

[← 返回工单总索引](../README.md) · [← 返回项目首页](../../README.md)

阶段二目标是在阶段一原型基础上接入真实账号、云端数据、题库导入与大模型批改，并建立成本防线。本阶段 6 张工单均为 **Backlog**，开工前需要补充字段设计、接口约定与预算上限。

## 工单列表

| 工单 | 内容 | 依赖 | 状态 |
|---|---|---|---|
| [P2-01](P2-01-auth.md) | Supabase 账号系统 | 阶段一验收 | Backlog |
| [P2-02](P2-02-cloud-sync.md) | 云端做题记录与批改历史 | P2-01 | Backlog |
| [P2-03](P2-03-question-import.md) | 题库批量导入 | P2-01、字段模板 | Backlog |
| [P2-04](P2-04-ai-grading.md) | 写作 / 口语 AI 批改 | P2-01、P2-03、API 预算 | Backlog |
| [P2-05](P2-05-learning-stats.md) | 学习统计与薄弱分析 | P2-02 | Backlog |
| [P2-06](P2-06-cost-control-deploy.md) | 成本控制与上线部署 | P2-01、P2-04 | Backlog |

## 建议实施顺序

1. [P2-01](P2-01-auth.md) 账号系统，建立用户身份。
2. [P2-02](P2-02-cloud-sync.md) 云端记录，替换本地存储。
3. [P2-03](P2-03-question-import.md) 题库导入，准备真实内容。
4. [P2-04](P2-04-ai-grading.md) AI 批改，形成付费价值点。
5. [P2-05](P2-05-learning-stats.md) 学习统计，增强留存。
6. [P2-06](P2-06-cost-control-deploy.md) 成本控制与上线。

## 开工前必须确认

- 题库 CSV / Excel 的字段模板与去重规则。
- Supabase 表结构与 RLS 策略。
- 批改模型的单价、每日次数与月度硬上限。
- API 密钥的服务端存放方式与告警渠道。
