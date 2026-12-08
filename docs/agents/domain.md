# Domain Docs

工程技能在探索代码库时应如何使用本仓库的领域文档。

## 探索前先读这些

- **`GLOSSARY.md`**：位于仓库根目录。
- **`docs/adr/`**：读与当前工作区域相关的 ADR。

如果这些文件还不存在，**静默继续**。不要提示缺失，也不要主动建议提前创建。`/domain-modeling` 技能（经由 `/grill-with-docs` 和 `/improve-codebase-architecture`）会在术语或决策真正定下来时按需创建它们。

## 文件结构

本仓库只有一个限界上下文（雅思备考），采用单上下文布局，不拆分：

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-<decision>.md
│   └── 0002-<decision>.md
└── src/
```

不要创建 `GLOSSARY-MAP.md` 或 `src/<context>/` 下的分上下文文档。

## 使用术语表里的词汇

当输出命名一个领域概念时（票标题、重构提案、假设、测试名称），使用 `GLOSSARY.md` 中定义的术语。不要漂移到术语表明确避免的同义词。

如果需要的概念还不在术语表里，这是一个信号：要么你在发明项目不使用的语言（重新考虑），要么存在真实缺口（记下来交给 `/domain-modeling`）。

## 标记 ADR 冲突

如果输出与现有 ADR 矛盾，明确指出来，不要静默覆盖：

> _与 ADR-0007（event-sourced orders）矛盾，但值得重新讨论，因为……_
