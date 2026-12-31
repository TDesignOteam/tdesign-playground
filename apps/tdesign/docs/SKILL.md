---
name: tdesign-playground
description: 通过 Playwright 调用 TDesign Playground，运行 React、Vue 2 或 Vue 3 示例，配置面板依赖，录制与回放交互，并生成分享链接。
---

# TDesign Playground

使用 Playwright 的 `page.evaluate()` 在主页面调用 `window.playground`。访问地址须包含查询参数 `automation=1`。使用分享链接时，链接须有效且页面无分享警告。

## 运行源码

以下示例使用已创建的 Playwright `Page` 实例 `page`，在两个面板中运行同一份 Vue 3 源码。异步方法须串行调用。

```js
page.on("pageerror", (error) => console.error(error.message));
await page.goto("{{ baseUrl }}?automation=1");
await page.waitForFunction(() => Boolean(window.playground));

const config = {
  framework: "vue-next",
  source: `<template><Button @click="n++">Count {{ n }}</Button></template>
<script setup>
import { ref } from 'vue';
import { Button } from 'tdesign-vue-next';
const n = ref(0);
</script>`,
  panels: [{}, {}]
};

const result = await page.evaluate(async (config) => {
  const pg = window.playground;
  const ids = await pg.load(config);
  const versions = await pg.run();
  const diff = await pg.compare();
  const url = await pg.share();
  return { ids, versions, diff, url };
}, config);
console.log(result);
```

- 对比不同版本时，将 `config.panels` 设为目标版本组合，如 `[{ version: "1.20.0" }, { version: "1.21.1" }]`。按面板顺序核对 `result.versions` 中实际加载的主库版本。
- 验证单个面板时，`config.panels` 只保留目标面板。使用站点内置版本时可省略 `config.panels`。同时移除 `diff` 的声明和返回字段。

## 工作区配置

`load(config)` 在校验通过后替换工作区，并清除原有录制和对比结果。

校验失败时保留当前工作区。源码由 `run()` 编译并执行。

| 字段          | 类型       | 取值与默认行为                                                             |
| ------------- | ---------- | -------------------------------------------------------------------------- |
| `framework`   | `string`   | 必填。Vue 3 对应 `vue-next`，Vue 2 对应 `vue`，React 对应 `react`          |
| `source`      | `string`   | 必填。Vue 使用单文件组件源码，React 使用包含默认导出组件的 JSX 或 TSX 源码 |
| `panels`      | `object[]` | 1 至 3 个面板，默认 `[{}]`。所有面板共用源码，依赖独立配置                 |
| `primaryId`   | `number`   | 对比基准面板的 ID，须匹配现有面板，默认取首个面板的 ID                     |
| `syncEnabled` | `boolean`  | 是否同步面板间的交互，默认 `false`                                         |
| `visualDiff`  | `boolean`  | 是否自动标记画面差异，默认 `false`                                         |
| `theme`       | `string`   | `light` 或 `dark`，默认 `light`                                            |

### 面板配置

`panels` 中每个对象对应一个面板，以下字段均为可选项。

| 字段             | 类型       | 取值与默认行为                                                                            |
| ---------------- | ---------- | ----------------------------------------------------------------------------------------- |
| `id`             | `number`   | 工作区内唯一的正整数，最大值为 `2147483647`。默认取面板数组下标加 1                       |
| `version`        | `string`   | TDesign 主库的正式版本号、`latest` 或对应的 `pkg.pr.new` 测试包地址。默认使用站点内置版本 |
| `runtimeVersion` | `string`   | 与主库兼容的 React 或 Vue 运行时版本号。默认使用站点配置                                  |
| `extensions`     | `string[]` | 最多 12 个扩展包，每个包名只能出现一次。仅加载源码实际导入的扩展包                        |

#### 使用预览包

