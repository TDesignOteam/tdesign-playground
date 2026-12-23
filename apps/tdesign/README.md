# TDesign 应用

接入 `tdesign-react`、`tdesign-vue` 和 `tdesign-vue-next`，提供各框架的默认示例、组件库资源与交互适配。开发和验证命令见 [项目概览](../../README.md)，公共接口与其他应用的接入方式见 [通用 Playground](../../packages/playground/README.md)。

## 应用入口

| 文件 | 职责 |
| --- | --- |
| [`src/config.ts`](src/config.ts) | 声明框架、组件库版本、资源入口和扩展导入策略 |
| [`src/adapter.ts`](src/adapter.ts) | 处理组件库导出、Vue 插件、控件选择器与表单标签 |
| [`src/main.tsx`](src/main.tsx) | 导入预编译示例，挂载工作台并设置应用图标 |
| [`src/iframe.ts`](src/iframe.ts) | 挂载沙盒，传入运行环境与 TDesign 适配器 |
| [`src/assets/examples/`](src/assets/examples/) | React、Vue 2 和 Vue 3 的默认示例 |
| [`vite.config.ts`](vite.config.ts) | 组合通用构建集成与应用构建配置 |
| [`public/`](public/) | 提供 `favicon.svg` 和分享徽章 `badge.svg` |

## 组件库配置

[`src/config.ts`](src/config.ts) 从 [`package.json`](package.json) 读取默认组件库版本，工作区状态和缓存使用独立的 `tdesign-playground` 存储前缀。默认版本在构建时复制到同源 `vendor/`，编辑后运行自定义源码时按需加载编译 Worker。

- 主库脚本与样式入口为 `dist/tdesign.min.js` 和 `dist/tdesign.min.css`。
- 各框架使用对应的 TDesign 图标包，源码引用图标时自动加载。
- Vue 3 和 React 支持对应的 Chat 包；`@tdesign/*` 扩展按配置中的包名和仓库规则校验，导入后需在面板的版本列表中选中。

运行环境字段与下载来源见 [通用包配置约定](../../packages/playground/README.md#配置约定)。

## 使用说明与部署

使用说明维护于 [`guide.md`](guide.md)，应用构建时生成 `/guide/` 说明页和 `/guide.md` 文档，实际地址包含当前构建的 `base` 前缀。正文格式与配置占位符见 [说明页生成](../../packages/playground/README.md#说明页生成)。

正式站与 PR 预览的发布流程见 [部署说明](../../.github/DEPLOYMENT.md)。
