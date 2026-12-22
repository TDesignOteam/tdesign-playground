import { mkdir, writeFile } from 'node:fs/promises';

import { RUNTIMES } from '../src/common/framework.ts';
import { MAX_DURATION, MAX_STEPS } from '../src/common/recording.ts';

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
    ['start', '快速开始', '打开工作区，在左上角切换框架。编辑源码后点击「重新运行」。多个面板共用源码，组件库版本与扩展依赖各自独立。', '点击左上角的项目名称可返回首页并清除链接参数。返回首页和切换框架会重置源码和面板，已有改动时会先请你确认。需要保留当前示例时，先复制分享链接。普通工作区切换框架会保留各自的导入列表。返回首页会清空各框架的列表，分享链接仅保留已选依赖。', ...environments],
    ['versions', '版本与依赖', '在面板的版本下拉列表中选择正式版。导入只会添加选项，请在需要的面板中选中。取消选中保留导入记录，「移除」从列表删除记录。', ...(project.versionGuide ?? ['可输入主库包名和版本号或 pkg.pr.new 链接。'])],
    ['layout', '面板操作', '点击「添加面板」对比其他版本。拖动分隔线调整宽度，双击恢复布局。面板右上角可放大，在「更多面板操作」中可隐藏或删除。隐藏会保留运行状态，点击预览区上方的「恢复面板」即可找回。源码右上角可最大化，按 Esc 或点击「还原布局」返回。'],
    ['sync', '同步操作', '多面板工作区默认开启同步。请在主面板操作，其他面板会跟随。隐藏主面板时，首个可见面板接管操作。关闭同步后可分别操作各面板，重新开启会重置预览。若同步暂停，点击「重新同步」从头开始。'],
    ['history', '源码回退', '停止编辑 1 秒后自动保存快照。点击编辑器右上角的回退按钮逐版恢复，最多回退 5 次。恢复后手动运行。仅当前工作区内有效，刷新、切换框架后清空历史。'],
    ['replay', '操作录制与复现', '运行示例后点击「开始录制」。同步开启时重置全部面板，请操作主面板。关闭同步后只重置已就绪的面板，可在标有「录制中」的面板间交替操作。录制时可编辑草稿和导入候选依赖，结束后才能运行或切换版本。', `录制包含点击、悬停、拖动、滚动、导航按键和普通输入，请勿填写隐私信息。最多记录 ${MAX_STEPS} 个事件，保留操作间隔。点击「结束录制」保存，${MAX_DURATION / 1000} 秒后自动结束。重新录制成功后替换旧记录，点击「录制详情」可查看范围或删除记录。`, '复现使用当前源码和依赖，恢复录制时的同步模式。同步复现覆盖当前全部面板，独立复现只重置操作过的面板，若其中的面板已删除，请重新录制。原生下拉框会短暂显示选中值。同步和复现时，蓝点显示鼠标轨迹。普通移动只更新蓝点，不触发示例的 mousemove。按钮文字动态变化时建议设置稳定的 data-sync-id。', '每次打开或刷新带有可复现录制的分享页时，复现按钮旁都会提示一次。点击「知道了」、提示外部或「运行并复现」即可关闭。页面不会自动运行，本地录制结束后也不会弹出引导。分享时可取消包含操作。链接过长时会优先省略轨迹。草稿未运行或目标面板未就绪时仅分享源码和配置，保留本地录制。包含操作时，参与复现的预览包和默认图标会固定到实际加载的提交或版本。收到链接后可直接转发，确认源码与依赖可信后再点击「运行并复现」。'],
    ['diff', '画面差异', '点击「对比当前画面」检查 DOM、文字和计算样式。点击差异定位，再点一次取消，用左右箭头逐条检查。减号表示基准面板中被移除或修改的内容，加号表示对比面板中新增或修改的内容。', '虚线框表示全部差异，实线框表示当前查看的元素，横向虚线表示缺失元素的位置。关闭「自动标记差异」后，仅手动对比时标记全部差异。画面或面板尺寸变更后会清除上次结果。仅与主面板宽度不同的面板会跳过布局对比，点击「统一宽度后对比」可恢复等宽后重新比较。采集达到上限时只报告已采集区域的差异。自动对比超时后，内容停止变化时会重新检查。开启「自动标记差异」后，普通操作、录制和复现均在操作完成、画面稳定后自动对比。只显示当前差异，短暂变化可能不会显示。'],
    ['share', '分享示例', '点击「分享」复制链接或 Markdown 徽章。链接包含框架、源码、面板版本、已选依赖、同步与主题设置。打开后可编辑源码和切换版本。请保留完整的 #share 片段，仅凭 PR 编号无法还原示例。关联 PR 时可点击顶部编号查看原始变更。'],
    ['safety', '安全说明', '分享示例不会自动执行。确认源码与依赖可信后再运行。预览在隔离沙盒中执行。点击敏感输入框可填入或清空模拟值。请勿输入真实密码、密钥或个人信息，也不要将它们写入分享源码。'],
    ['ai', '给 AI 的复现指南', '先说明框架、主库版本和需要手动导入并选中的依赖。提供单文件、可直接粘贴的示例。React 用 TSX 并默认导出组件，Vue 3 可用 script setup，Vue 2 使用普通 script。使用本地模拟数据，不依赖外部接口。', '需要复现时，在示例内提供可直接点击的按钮，例如 `<button type="button">运行本例</button>`。点击「开始录制」后操作预览，完成后点击「结束录制」并分享。', '在预览中显示可公开的实际结果。给出操作步骤与预期结果，使用工作区的「分享」生成链接。'],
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
