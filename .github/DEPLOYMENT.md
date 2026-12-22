# Playground 部署

`main` 推送后发布到 [GitHub Pages](https://tdesignoteam.github.io/tdesign-playground/)。同一个 PR 的多次提交共用 `https://tdesign-playground-pr-<编号>.surge.sh/`，预览地址会更新到最近一次成功发布的版本。

## 首次启用

1. 在仓库 **Settings → Pages → Build and deployment** 中将 Source 设为 **GitHub Actions**。使用默认项目路径，构建会自动添加仓库名作为前缀。
2. 在 **Settings → Environments** 创建 `surge-preview`，将 Deployment branches and tags 限定为 `main`。用专用 Surge 账号生成可管理各 PR 预览域名的令牌，保存为该环境的 `SURGE_TOKEN`。不要把令牌写入代码、产物或 PR 评论。参见 [Surge CI 文档](https://surge.sh/help/integrating-with-circleci)。
3. 合并前完成以上配置。新的 `vercel.json` 会停用 Vercel 的 Git 自动部署，保留手动部署配置。切换前不要删除旧站点，历史分享链接仍引用原域名。

## 运行与排查

- `Build Playground` 按锁文件安装依赖，执行代码与样式检查、类型检查和生产构建。非浏览器测试和 Chrome 回归测试共用该构建产物，全部通过后才上传。主站发布失败时可在 Actions 选择该工作流并从 `main` 手动运行。
- PR 构建只有只读权限，上传 `dist` 后由默认分支的 `Surge preview` 核对当前 PR 来源和提交，再上传静态文件并更新同一条评论。外部贡献者的首次构建可能需要维护者批准。
- 关闭或合并 PR 后保留最后一次成功发布的 Surge 预览和原评论。重新打开 PR 并成功构建后，同一地址会更新。
- `workflow_run` 必须先合入默认分支才会生效。首次合入后，已有 PR 需同步最新主分支并推送新提交，以生成带 PR 编号的运行标题。预览未更新时，依次检查构建产物、部署环境权限与令牌。PR 预览仅用于临时验证，长期分享请使用主站。
