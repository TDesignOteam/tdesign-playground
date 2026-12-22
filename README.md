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

工作区直接使用应用配置的首个环境，用户主动切换后记住框架偏好。普通链接的 `?framework=` 优先于本地偏好。分享链接使用快照指定的框架。切换会重置源码和面板，有修改时可以先复制分享链接。普通工作区按框架保留导入列表，分享示例使用独立列表。点击项目名称返回无参数首页会清空各框架的导入列表，即使只导入未选中也会先确认。分享链接仅保留已选依赖。

构建时从同一份内容生成使用说明和供 AI 使用的 Markdown，部署后访问 `/guide/` 和 `/guide.md`。应用通过 `versionGuide` 补充依赖说明。

构建时复制应用的 `public/`，生成的沙盒与说明页优先。分享弹窗与 Markdown 共用 `badge.svg`，图片不可用时改用普通 Markdown 链接。TDesign 的徽章源文件位于 `apps/tdesign/public/badge.svg`。

沙盒适配在构建时打包，跨窗口消息只传递数据。分享链接仅在应用已声明的环境中解析。

主应用使用 Vite 8、Rolldown 和 Oxc。内置示例通过 esbuild 转换为 CommonJS，独立沙盒通过 esbuild 打包并生成 CSP 摘要。

在仓库根目录执行 `pnpm install --frozen-lockfile`。开发和构建也从根目录运行，生产产物位于 `dist/`。

### 预览安全边界

依赖白名单限定下载来源。官方仓库的外部贡献者预览包、正式包和示例源码均按不可信代码处理。分享页首次执行需要主动运行或复现，还原源码会保留面板依赖。PR 信息来自分享者，提交标识用于复现版本，不代表通过审核。

预览仅授予 iframe 脚本执行权限，通过 CSP 限制网络和后续脚本加载。生命周期、同步和对比结果只经面板专属端口返回。示例与依赖可以读取面板内的普通输入并影响采集结果，请使用模拟数据。编译超时会终止 Worker，预览超时无法保证中断占满浏览器主线程的脚本。

## 维护入口

以下路径相对于 `packages/playground/src`。应用在 `common/project.ts` 定义的环境契约中声明可用资源，主页面与沙盒的消息格式及校验位于 `common/protocol`。

- **画面对比**　`iframe/modules/visual/capture.ts` 采集节点，`app/modules/comparison/controllers/visual.ts` 等待画面稳定并调用 `app/modules/comparison/utils/snapshots.ts`，按各面板的快照下标发回高亮标记。列表分组与实际标记可以是一对多关系。
- **录制与分享**　`app/modules/comparison/controllers/interaction.ts` 等待目标面板就绪、按序回放操作。敏感输入与回显过滤位于 `iframe/modules/privacy.ts`。`app/store/recording.ts` 固定参与复现的依赖版本，`app/modules/share` 编解码链接。链接中的 `recording.enabled` 表示录制时的同步模式，工作区当前模式由 `syncEnabled` 保存。
- **依赖加载**　`app/modules/preview/services` 根据环境策略解析资源。按面板加载主库、图标和已选扩展。

## 开发与验证

| 命令               | 用途                                   |
| ------------------ | -------------------------------------- |
| `pnpm dev`         | 启动本地开发服务                       |
| `pnpm typecheck`   | 检查应用、基座和代码规范配置的类型     |
| `pnpm lint:fix`    | 自动修复 JS、TS、TSX 和 CSS 的规范问题 |
| `pnpm lint:eslint` | 自动修复脚本规范问题                   |
| `pnpm lint:css`    | 自动修复 CSS 规范问题                  |
| `pnpm lint:check`  | 只检查 ESLint 和 Stylelint，不改写文件 |
| `pnpm build`       | 执行类型检查并构建生产产物。           |
| `pnpm --filter @playground/web typecheck` | 独立检查基座类型 |
| `pnpm --filter @playground/web test` | 运行基座测试，无需构建应用 |
| `pnpm test`        | 运行 Node.js 回归测试                 |
| `pnpm test:browser` | 构建后用本机 Chrome 运行浏览器回归测试 |

