# P1-03 · 布局、导航与通用 UI

- 状态：Done
- 阶段：阶段一
- 依赖：P1-01、P1-02
- 规格：[05-页面结构](../../spec/05-pages.md)、[07-多端适配验收标准](../../spec/07-responsive-acceptance.md)

## 目标

提供全站一致的页面外壳、导航与基础组件，统一视觉语言并支撑电脑 / 平板响应式布局。

## 范围

- 应用外壳、顶部导航、页面标题区。
- 按钮、卡片、徽章、弹窗、标签页、进度条、环形进度、统计卡、空状态、科目图标。
- 桌面与平板导航形态。
- 全局背景、字体、颜色与间距基线。

## 实现要点

- `src/components/layout/AppShell.tsx`
  - 内容区 `max-w-[1280px]` 居中。
  - 统一页面内边距与底部安全区。
- `src/components/layout/TopNav.tsx`
  - 桌面横向导航；窄屏切换为汉堡菜单。
  - 登录状态与个人中心入口。
- `src/components/layout/PageHeader.tsx`
  - 标题、描述、右侧操作区。
- `src/components/ui/`
  - `Button`、`Card`、`Badge`、`Modal`、`Tabs`、`ProgressBar`、`ProgressRing`、`StatCard`、`EmptyState`、`SubjectIcon`。
- 设计令牌
  - 在 `src/index.css` 的 `@theme` 中集中定义。
  - 颜色语义：蓝色主色（`#2563eb`）、青绿强调、暖色警示。

## 响应式要求

- 内容区最大宽度 1280px，避免大屏行宽过长。
- 平板竖屏不出现挤压式多栏。
- 导航在窄屏可展开，不遮挡主内容。
- 弹窗在窄屏下保留边距并可滚动。

## 验收标准

- [x] 所有页面复用同一外壳。
- [x] 顶栏在桌面与窄屏均可用。
- [x] 通用组件可组合出各页面所需布局。
- [x] 768px 宽度下导航不产生整页横向滚动。
