# Triage Labels

本仓库的票不使用平台标签，状态记录为票文件顶部附近的 `Status:` 行。状态字符串固定为以下五个，不要另造同义词。

| `Status:` 值 | 含义 |
| ------------ | ---- |
| `ready-for-agent` | 规格完整、边界清楚，AFK agent 可以直接开工 |
| `needs-human` | 需要人来做：评估、决策、补充信息或人工实现 |
| `in-progress` | 已被认领，正在实现 |
| `done` | 已结束：完成并通过验收，或明确不做（在文件里写明原因） |
| `blocked` | 被其他票或外部条件阻塞，暂时不能开工；在 `Blocked by:` 行写明依赖 |

每个票还应有一个类别，写在 `Category:` 行：`bug`（有东西坏了）或 `enhancement`（新功能或改进）。

## 与 triage 技能的对应

`triage` 技能使用五个 canonical 角色。它提到某个角色时，按下表落到本仓库的状态：

| canonical 角色 | 本仓库状态 | 说明 |
| -------------- | ---------- | ---- |
| `needs-triage` | `needs-human` | 需要维护者评估 |
| `needs-info` | `needs-human` | 等待报告者补充信息；把待答问题写进 `## Comments` |
| `ready-for-agent` | `ready-for-agent` | 规格完整，可交给 AFK agent |
| `ready-for-human` | `needs-human` | 需要人工实现 |
| `wontfix` | `done` | 不再处理；在文件里写明原因后结束该票 |

`in-progress` 和 `blocked` 由实现流程维护，`triage` 技能不会主动写入。状态冲突时先向维护者确认，不要自行覆盖。