`pkg.pr.new` 预览包由仓库的发布工作流生成，发布成功后才有可用地址。有 PR 时，通常从 `pkg-pr-new` 机器人评论的安装命令中复制 URL。没有评论时，查看目标提交对应的 GitHub Actions 运行记录，从 `pkg-pr-new publish` 步骤的输出中获取包地址。

主库地址填入 `version`，扩展包地址填入 `extensions`。按 PR 编号引用的地址会随新构建发布而更新。需要复现同一构建时，使用已发布提交的 SHA 地址，例如 `https://pkg.pr.new/Tencent/tdesign-react@<提交 SHA>`。运行后核对 `run()` 返回的实际主库版本或测试包地址。

### 外部依赖

框架和主库可直接导入。图标包按需自动加载，指定图标版本或测试包时需配置 `extensions`。

| `framework` | 可直接导入                            | 图标包                   | Chat 包（需配置 `extensions`） |
| ----------- | ------------------------------------- | ------------------------ | ------------------------------ |
| `vue-next`  | `vue`、`tdesign-vue-next`             | `tdesign-icons-vue-next` | `@tdesign-vue-next/chat`       |
| `vue`       | `vue`、`tdesign-vue`                  | `tdesign-icons-vue`      | 无                             |
| `react`     | `react`、`react-dom`、`tdesign-react` | `tdesign-icons-react`    | `@tdesign-react/chat`          |

- Vue 2.6 可直接导入 `@vue/composition-api`。Vue 2.7 从 `vue` 导入 Composition API，主库版本须带 `-naruto` 后缀。
- 各框架均支持 `@tdesign` 作用域下的扩展包，如 `@tdesign/web-components` 和 `@tdesign/web-components-chat`。其余扩展限于表中与当前框架匹配的图标包和 Chat 包。
- `extensions` 接受包名（默认解析为 `latest`）、`包名@latest`、`包名@x.y.z` 或官方 `pkg.pr.new` 测试包的完整地址。源码中的 `import` 使用包名。

源码导入 Chat 或 `@tdesign` 作用域下的扩展包时，须在每个面板中声明相应依赖。以下配置用于对比 Vue 3 Chat 的固定版本与 `latest`，在调用 `load(config)` 前设置。

```js
config.panels = [
  { extensions: ["@tdesign-vue-next/chat@0.7.0"] },
  { extensions: ["@tdesign-vue-next/chat@latest"] }
];
```

## 录制回放

以下示例使用 “运行源码” 中的 `result.ids[0]` 录制首个面板的按钮点击事件。再次调用 `run()` 重置预览后，在所有面板回放该操作并对比结果。

在已有分享页录制时，从目标面板的 `data-preview-id` 属性读取 ID 并转换为数值。面板 ID 可能不连续。

```js
const id = result.ids[0];
const panel = page.locator(`[data-preview-id="${id}"]`);
await page.evaluate((id) => window.playground.startRecording(id), id);
await panel.frameLocator("iframe").getByRole("button").first().click();
const recording = await page.evaluate(() => window.playground.stopRecording());

const replayed = await page.evaluate(async (recording) => {
  const pg = window.playground;
  await pg.run();
  await pg.replay(recording);
  return { diff: await pg.compare(), url: await pg.share() };
}, recording);
console.log(replayed);
```

录制采集面板内的交互，视口调整和直接派发的 `resize` 事件需要单独复现。只需验证事件处理时，可在示例内添加触发事件的按钮，录制该按钮的点击。验证布局变化时，直接调整视口并检查预览面板的实际尺寸和渲染结果。

## 使用分享链接

分享前须确认源码和录制内容均不含敏感信息。文件上传步骤仅保存操作目标和文件扩展名，链接不包含文件内容。

执行外部源码前须确认其来源可信。向分享链接添加 `automation=1` 时保留完整的 `#share` 片段。页面从链接恢复工作区，调用 `load()` 会覆盖该配置。

