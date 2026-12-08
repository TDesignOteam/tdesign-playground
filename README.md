# TDesign Playground

用于编写和比较 `tdesign-react`、`tdesign-vue-next` 和 `tdesign-vue` 示例。

均支持组件库的 npm 稳定版和 PR 测试包。可同步多个预览面板的操作、查看视觉差异，并通过链接分享示例。

## 开发与验证

| 命令               | 用途                                   |
| ------------------ | -------------------------------------- |
| `pnpm dev`         | 启动本地开发服务                       |
| `pnpm typecheck`   | 检查应用运行时及 ESLint 配置的类型     |
| `pnpm lint:fix`    | 自动修复 JS、TS、TSX 和 CSS 的规范问题 |
| `pnpm lint:eslint` | 自动修复脚本规范问题                   |
| `pnpm lint:css`    | 自动修复 CSS 规范问题                  |
| `pnpm lint:check`  | 只检查 ESLint 和 Stylelint，不改写文件 |
| `pnpm build`       | 执行类型检查并构建生产产物。           |
