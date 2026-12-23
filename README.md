# <img src="./apps/tdesign/public/favicon.svg" alt="" width="32" height="32" /> TDesign Playground

[![Node.js](https://img.shields.io/badge/node-%3E%3D22.18-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/) [![pnpm](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/) [![Vite](https://img.shields.io/badge/vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)

TDesign Playground 支持编写 `tdesign-react`、`tdesign-vue-next` 和 `tdesign-vue` 示例。要比较不同版本，可在多个面板中运行同一个示例，并为每个面板选择 npm 稳定版或 PR 测试包。

运行后可同步面板操作、对比画面和录制回放，并通过 “分享” 生成链接或 Markdown 徽章。

## 文档导航

| 文档                                             | 内容                                       |
| ------------------------------------------------ | ------------------------------------------ |
| [TDesign 应用](apps/tdesign/README.md)           | 应用入口、默认示例、组件库配置与适配规则   |
| [通用 Playground](packages/playground/README.md) | 公共入口、新应用接入、资源加载与说明页生成 |
| [使用说明](apps/tdesign/guide.md)                | 编辑、预览、同步、录制回放与分享操作       |
| [部署说明](.github/DEPLOYMENT.md)                | GitHub Pages、PR 预览与多应用部署约定      |

## 本地开发

```sh
nvm use
pnpm install
pnpm dev
```

当前启动与构建命令默认指向 `apps/tdesign`。

## 本地验证

`pnpm lint:check` 检查脚本与样式。`pnpm test` 和 `pnpm test:browser` 会各自进行类型检查和生产构建，再分别执行非浏览器测试和浏览器回归。

浏览器测试默认使用本机安装的 Google Chrome。若浏览器位于自定义目录，可通过 `CHROME_PATH` 指定可执行文件。

```sh
CHROME_PATH="/path/to/chrome" pnpm test:browser
```

## 项目结构

`apps/` 提供应用配置、默认示例和组件库适配，`packages/playground` 提供可复用的工作台与沙盒能力。

```text
.
├── apps/
│   └── tdesign/                       # TDesign 应用
│       ├── public/                    # 站点图标和分享徽章
│       ├── src/                       # 应用配置、默认示例与组件库适配
│       └── guide.md                   # 使用说明源文档
├── packages/
│   └── playground/                    # 通用 Playground
│       ├── scripts/                   # Vite 集成、示例预编译与说明页生成
│       └── src/
│           ├── main/                  # 主界面、工作区状态与交互流程
│           ├── common/                # 主界面与沙盒共享的类型、通信协议和工具
│           └── iframe/                # 示例执行、交互捕获与回放、画面采样
├── scripts/                           # 工程规范与工具
└── tests/                             # 功能、构建与浏览器回归测试
```
