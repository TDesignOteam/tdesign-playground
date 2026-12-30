# 通用 Playground

| 工作区包入口                 | 接口                                                                    | 实现入口                                     |
| ---------------------------- | ----------------------------------------------------------------------- | -------------------------------------------- |
| `@tdesign/playground/core`   | `createPlayground(container, project)` 挂载工作台，返回卸载函数         | [`src/index.ts`](src/index.ts)               |
| `@tdesign/playground/common` | 应用配置类型、通信协议与共享工具                                        | [`src/common/index.ts`](src/common/index.ts) |
| `@tdesign/playground/iframe` | `mountIframe(environments, adapter)` 初始化示例沙盒，以及沙盒适配器类型 | [`src/iframe/index.ts`](src/iframe/index.ts) |
| `@tdesign/playground/vite`   | `playground(root, project, command)` 生成 Vite 配置                     | [`vite/index.ts`](vite/index.ts)             |

旧分享链接未指定框架时，工作台按应用配置的 `packageName` 识别主包和子路径。仅在某个扩展作用域能唯一标识框架时配置 `importScope`。

## 下载来源

| 来源                 | 用途                                             | 实现位置                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 同源 `vendor/`       | 内置默认示例的预构建资源。                       | [`vite/preview/examples.ts`](vite/preview/examples.ts)                                                                                                                                           |
| `registry.npmjs.org` | 主库和运行时版本列表、图标版本及扩展仓库元数据。 | [`catalog.ts`](src/core/modules/preview/services/catalog.ts)、[`icons.ts`](src/core/modules/preview/services/icons.ts)、[`extensions/index.ts`](src/core/modules/preview/services/extensions/index.ts) |
| `cdn.jsdelivr.net`   | 正式版主库、运行时和默认图标等 npm 资源。        | [`npm.ts`](src/core/modules/preview/services/npm.ts)                                                                                                                                                   |
| `esm.sh`             | PR 测试包、扩展包及允许加载的兼容模块。          | [`esm.ts`](src/core/modules/preview/services/esm.ts)、[`extensions/index.ts`](src/core/modules/preview/services/extensions/index.ts)                                                                   |

## 生成说明页

构建集成从当前应用根目录读取 `guide.md`，共用 Markdown 解析、目录生成、页面样式和主题同步逻辑。开发服务与生产构建都会生成静态说明页，浏览器直接加载生成的 HTML。

每个应用提供自己的说明正文，并遵循以下约定：

- 文档以一级标题开头。需要加入目录的二级标题以 `<!-- #章节锚点 -->` 结尾；保留 `start` 和 `replay` 锚点，供工作台的说明入口跳转。
- `{{frameworks}}` 替换为当前应用的框架、默认运行时与组件库版本，`{{maxSeconds}}` 替换为录制时长上限。
- 构建生成 `guide/index.html` 及配套资源，并输出替换占位符后的 `guide.md`；应用图标取自 `public/favicon.svg`。

### 分享页自动化

在分享地址的查询参数中加 `automation=1`，等待 `window.playground` 可用。页面仍需显式运行，分享给用户时去掉该参数。

- `await playground.run()` 编译当前源码并返回按面板顺序加载的版本地址。传入 `true` 同时回放分享中的录制，第二个参数可启用画面对比并等待结果。
- `playground.startRecording(panelId)` 开始记录指定面板的交互。执行操作后用 `await playground.stopRecording()` 取得可用于分享的录制。
- 重新运行后用 `await playground.replay(recording)` 在当前面板回放，不重置已采集初始状态的组件。
