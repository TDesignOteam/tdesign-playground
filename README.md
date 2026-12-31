# <img src="./apps/tdesign/public/favicon.svg" alt="" width="32" height="32" /> TDesign Playground

[![Node.js](https://img.shields.io/badge/node-%3E%3D22.18-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/) [![pnpm](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/) [![Vite](https://img.shields.io/badge/vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)

## 🖥️ 在线使用

支持编写 `tdesign-react`、`tdesign-vue-next` 和 `tdesign-vue` 示例。比较不同版本时，可在多个面板中运行同一个示例，并为每个面板选择 npm 稳定版或 PR 测试包，以及 React、Vue 的运行时版本。

运行后可同步面板操作、对比画面和录制回放，并通过 “分享” 生成链接或 Markdown 徽章。

## 🤖 Agent 使用

以验证 PR 为例。替换提示词中的 PR 链接后，将整段提示词发给能运行 Playwright 的 Agent。

```text
审查 https://github.com/Tencent/tdesign-react/pull/12345，并用 TDesign Playground 验证改动。

先用以下命令读取调用指南：
curl -fsSL https://tdesignoteam.github.io/tdesign-playground/SKILL.md

针对这次改动编写一个最小复现示例，在两个面板中分别用 npm 最新稳定版和该 PR 的测试包运行。如果需要交互才能复现，录制关键操作并在两个面板中回放。

最后返回 Playground 分享链接，列出实际加载的版本、观察到的差异和审查结论。
```

## 🛠️ 本地开发

```sh
nvm use
pnpm install
pnpm dev
```

## 🧪 本地验证

`pnpm lint:check` 检查脚本与样式。

`pnpm test` 和 `pnpm test:browser` 会各自进行类型检查和生产构建，再分别执行非浏览器测试和浏览器回归。
浏览器测试使用与 `playwright-core` 版本匹配的 Chromium。首次运行会自动下载无头浏览器，后续复用本地缓存。

## 🗂️ 项目结构

根工程 `tdesign-playground` 通过 pnpm workspace 管理两个包。客户端 `@tdesign/tdesign-playground` 提供应用配置、示例和组件库适配，公共包 `@tdesign/playground` 提供工作台、沙盒和构建插件。

```text
.
├── apps/
│   └── tdesign/                       # TDesign 应用
│       ├── docs/                      # 使用说明 guide.md 和 Agent 调用指南 SKILL.md
│       ├── public/                    # 站点图标和分享徽章
│       └── src/                       # 应用配置与组件库适配
│           └── examples/              # 各框架默认示例
├── packages/
│   └── playground/                    # 通用 Playground
│       ├── vite/                      # Vite 插件、文档及预览构建
│       └── src/
│           ├── core/                  # 主界面、工作区状态与交互流程
│           ├── common/                # 主界面与沙盒共享的类型、通信协议和工具
│           └── iframe/                # 示例执行、交互捕获与回放、画面采样
├── scripts/                           # 工程规范与工具
└── tests/                             # 功能、构建与浏览器回归测试
```
