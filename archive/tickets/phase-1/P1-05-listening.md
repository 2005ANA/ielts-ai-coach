# P1-05 · 听力练习与交卷

- 状态：Done
- 阶段：阶段一
- 依赖：P1-04
- 规格：[03-阶段一范围](../../spec/03-scope-phase-1.md)、[05-页面结构](../../spec/05-pages.md)

## 目标

跑通听力“进入题套 → 计时作答 → 交卷确认 → 结果页”的完整流程，音频与判分为本地模拟。

## 范围

- 听力题套页与题目渲染。
- 音频播放器占位。
- 倒计时。
- 答题表单与答题卡。
- 交卷确认弹窗。
- 作答记录写入与结果页跳转。

## 实现要点

- `src/pages/ListeningPage.tsx`
  - 路由：`/listening/:setId`。
  - 无效题套 ID 显示 404。
  - 维护 `answers` 与 `totalSeconds`。
  - 交卷时调用 `buildAttemptRecord` 与 `addAttempt`，跳转 `/results/:attemptId`。
- `src/components/practice/AudioPlayerMock.tsx`
  - 播放 / 暂停按钮与进度条占位，不加载真实音频。
- `src/components/practice/CountdownTimer.tsx`
  - 展示剩余时间；归零后自动交卷。
- `src/components/practice/QuestionForm.tsx`
  - 单选与填空题渲染。
- `src/components/practice/AnswerSheet.tsx`
  - 题号导航、已答 / 未答状态、快速定位。
- `src/components/practice/SubmitBar.tsx`
  - 固定底部交卷栏与未答题提示。
- `src/components/ui/Modal.tsx`
  - 交卷确认；支持取消与仍然交卷。

## 响应式要求

- 桌面题目区与答题卡双栏；平板窄屏改单栏或折叠答题卡。
- 答题卡题号在触屏上可点击。
- 固定交卷栏不遮挡最后一道题。

## 验收标准

- [x] 听力题套可正常渲染题目与选项。
- [x] 倒计时可运行。
- [x] 未答完交卷时出现确认弹窗。
- [x] 取消后留在当前页，确认后进入结果页。
- [x] 作答记录写入本地状态。
- [x] 刷新结果页仍可回查该记录。
- [x] 768px 宽度下无横向溢出。
