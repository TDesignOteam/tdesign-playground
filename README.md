# TDesign Playground

用于编写和比较 `tdesign-react`、`tdesign-vue-next` 和 `tdesign-vue` 示例。

均支持组件库的 npm 稳定版和 PR 测试包。可同步多个预览面板的操作、查看视觉差异，并通过链接分享示例。

## 项目结构

- `apps/tdesign` 维护环境配置、默认示例和组件库适配。主页面、预览沙盒和构建入口共用 `src/config.ts`。
- `packages/playground` 是私有 workspace 包 `@playground/web`，提供编辑器、编译 Worker、依赖加载、沙盒和多面板对比。基座不导入应用源码。

| 入口 | 应用侧调用 | 用途 |
| --- | --- | --- |
| `@playground/web` | `src/main.tsx` | 调用 `createPlayground` 挂载主页面，返回卸载函数 |
| `@playground/web/preview` | `src/preview.ts` | 调用 `mountPreview` 注册当前应用的环境和沙盒适配 |
| `@playground/web/vite` | `vite.config.ts` | 生成 Vite 配置、内置示例和独立沙盒 |

工作区直接使用应用配置的首个环境，用户主动切换后记住框架偏好。URL 中的 `?framework=` 优先，早期未指定框架的分享仍按 React 解析。切换会重置源码和面板，有修改时可以先复制分享链接。普通工作区的导入列表按框架保留到页面刷新，分享示例使用独立列表。

构建时从同一份内容生成使用说明和供 AI 使用的 Markdown，部署后访问 `/guide/` 和 `/guide.md`。应用通过 `versionGuide` 补充依赖说明。

沙盒适配在构建时打包，跨窗口消息只传递数据。分享链接仅在应用已声明的环境中解析。

在仓库根目录执行 `pnpm install --frozen-lockfile`。开发和构建也从根目录运行，生产产物位于 `dist/`。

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
| `pnpm --filter @playground/web typecheck` | 独立检查基座类型 |
| `pnpm --filter @playground/web test` | 运行基座测试，无需构建应用 |
| `pnpm test`        | 构建后运行回归测试                     |

### 双版本复现

新工作区默认开启同步，选择框固定显示「所有面板」。关闭同步后可切换主面板。分享链接保留分享时的同步开关。开启同步会重置预览，关闭后可直接在两侧继续操作。

在示例根节点内放一个常驻的原生按钮 `<button type="button" data-repro="run">运行本例</button>`，绑定框架的点击处理函数。所有面板挂载并检测到按钮后，工具栏显示「一键复现」。点击时通过目标面板的 MessagePort 触发按钮。每个面板只执行自己的示例代码，无需额外的分享字段。

处理函数应重置本例数据和组件状态，等待每一步完成后展示实际结果，运行期间防止重复执行。保留手动操作入口，普通示例无需添加标记。

先选择主面板。开启同步时录制和复现覆盖全部面板，关闭时只操作主面板。分享的录制会保留录制时的主面板和同步模式。

评审链接可在分享数据中附带 `review`，包含 `repo`、`number`、`title`、`base`、`baseSha`、`headSha`。提交使用完整 SHA，版本名称根据实际选中的包匹配。下拉列表优先展示 PR、目标分支和 npm 最新稳定版。评审信息来自分享时的快照，页面不请求 GitHub API。

### 结果与画面对比

同步复现时，按钮应将 `data-repro-state` 从 `idle` 切换为 `running`，在异步操作和渲染完成后设为 `done`，失败时设为 `error`。每次运行都需要更新状态，超时或失败不会沿用之前的结果。没有状态信号的示例可以手动对比。

在示例中用 `<output data-diff="观察点名称">` 渲染实际结果。名称必须唯一且跨版本一致，最长 80 字符，结果文本最长 512 字符。仅展示可公开的内容。全部面板完成后，优先按名称对比结果；没有有效观察点时展示画面差异。差异数量仅描述当前对比的范围。

初始加载、切换版本和同步操作后会等待快照稳定。独立编辑和单面板复现不会自动比较。可随时使用「对比画面」查看当前内容、状态、样式和相对布局变化。点击差异数量查看详情，使用箭头定位。关闭高亮可隐藏边框并保留统计。
