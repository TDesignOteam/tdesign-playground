# 通用 Playground

| 工作区包入口                 | 接口                                                                    | 实现入口                                     |
| ---------------------------- | ----------------------------------------------------------------------- | -------------------------------------------- |
| `@tdesign/playground/core`   | `createPlayground(container, project)` 挂载工作台，返回卸载函数         | [`src/index.ts`](src/index.ts)               |
| `@tdesign/playground/common` | 应用配置类型、通信协议与共享工具                                        | [`src/common/index.ts`](src/common/index.ts) |
| `@tdesign/playground/iframe` | `mountIframe(environments, adapter)` 初始化示例沙盒，以及沙盒适配器类型 | [`src/iframe/index.ts`](src/iframe/index.ts) |
| `@tdesign/playground/vite`   | `playground(root, project, command)` 生成 Vite 配置                     | [`vite/index.ts`](vite/index.ts)             |

旧分享链接未指定框架时，工作台按应用配置的 `packageName` 识别主包和子路径。仅在某个扩展作用域能唯一标识框架时配置 `importScope`。

## 📥 预览依赖来源

| 来源                 | 用途                                             | 实现位置                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 同源 `vendor/`       | 内置默认示例的预构建资源。                       | [`vite/preview/examples.ts`](vite/preview/examples.ts)                                                                                                                                                 |
| `registry.npmjs.org` | 主库和运行时版本列表、图标版本及扩展仓库元数据。 | [`catalog.ts`](src/core/modules/preview/services/catalog.ts)、[`icons.ts`](src/core/modules/preview/services/icons.ts)、[`extensions/index.ts`](src/core/modules/preview/services/extensions/index.ts) |
| `cdn.jsdelivr.net`   | 正式版主库、运行时和默认图标等 npm 资源。        | [`npm.ts`](src/core/modules/preview/services/npm.ts)                                                                                                                                                   |
| `esm.sh`             | PR 测试包、扩展包及允许加载的兼容模块。          | [`esm.ts`](src/core/modules/preview/services/esm.ts)、[`extensions/index.ts`](src/core/modules/preview/services/extensions/index.ts)                                                                   |

## 📝 文档构建

每个应用在 `docs/` 中维护两份文档。开发服务和生产构建使用相同的发布路径。

| 源文件          | 站点产物             | 用途                                       |
| --------------- | -------------------- | ------------------------------------------ |
| `docs/guide.md` | `guide/`、`guide.md` | 替换占位符后生成静态说明页和 Markdown 原文 |
| `docs/SKILL.md` | `SKILL.md`           | 将 `{{ baseUrl }}` 替换为站点根地址        |

`guide.md` 以一级标题开头，说明页图标取自 `public/favicon.svg`。

- 需要加入目录的二级标题以 `<!-- #章节锚点 -->` 结尾，保留 `start` 和 `replay` 锚点供工作台跳转。
- `{{ frameworks }}` 替换为当前应用的框架、默认运行时与组件库版本，`{{ maxSeconds }}` 替换为录制时长上限。占位符内的空格可省略。

## 🤖 自动化接口

使用 `?automation=1` 开启 `window.playground`。示例加载、依赖配置、录制回放、画面对比和分享见 [SKILL.md](../../apps/tdesign/docs/SKILL.md)。
