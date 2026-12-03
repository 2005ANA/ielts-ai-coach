# P1-01 · 项目骨架与技术栈

- 状态：Done
- 阶段：阶段一
- 依赖：无
- 规格：[02-约束与技术选型](../../spec/02-constraints-stack.md)

## 目标

搭建可开发的 React 前端工程，确定样式方案与构建命令，为后续页面提供统一基线。

## 范围

- Vite + React + TypeScript。
- Tailwind CSS v4，使用 `@tailwindcss/vite` 插件。
- 路由、图标与 className 合并工具。
- TypeScript strict 模式。
- Vercel 静态部署配置。

## 实现要点

- `package.json`
  - 脚本：`dev`、`build`、`preview`。
  - 依赖：`react`、`react-dom`、`react-router-dom`、`lucide-react`、`clsx`。
- `vite.config.ts`
  - 启用 `@vitejs/plugin-react` 与 `@tailwindcss/vite`。
- `tsconfig.json`
  - 开启 strict。
- `src/index.css`
  - 使用 CSS-first `@theme` 定义颜色、圆角、阴影等设计令牌。
  - 不创建 `tailwind.config.js`。
- `src/main.tsx`
  - 挂载 React 根节点并引入全局样式。
- `vercel.json`
  - SPA 回退到 `index.html`，保证刷新子路由可访问。

## 明确不引入

- ESLint / Prettier。
- 第三方 UI 组件库。
- 图表库。
- axios。

## 验收标准

- [x] `npm run dev` 可启动开发服务器。
- [x] `npm run build` 通过 `tsc --noEmit` 与 Vite 构建。
- [x] Tailwind 工具类在页面中生效。
- [x] 子路由刷新不返回 404（部署配置层面）。
