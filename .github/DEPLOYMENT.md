# Playground 部署

`main` 上的提交通过全部检查后发布到 [GitHub Pages](https://tdesignoteam.github.io/tdesign-playground/)。同一个 PR 的多次提交共用 `https://tdesign-playground-pr-<编号>.surge.sh/`，预览地址会更新到最近一次成功发布的版本。

公共入口见 [通用 Playground](../packages/playground/README.md)，本地开发与验证命令见 [项目概览](../README.md)。

`dist/SKILL.md` 中的 `{{ baseUrl }}` 在发布时替换。Pages 使用项目站点地址，Surge 使用已核验的 PR 预览域名。自行部署时请填入包含部署子路径且以 `/` 结尾的完整地址。Vite 开发和预览服务按请求地址自动填入。

## 首次启用

1. 在仓库 **Settings → Pages → Build and deployment** 中将 Source 设为 **GitHub Actions**。使用默认项目路径，构建会自动添加仓库名作为前缀。
2. 在 **Settings → Environments** 创建 `surge-preview`，将 Deployment branches and tags 限定为 `main`。用专用 Surge 账号生成可管理各 PR 预览域名的令牌，保存为该环境的 `SURGE_TOKEN`。不要把令牌写入代码、产物或 PR 评论。参见 [Surge CI 文档](https://surge.sh/help/integrating-with-circleci)。
3. 合并前完成以上配置。切换部署后保留旧站点，历史分享链接仍引用原域名。

## 运行与排查

- `CI` 和 `Deploy Pages` 共用 `checks.yml` 中的 `lint` 和 `test` 两个并行任务。
- 推送到 `main` 会触发 `Deploy Pages`，全部检查通过后直接发布测试过的产物。需要重新发布时，在 Actions 中选择 `Deploy Pages` 并从 `main` 手动运行，同样会执行全部检查。手动运行 `CI` 只做检查。
- PR 的检查全部通过后，`CI` 按根路径构建并上传 Surge 预览产物。PR 构建只有只读权限，默认分支的 `Surge preview` 核对当前 PR 来源和提交后发布预览并更新同一条评论。外部贡献者的首次构建可能需要维护者批准。
- 关闭或合并 PR 后保留最后一次成功发布的 Surge 预览和原评论。重新打开 PR 并成功构建后，同一地址会更新。
- `workflow_run` 必须先合入默认分支才会生效。首次合入后，已有 PR 需同步最新主分支并推送新提交，以生成带 PR 编号的运行标题。预览未更新时，依次检查构建产物、部署环境权限与令牌。PR 预览仅用于临时验证，长期分享请使用主站。

## 新增应用部署

当前发布流程仅构建 `apps/tdesign`。新增 `apps/` 目录不会自动加入构建或部署，需要同时调整构建入口、测试及产物收集流程。

新增应用可在同一站点下按应用名分配子路径，TDesign 沿用当前根路径。例如 `apps/foo` 可采用以下地址；这些路径需在接入多应用构建与部署后生效。

| 内容           | 正式站路径                          |
| -------------- | ----------------------------------- |
| 工作台         | `/tdesign-playground/foo/`          |
| 说明页         | `/tdesign-playground/foo/guide/`    |
| 说明页原文     | `/tdesign-playground/foo/guide.md`  |
| Agent 调用指南 | `/tdesign-playground/foo/SKILL.md`  |

该应用正式构建的 `base` 应为 `/tdesign-playground/foo/`，PR 预览构建的 `base` 应为 `/foo/`。每个应用先构建到独立目录，再汇总为站点产物统一发布，避免 `emptyOutDir` 清空其他应用的文件。各应用资源均随自身子路径发布。