以下示例使用录制阶段生成的 `replayed.url`。复现外部分享时，将其替换为完整的分享链接。回放链接中的原始录制需调用 `run(true)`，仅执行源码时调用 `run()`。

```js
const shared = new URL(replayed.url);
shared.searchParams.set("automation", "1");
await page.goto(shared.href);
await page.waitForFunction(() => Boolean(window.playground));
const versions = await page.evaluate(() => window.playground.run(true));
```

## 接口参考

以下方法均属于 `window.playground`。

| 调用                                       | 行为与返回值                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| `await load(config)`                       | 加载工作区配置，按面板顺序返回 ID 数组                                               |
| `await run(play = false, compare = false)` | 编译源码并重置预览，等待全部面板就绪，按面板顺序返回实际加载的主库版本号或测试包地址 |
| `startRecording(id)`                       | 目标面板须已就绪。调用后关闭交互同步，仅录制该面板的操作                             |
| `await stopRecording()`                    | 等待剩余操作提交后结束录制，返回录制对象                                             |
| `await replay(recording)`                  | 从当前预览状态回放传入的录制，成功后关闭交互同步                                     |
| `await compare()`                          | 开启差异标记并重新采样，返回本轮对比结果。至少需要两个就绪面板                       |
| `await share()`                            | 返回包含当前源码、面板配置和已有录制的分享链接，自动移除查询参数                     |

`play` 为 `true` 时回放分享链接中的原始录制，要求链接包含录制。`compare` 为 `true` 时等待画面对比完成，至少需要两个就绪面板。两者都为 `true` 时先回放再对比。需要获取结构化差异时，单独调用 `compare()`。

### 对比结果

`compare()` 返回以下字段。

| 字段            | 含义                                                          |
| --------------- | ------------------------------------------------------------- |
| `primaryId`     | 本轮对比的基准面板 ID                                         |
| `changes`       | 差异列表。每项包含对比面板 ID `peerPanelId` 和差异类型 `kind` |
| `layoutSkipped` | 为 `true` 时，至少一组面板跳过了布局对比                      |
| `limited`       | 为 `true` 时，至少一个面板的采样范围受限                      |

`kind` 的取值为 `added`、`removed`、`content`、`style` 或 `layout`。报告差异时，结合可用的 `selector`、`beforeText` 和 `afterText` 说明受影响的元素及变化。若 `layoutSkipped` 或 `limited` 为 `true`，须注明对比范围。空的 `changes` 仅表示在已完成的对比范围内未检测到差异。

## 排查运行失败

- **本地站点连接失败**　先检查目标端口和监听地址，再从运行 Playwright 的环境访问同一地址。端口已监听但沙箱内连接失败时，检查本地网络权限。确认服务未运行后再启动。
- **页面打开后接口未就绪**　确认访问的是工作区页面，地址包含 `automation=1`。使用分享链接时，检查 `#share` 片段是否完整、页面是否显示分享警告。若仍未就绪，检查页面报错和资源请求。
- **预览失败或超时**　在页面内读取 `error.code`，Playwright 端可从异常消息识别 `[PANEL_FAILED]` 或 `[PANEL_TIMEOUT]`。查看面板提示和失败请求，区分源码运行错误与依赖加载失败。主库测试包由 `esm.sh` 提供资源，还需检查浏览器到该站点的网络连通性。
- **操作后预览被移除**　异步异常可能发生在 `run()` 返回之后。操作前监听 `pageerror`，失败后记录异常和面板提示，再调用 `run()` 重置预览并独立验证下一场景。将触发异常的版本单独运行，另用双面板验证两侧都能完成的场景。
- **页面挂起或 Playwright 报 `Target crashed`**　缩小复现范围，为每个版本启动独立的浏览器进程，仅配置一个面板，并为尝试设置外部超时。两侧都能就绪时再做双面板对比。某个版本仍会挂起时，记录该版本、触发条件和其他可验证的结果。