### 分享链接

保留部署目录，在地址后附加 `#share=2.<payload>`。将快照序列化为 UTF-8 JSON，使用 gzip 压缩后再编码为不带填充的 Base64URL。原始数据最多 256 KiB，压缩后最多 48 KiB。快照的最小示例如下。

```json
{
  "framework": "vue-next",
  "source": "<template><button>保存</button></template>",
  "panels": [{ "id": 1, "version": "1.21.1" }],
  "primaryId": 1,
  "syncEnabled": false,
  "visualDiff": false,
  "theme": "light"
}
```

- `framework` 必填，可选 `vue`、`vue-next`、`react`。分享时不读取查询参数或本机偏好，单独传入 `pr` 无法还原示例。
- 最多四个面板。主库支持稳定版、pkg.pr.new 地址和 `latest`。收到 `latest` 时查询版本目录，重新分享使用具体版本。已加载的 PR 包优先使用实际提交。
- Issue Fix 和 PR Review 应在快照内写入框架、两个固定提交的预览地址及可选的 `review` 和 `recording`。录制无效或目标版本未固定时只能手动运行。打开链接不会自动执行示例。每次进入带可用录制的分享页（包括刷新或切换分享链接）提示一次，关闭后本次不再提示。本地录制不会触发引导。

### 双版本复现

新工作区默认开启同步，主面板的操作会同步到其他面板。隐藏主面板时由首个可见面板接管。分享链接保留分享时的同步开关。开启同步会重置预览，关闭后可直接在两侧继续操作。

运行示例后点击「开始录制」，在标有「录制中」的面板操作，点击「结束录制」保存。

普通鼠标移动逐帧跟随，录制时按 50ms 分段保留最后一点，按悬停元素或背景视口的相对位置记录。轨迹与操作共用录制起点，独立播放，分享时只保存相邻点的时间差。同步和复现时蓝点提示移动轨迹，不会额外触发示例的鼠标事件或画面对比。轨迹不占用 300 步操作额度，分享链接过长时优先省略轨迹。

开启同步时只录制主面板上的操作，复现时广播到当前全部面板。关闭同步后可交替操作开始录制时已就绪的面板，步骤按时间顺序保存 `panelId`，未指定时使用 `recording.primaryId`。复现时只重置涉及的面板。删除了独立录制的目标面板后需重新录制。

录制期间可以编辑草稿和导入候选包。结束后修改源码或切换依赖，仍可用当前环境复现。当前源码运行成功且录制目标就绪后，分享可保留操作序列和录制时的同步模式。草稿未运行或目标未就绪时仅分享源码和配置，保留本地录制。未修改的分享链接可以直接转发，无需运行。点击「录制详情」可查看复现范围或删除录制。回放原生下拉框时，蓝框会短暂显示选项变化。

评审链接可在分享数据中附带 `review`，包含 `repo`、`number`、`title`、`base`、`baseSha`、`headSha`。提交使用完整 SHA，版本名称根据实际选中的包匹配。下拉列表优先展示 PR、目标分支和 npm 最新稳定版。评审信息来自分享时的快照，页面不请求 GitHub API。

### 结果与画面对比

开启自动标记时，面板就绪或画面变化后会等待快照稳定再对比。关闭时仅手动对比，画面变化后清除旧结果。可随时使用「对比当前画面」查看当前内容、状态、样式和相对布局变化。点击差异数量查看详情，使用箭头定位。手动对比会标记本次全部差异，不改变「自动标记差异」开关。

持续更新导致自动对比超时后，沙盒会等内容停止变化再通知工作区。开启「自动标记差异」后，普通操作、录制和复现均在操作完成、画面稳定后自动对比。只保留当前结果，短暂变化可能不会显示。关闭后仅在点击「对比当前画面」时执行。
