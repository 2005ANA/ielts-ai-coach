# P1-02 · 类型、假数据、状态与工具函数

- 状态：Done
- 阶段：阶段一
- 依赖：P1-01
- 规格：[03-阶段一范围](../../spec/03-scope-phase-1.md)

## 目标

建立全站共用的数据模型、假数据与本地状态，让各页面无需后端即可读写练习记录。

## 范围

- 科目、题目、题套、作答记录、成绩报告、写作提交、口语记录、管理端预览等类型。
- 听力、阅读、写作、口语四科假数据。
- 首页统计与种子记录。
- 全局状态与 `localStorage` 持久化。
- 计分、格式化、科目样式工具。

## 实现要点

- `src/types/index.ts`
  - 统一领域类型与联合类型。
- `src/data/`
  - `subjects.ts`：四科元信息。
  - `listening.ts`：听力题套、题目、音频占位信息。
  - `reading.ts`：阅读文章、题套、题目。
  - `writing.ts`：Task 1 / Task 2 题目、示例范文。
  - `speaking.ts`：Part 1/2/3 话题与提示。
  - `records.ts`：种子做题记录。
  - `admin.ts`：示例导入文件、字段映射、预览行、题目列表。
- `src/context/AppStateContext.tsx`
  - 保存 `user`、`attempts`、`writingSubmissions`、`speakingAttempts`。
  - 提供 `login`、`logout`、`addAttempt`、`addWritingSubmission`、`addSpeakingAttempt`、`resetDemoData`。
  - 使用固定 key `ielts-studio-demo-v1`。
- `src/hooks/useLocalStorage.ts`
  - 读写 JSON，并在解析失败时回退默认值。
- `src/lib/score.ts`
  - 客观题判定、作答记录构建、分数报告构建。
- `src/lib/format.ts`
  - 时间、百分比、分数、日期、词数格式化。
- `src/lib/subjectStyle.ts`
  - 四科图标、颜色与文案映射。

## 设计约束

- 所有数据仅存在浏览器本地，不发起网络请求。
- 假数据 ID 稳定，便于深链与结果页回查。
- 刷新后记录不丢失。
- 提供一键重置，恢复到初始演示数据。

## 验收标准

- [x] 四科均有可展示的题套或话题。
- [x] 听力、阅读交卷后写入 attempt。
- [x] 写作、口语提交后分别写入对应记录。
- [x] 刷新页面后记录仍在。
- [x] 重置后回到种子状态。
- [x] 源码中无网络请求。
