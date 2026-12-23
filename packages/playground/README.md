# 通用 Playground

提供源码编辑、编译、多版本预览、同步操作、录制回放与画面对比能力。当前示例运行时支持 React、Vue 2 和 Vue 3，工作台与说明页统一使用 TDesign UI。应用接入参考 [TDesign 应用](../../apps/tdesign/README.md)，开发和验证命令见 [项目概览](../../README.md)。

## 公共入口

`tdesign-playground` 是一个 workspace 包，应用源码通过根 `tsconfig.json` 中的三个别名访问对应入口：

| 源码入口 | 接口 | 实现入口 |
| --- | --- | --- |
| `@playground/main` | `createPlayground(container, project)` 挂载工作台，返回卸载函数 | [`src/index.ts`](src/index.ts) |
| `@playground/common` | 应用配置类型、通信协议与共享工具 | [`src/common/index.ts`](src/common/index.ts) |
| `@playground/iframe` | `mountIframe(environments, adapter)` 初始化示例沙盒，以及沙盒适配器类型 | [`src/iframe/index.ts`](src/iframe/index.ts) |

包内代码使用相对路径引用源码，应用从上述入口导入，测试可通过同一命名空间的子路径验证内部模块。`@apps/tdesign` 仅供测试访问应用导出入口。预览功能使用 `preview` 命名，隔离执行环境及其入口使用 `iframe` 命名。

包的 `exports` 对应提供 `tdesign-playground/main`、`tdesign-playground/common` 和 `tdesign-playground/iframe`。Vite 配置加载阶段不读取源码别名，通过真实包入口 `tdesign-playground/vite` 引入 `playground(root, project)` 构建集成，实现见 [`scripts/vite.ts`](scripts/vite.ts)。

## 新增应用

在 `apps/` 下新增应用，并提供以下内容：

| 文件                                | 接入内容                                                                                |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| `package.json`                      | 声明 `tdesign-playground` 的 workspace 依赖，并安装默认版本的组件库 |
| `src/config.ts`                     | 声明应用名称、独立的 `storagePrefix`、运行环境、组件库版本、资源入口和默认示例路径      |
| `src/adapter.ts`                    | 处理组件库导出和 Vue 插件，按需提供控件选择器与表单标签适配                             |
| `src/main.tsx`、`src/iframe.ts`     | 分别从 `@playground/main` 和 `@playground/iframe` 挂载工作台与沙盒，公共类型从 `@playground/common` 引入                            |
| `vite.config.ts`                    | 从 `tdesign-playground/vite` 引入并调用 `playground(root, project)`，`root` 指向当前应用目录                               |
| `index.html`、`public/`、`guide.md` | 提供主页面、`favicon.svg`、`badge.svg` 和应用说明                                       |

默认示例需与 `exampleFile` 对应，并通过 `?playground-example` 预编译，现有用法见 [TDesign 主界面入口](../../apps/tdesign/src/main.tsx)。主组件库需提供可在浏览器中执行的 UMD 或 CommonJS 脚本及 CSS 产物，纯 ESM 产物或额外的运行时依赖需要补充适配。

目前仅接入并验证了 TDesign。新增应用还需调整启动与构建命令、TypeScript 检查范围、测试及 CI；分享源码的框架推断中仍有 TDesign 包名规则，需要随新应用接入一并检查。发布路径与产物组织见 [新增应用部署](../../.github/DEPLOYMENT.md#新增应用部署)。

## 配置约定

配置结构见 [`PlaygroundConfig` 与 `Environment`](src/common/type.ts)，沙盒适配器结构见 [`IframeAdapter`](src/iframe/type.ts)。应用配置中的 `name` 和 `storagePrefix` 用于站点名称与存储隔离，`examples` 和 `logo` 由主界面入口传入。

每个运行环境分别声明以下内容：

| 配置                                 | 用途                                                       |
| ------------------------------------ | ---------------------------------------------------------- |
| `framework`、`version`               | 示例框架与组件库默认版本；默认版本需与应用安装的依赖一致   |
| `exampleFile`                        | 默认示例相对于应用 `src/` 的路径，与预编译示例的键保持一致 |
| `packageName`、`repository`、`entry` | 主组件库的包名、PR 仓库及脚本和样式入口                    |
| `minRelease`                         | 版本列表展示的最低稳定版本                                 |
| `icons`                              | 当前框架的图标包及其脚本入口                               |
| `extension(name, repo)`              | 校验扩展包名和 PR 仓库，返回扩展配置；返回空值时拒绝该扩展 |
| `optional`                           | 在编辑器中提示可选依赖，实际允许的扩展由 `extension` 判断  |
| `bundleImport(path)`                 | 允许扩展构建产物额外加载指定的静态依赖                     |

## 下载来源

| 来源                 | 用途                                          | 实现位置                                                                                                                                                                                               |
| -------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 同源 `vendor/`       | 内置默认示例的预构建资源。                    | [`scripts/preview/examples.ts`](scripts/preview/examples.ts)                                                                                                                                           |
| `registry.npmjs.org` | 主库版本列表、图标版本及扩展仓库元数据。      | [`catalog.ts`](src/main/modules/preview/services/catalog.ts)、[`icons.ts`](src/main/modules/preview/services/icons.ts)、[`extensions/index.ts`](src/main/modules/preview/services/extensions/index.ts) |
| `cdn.jsdelivr.net`   | 正式版主库、Vue 运行时和默认图标等 npm 资源。 | [`npm.ts`](src/main/modules/preview/services/npm.ts)                                                                                                                                                   |
| `esm.sh`             | PR 测试包、扩展包及允许加载的兼容模块。       | [`esm.ts`](src/main/modules/preview/services/esm.ts)、[`extensions/index.ts`](src/main/modules/preview/services/extensions/index.ts)                                                                   |

## 说明页生成

构建集成从当前应用根目录读取 `guide.md`，共用 Markdown 解析、目录生成、页面样式和主题同步逻辑。开发服务与生产构建都会生成静态说明页，浏览器直接加载生成的 HTML。

每个应用提供自己的说明正文，并遵循以下约定：

- 文档以一级标题开头。需要加入目录的二级标题以 `<!-- #章节锚点 -->` 结尾；保留 `start` 和 `replay` 锚点，供工作台的说明入口跳转。
- `{{frameworks}}` 替换为当前应用的框架与组件库版本，`{{maxSteps}}` 和 `{{maxSeconds}}` 替换为录制步数与时长上限。
- 构建生成 `guide/index.html` 及配套资源，并输出替换占位符后的 `guide.md`；应用图标取自 `public/favicon.svg`。
