# <img src="./apps/tdesign/public/favicon.svg" alt="" width="32" height="32" /> TDesign Playground

[![Node.js](https://img.shields.io/badge/node-%3E%3D22.18-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/) [![pnpm](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/) [![Vite](https://img.shields.io/badge/vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)

支持编写 `tdesign-react`、`tdesign-vue-next` 和 `tdesign-vue` 示例。要比较不同版本，可在多个面板中运行同一个示例，并为每个面板选择 npm 稳定版或 PR 测试包，以及 React、Vue 的运行时版本。

运行后可同步面板操作、对比画面和录制回放，并通过 “分享” 生成链接或 Markdown 徽章。

## 本地开发

```sh
nvm use
pnpm install
pnpm dev
```

## 本地验证

`pnpm lint:check` 检查脚本与样式。

`pnpm test` 和 `pnpm test:browser` 会各自进行类型检查和生产构建，再分别执行非浏览器测试和浏览器回归。
浏览器测试使用与 `playwright-core` 版本匹配的 Chromium。首次运行会自动下载无头浏览器，后续复用本地缓存。

## 项目结构

根工程 `tdesign-playground` 通过 pnpm workspace 管理两个包。客户端 `@tdesign/tdesign-playground` 提供应用配置、示例和组件库适配，公共包 `@tdesign/playground` 提供工作台、沙盒和构建插件。

```text
.
├── apps/
│   └── tdesign/                       # TDesign 应用
│       ├── public/                    # 站点图标和分享徽章
│       ├── src/                       # 应用配置与组件库适配
│       │   └── examples/              # 各框架默认示例
│       └── guide.md                   # 使用说明文档
├── packages/
│   └── playground/                    # 通用 Playground
│       ├── vite/                      # Vite 插件、说明页及预览构建
│       └── src/
│           ├── core/                  # 主界面、工作区状态与交互流程
│           ├── common/                # 主界面与沙盒共享的类型、通信协议和工具
│           └── iframe/                # 示例执行、交互捕获与回放、画面采样
├── scripts/                           # 工程规范与工具
└── tests/                             # 功能、构建与浏览器回归测试
```
