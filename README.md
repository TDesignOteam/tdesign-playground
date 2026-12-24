# <img src="https://static.tdesign.tencent.com/favicon.ico" alt="" width="32" height="32" /> TDesign Playground

[![Node.js](https://img.shields.io/badge/node-%3E%3D22.18-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/) [![pnpm](https://img.shields.io/badge/pnpm-10-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/) [![Vite](https://img.shields.io/badge/vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)

TDesign Playground 支持编写 `tdesign-react`、`tdesign-vue-next` 和 `tdesign-vue` 示例。要比较不同版本，可在多个面板中运行同一个示例，并为每个面板选择 npm 稳定版或 PR 测试包，以及 React、Vue 的运行时版本。

运行后，可同步面板操作、查看画面差异，也可录制操作以便复现。点击「分享」可生成链接或 Markdown 徽章，最多可同时分享四个面板。

详细用法可点击 “使用说明” 或访问 `/guide/`、`/guide.md`。文档维护于 [`apps/tdesign/guide.md`](apps/tdesign/guide.md)，二级标题末尾的 `<!-- #章节锚点 -->` 用于生成目录和章节链接。

## 本地开发

```sh
nvm use
pnpm install
pnpm dev
```

内置示例在开发服务和生产构建中预编译，默认面板可直接运行。编辑后运行自定义源码时，浏览器按需加载编译 Worker。

## 本地验证

`pnpm lint:check` 检查脚本与样式。`pnpm test` 和 `pnpm test:browser` 会各自进行类型检查和生产构建，再分别执行非浏览器测试和浏览器回归。

浏览器测试默认使用本机安装的 Google Chrome。若浏览器位于自定义目录，可通过 `CHROME_PATH` 指定可执行文件。

```sh
CHROME_PATH="/path/to/chrome" pnpm test:browser
```

## 依赖配置

### 可用依赖

配置入口为 [`apps/tdesign/src/config.ts`](apps/tdesign/src/config.ts)，每个框架分别声明以下内容。

| 配置                                 | 用途                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `packageName`、`repository`、`entry` | 主组件库的包名、PR 仓库及脚本和样式入口。                                                |
| `icons`                              | 当前框架的图标包及其脚本入口。                                                           |
| `minRuntime`                         | 运行时版本下拉的最低稳定版本。                                                           |
| `extension(name, repo)`              | 校验扩展包名和 PR 仓库，返回扩展的仓库、样式及主库导入路径等配置。返回空值时拒绝该扩展。 |
| `optional`                           | 在编辑器中提示可选依赖，实际允许的扩展由 `extension` 判断。                              |
| `bundleImport(path)`                 | 允许扩展构建产物额外加载指定的静态依赖。                                                 |

当前支持各框架的 TDesign 主库和图标包，以及 Vue 3、React 的 Chat 包和符合配置规则的 `@tdesign/*` 扩展。源码引用图标时自动加载对应图标包。其它扩展需在源码中导入，并在对应面板的版本列表中导入和选中。

### 下载来源

| 来源                 | 用途                                          | 实现位置                                                                                                                                                                                                                                            |
| -------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 同源 `vendor/`       | 内置默认示例的预构建资源。                    | [`scripts/preview/examples.ts`](packages/playground/scripts/preview/examples.ts)                                                                                                                                                                    |
| `registry.npmjs.org` | 主库版本列表、图标版本及扩展仓库元数据。      | [`catalog.ts`](packages/playground/src/app/modules/preview/services/catalog.ts)、[`icons.ts`](packages/playground/src/app/modules/preview/services/icons.ts)、[`extensions.ts`](packages/playground/src/app/modules/preview/services/extensions.ts) |
| `cdn.jsdelivr.net`   | 正式版主库、运行时和默认图标等 npm 资源。     | [`npm.ts`](packages/playground/src/app/modules/preview/services/npm.ts)、[`runtime.ts`](packages/playground/src/app/modules/preview/services/runtime.ts)                                                                                             |
| `esm.sh`             | PR 测试包、扩展包及允许加载的兼容模块。       | [`esm.ts`](packages/playground/src/app/modules/preview/services/esm.ts)、[`extensions.ts`](packages/playground/src/app/modules/preview/services/extensions.ts)                                                                                      |

点击项目名称返回无参数首页，会先确认未保存的修改和各框架的导入列表。分享链接仅保留已选依赖。每次进入带可用录制的分享页会提示一次，关闭后本次不再提示，本地录制不触发引导。

## 项目结构

- [`apps/tdesign`](apps/tdesign) 维护框架配置、默认示例和组件库适配。
- [`packages/playground`](packages/playground) 提供编辑器、编译、预览沙盒和多面板对比。
