# Issue tracker: Local Markdown

本仓库的 issue 和 spec 以 Markdown 文件形式存放在 `.scratch/`。

## 约定

- 每个功能一个目录：`.scratch/<feature-slug>/`
- spec 为 `.scratch/<feature-slug>/spec.md`
- 实现票一票一文件：`.scratch/<feature-slug>/issues/<NN>-<slug>.md`，从 `01` 开始编号，绝不合并成单个 tickets 文件
- 票的状态记录为文件顶部附近的 `Status:` 行（状态字符串见 `triage-labels.md`）
- 评论和讨论历史追加到文件末尾的 `## Comments` 标题下
- 票的类别记录为 `Category:` 行，取值为 `bug` 或 `enhancement`

## 当技能要求「publish to the issue tracker」

在 `.scratch/<feature-slug>/` 下新建文件（目录不存在就先创建）。

## 当技能要求「fetch the relevant ticket」

读取对应的文件路径。用户通常会直接给出路径或票号。

## Wayfinding operations

供 `/wayfinder` 使用。**map** 是一个文件，每张子票对应一个文件。

- **Map**：`.scratch/<effort>/map.md`（Notes / Decisions-so-far / Fog 正文）。
- **子票**：`.scratch/<effort>/issues/NN-<slug>.md`，从 `01` 开始编号，问题写在正文里。`Type:` 行记录票的类型（`research`/`prototype`/`grilling`/`task`）；`Status:` 行记录 `claimed`/`resolved`。
- **阻塞**：顶部附近写 `Blocked by: NN, NN`。当它列出的每个文件都是 `resolved` 时，该票解除阻塞。
- **Frontier（前沿）**：扫描 `.scratch/<effort>/issues/`，找打开、未阻塞、未被认领的文件；编号最小者优先。
- **认领**：开工前先写 `Status: claimed` 并保存。
- **解决**：在 `## Answer` 标题下追加答案，写 `Status: resolved`，然后把上下文指针（要点 + 链接）追加到 `map.md` 的 Decisions-so-far。
