import { mkdir, writeFile } from 'node:fs/promises';

import { RUNTIMES } from '../src/common/framework.ts';

import type { PlaygroundConfig } from '../src/common/project';

export type GuideProject = Pick<PlaygroundConfig, 'name' | 'environments'> & { versionGuide?: string[] };

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export async function buildGuide(project: GuideProject, destination: URL) {
  const title = project.name + ' Playground 使用说明';
  const environments = project.environments.map(({ framework, packageName, version }) =>
    RUNTIMES[framework].label + ' · ' + packageName + '@' + version + ' · ?framework=' + framework);
  const sections = [
    ['start', '快速开始', '打开工作区，在左上角切换框架。编辑源码后点击「重新运行」。多个面板共用源码，组件库版本与扩展依赖各自独立。', '切换框架会重置源码和面板。需要保留当前示例时，先复制分享链接。切换后再回来，可在版本列表中重新选择本次会话导入的包。', ...environments],
    ['versions', '版本与依赖', '在面板的版本下拉列表中选择正式版。导入只会添加选项，请在需要的面板中选中。取消选中保留导入记录，「移除」从列表删除记录。', ...(project.versionGuide ?? ['可输入主库包名和版本号或 pkg.pr.new 链接。'])],
    ['layout', '面板操作', '点击「添加面板」对比其他版本。拖动分隔线调整宽度，双击恢复布局。面板右上角可放大，在「更多面板操作」中可隐藏或删除。隐藏会保留运行状态，点击预览区上方的「恢复面板」即可找回。源码右上角可最大化，按 Esc 或点击「还原布局」返回。'],
    ['sync', '同步操作', '多面板工作区默认开启同步，选择框固定显示「全部面板」。请在主面板操作，其他面板会跟随。隐藏主面板时，首个可见面板接管操作。关闭同步后可分别操作并切换主面板，重新开启会重置预览。若同步暂停，点击「重新同步」从头开始。'],
    ['history', '源码回退', '停止编辑 1 秒后自动保存快照。点击编辑器右上角的回退按钮逐版恢复，最多回退 5 次。恢复后手动运行。仅当前工作区内有效，刷新、切换框架后清空历史。'],
    ['replay', '操作录制与复现', '先运行示例，点击「开始录制」。开启同步时会重置全部面板并同步录制，关闭时只重置和录制所选主面板。录制中暂时锁定工作区配置。请在主面板操作，点击「结束录制」保存。有录制时才显示「一键复现」。重新录制可替换或删除已有记录。', '录制包含点击、悬停、拖动、滚动、导航按键和普通输入内容，请勿填写隐私信息。每段最多 300 个操作事件，保留首次操作和后续操作的实际间隔，最长录制 60 秒，到时自动结束并保存。操作太多或链接过大时请缩短录制。', '结束录制时会等待面板同步完成。修改源码、主题、目标面板版本或依赖后，旧操作暂停复现且不随链接分享，恢复原配置可重新使用。同步录制要求参与面板不变，独立录制只检查目标面板。分享时可取消包含操作。携带录制时，实际加载的 PR 包和默认图标会固定到录制时的提交或版本。收到链接后请先检查源码与依赖，确认可信后点击「运行并复现」。回放会从初始状态开始，蓝点表示操作位置。可随时停止。回放会恢复录制时的主面板和同步模式。回放原生下拉框时会短暂显示选项变化。'],
    ['diff', '画面差异', '点击「对比当前画面」检查 DOM、文字和计算样式。点击差异定位，再点一次取消，用左右箭头逐条检查。减号表示基准面板中被移除或修改的内容，加号表示对比面板中新增或修改的内容。', '虚线框表示全部差异，实线框表示当前查看的元素，横向虚线表示缺失元素的位置。关闭「自动标记差异」后，仅手动对比时标记全部差异。画面或面板尺寸变更后会清除上次结果。仅与主面板宽度不同的面板会跳过布局对比，点击「统一宽度后对比」可恢复等宽后重新比较。采集达到上限时只报告已采集区域的差异。自动对比超时后，内容停止变化时会重新检查。同步回放完成时优先对比各面板指定的观察点。'],
    ['share', '分享示例', '点击「分享」复制链接或 Markdown 徽章。链接包含框架、源码、面板版本、已选依赖、同步与主题设置。打开后可编辑源码和切换版本。请保留完整的 #share 片段，仅凭 PR 编号无法还原示例。关联 PR 时可点击顶部编号查看原始变更。'],
    ['safety', '安全说明', '分享示例不会自动执行。确认源码与依赖可信后再运行。预览在隔离沙盒中执行。点击敏感输入框可填入或清空模拟值。请勿输入真实密码、密钥或个人信息，也不要将它们写入分享源码。'],
    ['ai', '给 AI 的复现指南', '先说明框架、主库版本和需要手动导入并选中的依赖。提供单文件、可直接粘贴的示例。React 用 TSX 并默认导出组件，Vue 3 可用 script setup，Vue 2 使用普通 script。使用本地模拟数据，不依赖外部接口。', '需要复现时，在示例内提供可直接点击的按钮，例如 `<button type="button">运行本例</button>`。点击「开始录制」后操作主面板，完成后点击「结束录制」并分享。', '用 `<output data-diff="观察点名称">实际结果</output>` 展示可公开的结果。名称跨版本一致且唯一，最长 80 字符，结果最长 512 字符。给出操作步骤与预期结果，使用工作区的「分享」生成链接。'],
  ];
  const markdown = ['# ' + title, ...sections.map(([, heading, ...body]) => ['## ' + heading, ...body].join('\n\n'))].join('\n\n');
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
<title>${escapeHtml(title)}</title>
<style>
body{margin:auto;max-width:960px;padding:32px 5vw;font:16px/1.85 system-ui,sans-serif;color:#253045;overflow-wrap:anywhere}
a{color:#0052d9;text-decoration:none}a:hover{text-decoration:underline}
header,nav{display:flex;gap:8px 24px;flex-wrap:wrap}header{justify-content:space-between}
h1{font-size:clamp(24px,4vw,34px);margin:32px 0}h2{font-size:21px;margin:0 0 12px}
section{border-top:1px solid #e5e8ef;padding:24px 0}section:target h2{color:#0052d9}
p{margin:8px 0}code{background:#eff4ff;padding:2px 4px;border-radius:4px}
@media(min-width:760px){main{display:grid;grid-template-columns:184px minmax(0,1fr);gap:40px}nav{position:sticky;top:24px;align-self:start;flex-direction:column}}
@media(max-width:759px){nav{margin-bottom:24px}}
</style></head>
<body>
<header><a href="../">← 打开工作区</a><a href="../guide.md">Markdown 原文 ↗</a></header>
<h1>${escapeHtml(title)}</h1>
<main><nav>${sections.map(([id, heading]) => `<a href="#${id}">${heading}</a>`).join('')}</nav>
<article>${sections.map(([id, heading, ...body]) => `<section id="${id}"><h2>${heading}</h2>${body.map(text => '<p>' + escapeHtml(text).replace(/\x60([^\x60]+)\x60/g, '<code>$1</code>') + '</p>').join('')}</section>`).join('')}</article></main>
</body></html>`;

  await mkdir(new URL('guide/', destination), { recursive: true });
  await Promise.all([
    writeFile(new URL('guide/index.html', destination), html),
    writeFile(new URL('guide.md', destination), markdown + '\n'),
  ]);
}
