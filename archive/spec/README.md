# 需求规格索引（Spec）

[← 返回项目首页](../README.md)

本目录把根目录的《雅思学习网站-需求说明书.md》按主题拆成可独立阅读的规格片段，便于逐项实现、评审和追踪。

- 唯一事实来源：`../雅思学习网站-需求说明书.md`
- 若本目录与原始说明书冲突，以原始说明书为准。
- 阶段一：已实现，并通过构建、冒烟测试与三档宽度检查。
- 阶段二：未开始，仅保留范围与验收口径。

## 分段文件

| 文件 | 对应原文 | 内容 |
|---|---|---|
| [01-product-goal.md](01-product-goal.md) | 一、项目目标与定位 | 产品定位、目标用户、三个核心模块 |
| [02-constraints-stack.md](02-constraints-stack.md) | 二、约束与技术选型 | 开发方式、部署、技术栈、预算与密钥约束 |
| [03-scope-phase-1.md](03-scope-phase-1.md) | 三、阶段一 | 前端原型范围、非目标与验收 |
| [04-scope-phase-2.md](04-scope-phase-2.md) | 三、阶段二 | 后端、API、云端与成本控制范围 |
| [05-pages.md](05-pages.md) | 四、页面结构 | 页面树、核心元素与当前路由映射 |
| [06-delivery-order.md](06-delivery-order.md) | 五、开发顺序建议 | 六步交付顺序 |
| [07-responsive-acceptance.md](07-responsive-acceptance.md) | 六、多端适配验收标准 | 电脑/平板验收口径与阶段一验证记录 |
| [08-risks-compliance.md](08-risks-compliance.md) | 七、风险与合规提示 | 版权、API 成本与方向建议 |

## 与工单的关系

- 实施拆分见 [`../tickets/README.md`](../tickets/README.md)。
- 每张阶段一工单都标注了对应的规格文件、涉及代码与验收项。
- 阶段二工单只描述范围与完成标准，不代表已排期。
