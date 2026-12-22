import assert from 'node:assert/strict';
import test from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createJiti } from 'jiti';

import { pinPanel, resolvedPanels } from '../../packages/playground/src/app/store/recording.ts';

const jiti = createJiti(import.meta.url, { alias: { '@app': import.meta.dirname + '/../../packages/playground/src/app', '@common': import.meta.dirname + '/../../packages/playground/src/common' } });
const { createShareContent, createShareUrl, parseShare, ShareSizeError } = await jiti.import('../../packages/playground/src/app/modules/share/index.ts');

// 固定输入独立于生产编码器，避免读写逻辑同步变化掩盖协议回归
const fixtures = {
  "react": "#share=2.H4sIAAAAAAAC_yWNOw7CMBAF7_LqKMIlrqHgDIhiSdZkhT9obYOiKHdnEeWM5ultCEqJP0Wf8FCmqWFALV0nNjFzKsYvyhwr_HWDzPBuwJu1SsmWuNEdxwP2m2UqiXS9_JO65umc6R7ZOFCsbDOpneJJQoBv2s20hdPvKcpjadi_wquew5AAAAA",
  "vue": "#share=2.H4sIAAAAAAAC_yWNywrCMBBF_-WuSyErIWtd-A3iYmwndjAPmSSVUvrvjrg8l3O4O4JS4k_RFzzWzhhQS9eJDWdOxfhNmWOFv-2QGd4NWFmrlGyKG91pdDjupqkk0u36V-qWp0umR2TjQLGyZVI7xbOEAN-029IWTr-nKM-l4fgCF4N3aY4AAAA",
  "vue-next": "#share=2.H4sIAAAAAAAC_yWNOw7CQAwF7-I6RFrKraHIGRCFSbzEYj_I3g1EUe6OUcoZzdPbIAgm-hR5gYel0SnTt0IHWpqMZG6iVIzfmCkq-NsGPIF3HSwkyiVb4vqz6x3sd8uEE8o6HImuebxmfEQyDhiVbMbaMF44BPBVmpk6U_o_RX7OFfYfGeR70pMAAAA"
};
const versions = { react: '1.19.0', vue: '1.17.1', 'vue-next': '1.21.1' };
const environments = Object.keys(versions).map(framework => ({ framework }));

test('分享快照自行选择框架，重新分享保留部署目录并清除查询参数', async () => {
  for (const [framework, hash] of Object.entries(fixtures)) {
    const { snapshot, environment } = await parseShare(hash, environments);
    assert.equal(environment.framework, framework);
    assert.equal(snapshot.panels[0].version, versions[framework]);
    const url = new URL(await createShareUrl(snapshot, environment, 'https://example.org/demo/?framework=vue&pr=3#old'));
    assert.equal(url.pathname, '/demo/');
    assert.equal(url.search, '');
    assert.match(url.hash, /^#share=2\./);
    assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(url.hash.slice('#share=2.'.length), 'base64url'))), snapshot);
  }
});

test('拒绝损坏、超限及无效框架的快照，录制失效时仍可手动运行', async () => {
  const { snapshot, environment } = await parseShare(fixtures.react, environments);
  const read = patch => parseShare('#share=2.' + gzipSync(JSON.stringify({ ...snapshot, ...patch })).toString('base64url'), environments);
  const uncompressed = '#share=1.' + Buffer.from(JSON.stringify(snapshot)).toString('base64url');
  assert.equal((await parseShare(uncompressed, environments)).snapshot, undefined);
  assert.match((await parseShare(uncompressed, environments)).error, /不支持/);
  for (const hash of ['#share=1.abc', '#share=2.abc', '#share=2.' + 'a'.repeat(65537)]) {
    assert.ok((await parseShare(hash, environments)).error);
  }
  for (const patch of [{ framework: null }, { framework: '' }, { framework: 'unknown' }, { source: 'a'.repeat(262145) }, { panels: [{ id: 1, version: 'next' }] }]) {
    assert.ok((await read(patch)).error);
  }
  const invalid = await read({ recording: { steps: [] } });
  assert.ok(invalid.warning);
  assert.deepEqual(invalid.snapshot, snapshot);
  const latest = await read({ panels: [{ id: 1, version: 'latest' }] });
  assert.equal(latest.snapshot.panels[0].version, 'latest');
  await assert.rejects(createShareUrl(latest.snapshot, environment, 'https://example.org/'), /解析/);
});

test('旧分享缺少框架时识别源码，参数优先且新分享补全框架', async () => {
  const { snapshot } = await parseShare(fixtures.react, environments);
  const legacy = { ...snapshot };
  delete legacy.framework;
  const encode = data => '#share=2.' + gzipSync(JSON.stringify(data)).toString('base64url');
  const cases = [
    ['react', "import React from 'react'; export default () => <div>old</div>"],
    ['react', "export default () => <div>old</div>"],
    ['vue-next', '<script setup>const n=1</script><template>{{n}}</template>'],
    ['vue-next', "<script>import {Button} from 'tdesign-vue-next';export default {}</script>"],
    ['vue', "<script>import {Button} from 'tdesign-vue';export default {}</script>"],
    ['react', "// import {Button} from 'tdesign-vue';\nexport default () => <div/>"],
  ];
  for (const [framework, source] of cases) {
    const result = await parseShare(encode({ ...legacy, source }), environments);
    assert.equal(result.environment?.framework, framework, result.error);
    assert.equal(result.snapshot.source, source);
    const url = await createShareUrl(result.snapshot, result.environment, 'https://example.org/');
    assert.equal((await parseShare(new URL(url).hash, environments)).snapshot.framework, framework);
  }
  const ambiguous = encode({ ...legacy, source: '<template>shared</template>' });
  assert.ok((await parseShare(ambiguous, environments)).error);
  assert.equal((await parseShare(ambiguous, environments, 'vue')).snapshot.framework, 'vue');
  assert.equal((await parseShare(encode(legacy), environments, 'unknown')).snapshot, undefined);
  assert.equal((await parseShare(encode(snapshot), environments, 'vue')).snapshot.framework, 'react');
});

test('分享徽章沿用部署目录，切换面板配置只改变目标链接', async () => {
  const env = { framework: 'react', packageName: 'demo', repository: 'example/demo' };
  const page = 'https://example.org/tools/demo/?framework=vue#share=old';
  const snapshot = { framework: env.framework, source: 'demo', theme: 'light', visualDiff: true, syncEnabled: false, primaryId: 1 };
  const panels = [{ id: 1, version: '1.0.0' }, { id: 2, version: '2.0.0' }];
  for (const selection of [panels.slice(0, 1), panels]) {
    const data = { ...snapshot, panels: selection };
    const content = await createShareContent(data, env, page, 'Example [UI]');
    assert.equal(content.badgeUrl, 'https://example.org/tools/demo/badge.svg');
    assert.equal(content.label, 'Open in Example [UI] Playground');
    assert.equal(content.markdown, '[![Open in Example \\[UI\\] Playground](' + content.badgeUrl + ')](' + content.url + ')');
    assert.deepEqual((await parseShare(new URL(content.url).hash, [env])).snapshot, data);
  }
});

test('分享区分体积超限和配置错误，链接还原录制步骤与目标', async () => {
  const env = { icons: { name: 'tdesign-icons-vue-next' }, framework: 'vue-next', repository: 'Tencent/tdesign-vue-next', packageName: 'tdesign-vue-next' };
  const target = { scope: 'demo', path: [{ tag: 'select', index: 0, count: 1 }] };
  const steps = ['input', 'change'].map(type => ({ action: { type, target, value: ['80'] }, delay: 50 }));
  const snapshot = {
    framework: env.framework,
    panels: [{ id: 3, version: 'https://pkg.pr.new/tdesign-vue-next@abcdef1', iconVersion: '0.4.12' }],
    source: 'test', theme: 'light', visualDiff: true, syncEnabled: false, primaryId: 3,
    recording: { enabled: false, primaryId: 3, steps },
  };
  const share = patch => createShareUrl({ ...snapshot, ...patch }, env, 'https://example.org/');
  const url = new URL(await share({}));
  assert.equal(url.search, '');
  assert.deepEqual((await parseShare(url.hash, [env])).snapshot, snapshot);
  await assert.rejects(share({ source: 'a'.repeat(256 * 1024) }), ShareSizeError);
  await assert.rejects(share({ panels: [{ ...snapshot.panels[0], iconVersion: 'latest' }] }), /面板配置无效/);
  await assert.rejects(share({ primaryId: 4 }), error => !(error instanceof ShareSizeError));
});

test('双提交链接保留关联信息与同步回放，未固定的 PR 版本只能手动运行', async () => {
  const env = { framework: 'vue', repository: 'Tencent/tdesign-vue', packageName: 'tdesign-vue' };
  const review = { repo: env.repository, number: 3983, title: 'Slider', base: 'develop', baseSha: 'a'.repeat(40), headSha: 'b'.repeat(40) };
  const panels = [review.baseSha, review.headSha].map((sha, index) => ({
    id: index + 1, version: 'https://pkg.pr.new/Tencent/tdesign-vue/tdesign-vue@' + sha,
  }));
  const anchor = { by: 'text', value: '运行本例', tag: 'button', count: 1, index: 0 };
  const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.5, target: { scope: 'demo', path: [], anchor } };
  const snapshot = {
    framework: 'vue', panels, review, source: '<template><button>运行本例</button></template>',
    primaryId: 1, syncEnabled: false, visualDiff: true, theme: 'light',
    recording: { enabled: true, primaryId: 1, steps: [{ delay: 0, action }] },
  };
  const read = () => parseShare('#share=2.' + gzipSync(JSON.stringify(snapshot)).toString('base64url'), [env]);
  assert.deepEqual((await read()).snapshot, snapshot);
  const url = new URL(await createShareUrl(snapshot, env, 'https://example.org/?pr=123'));
  assert.equal(url.search, '');
  assert.deepEqual((await parseShare(url.hash, [env])).snapshot, snapshot);
  panels[1].version = 'https://pkg.pr.new/tdesign-vue@3983';
  const result = await read();
  assert.ok(result.warning);
  assert.equal(result.snapshot.recording, undefined);
  assert.equal(result.snapshot.review.number, 3983);
  await assert.rejects(createShareUrl(snapshot, env, url.href), /固定/);
});

test('固定 PR 构建时保留编号，重新分享和附带录制仍可溯源', async () => {
  const env = { framework: 'react', repository: 'Tencent/tdesign-react', packageName: 'tdesign-react' };
  const { snapshot } = await parseShare(fixtures.react, [env]);
  const source = 'https://pkg.pr.new/tdesign-react@';
  const panel = { id: snapshot.primaryId, version: source + '123456' };
  const loaded = pinPanel(panel, 'abcdef1');
  assert.deepEqual(loaded, { id: panel.id, version: source + 'abcdef1', prNumber: 123456, extensions: undefined });

  const panels = resolvedPanels([panel], { [panel.id]: loaded }, [panel.id], env);
  const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.5, target: 'background' };
  const recording = { enabled: false, primaryId: panel.id, steps: [{ delay: 0, action }] };
  const url = 'https://example.org/';
  for (const data of [{ ...snapshot, panels }, { ...snapshot, panels: [loaded], recording }]) {
    const share = await createShareUrl(data, env, url);
    const reopened = (await parseShare(new URL(share).hash, [env])).snapshot;
    assert.equal(reopened.panels[0].prNumber, 123456);
    assert.equal(reopened.panels[0].version, source + 'abcdef1');
    assert.deepEqual(reopened.recording, data.recording);
    assert.equal(await createShareUrl(reopened, env, url), share);
  }

  const invalid = { ...snapshot, panels: [{ ...panel, prNumber: 123456 }] };
  await assert.rejects(createShareUrl(invalid, env, url), /面板配置无效/);
});

test('只校验录制目标依赖，动态扩展不能进入回放，固定版本与提交可读写', async () => {
  const env = { framework: 'vue-next', extension: name => name === '@tdesign-vue-next/chat' ? { repo: 'Tencent/tdesign-vue-next' } : undefined };
  const name = '@tdesign-vue-next/chat';
  const pkg = 'https://pkg.pr.new/Tencent/tdesign-vue-next/' + name;
  const { snapshot } = await parseShare(fixtures['vue-next'], [env]);
  const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.5, target: 'background' };
  const recording = { enabled: true, primaryId: 1, steps: [{ delay: 0, action }] };
  const read = data => parseShare('#share=2.' + gzipSync(JSON.stringify(data)).toString('base64url'), [env]);
  const write = data => createShareUrl(data, env, 'https://example.org/');
  const dynamic = [name, name + '@latest', pkg + '@7179'];
  for (const extension of [...dynamic, name + '@0.7.0', pkg + '@abcdef1']) {
    const panels = [...snapshot.panels, { id: 2, version: '1.21.1', extensions: [extension] }];
    const sync = { ...snapshot, panels, recording };
    if (dynamic.includes(extension)) {
      const result = await read(sync);
      assert.ok(result.warning);
      assert.equal(result.snapshot.recording, undefined);
      await assert.rejects(write(sync), /固定/);
    } else {
      assert.deepEqual((await read(sync)).snapshot, sync);
      await write(sync);
    }
    const independent = { ...sync, recording: { ...recording, enabled: false } };
    assert.deepEqual((await read(independent)).snapshot, independent);
    await write(independent);
    const multi = { ...independent, recording: { ...independent.recording, steps: [1, 2].map(panelId => ({ panelId, action, delay: 10 })) } };
    if (dynamic.includes(extension)) await assert.rejects(write(multi), /固定/);
    else assert.deepEqual((await read(multi)).snapshot, multi);
    multi.recording.steps[1].panelId = 77;
    assert.ok((await read(multi)).warning);
  }
});

test('轨迹随分享链接往返，超限时只省略轨迹，保留操作', async () => {
  const { snapshot, environment } = await parseShare(fixtures.react, environments);
  const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.25, target: 'background' };
  const recording = { enabled: true, primaryId: 1, steps: [{ delay: 60000, action }] };
  const trail = Array.from({ length: 1200 }, (_, i) => [50, i, 300]);
  for (const source of ['demo', 'x'.repeat(255 * 1024)]) {
    const url = await createShareUrl({ ...snapshot, source, recording: { ...recording, trail } }, environment, 'https://example.org/');
    const result = await parseShare(new URL(url).hash, environments);
    assert.deepEqual(result.snapshot.recording, source === 'demo' ? { ...recording, trail } : recording);
  }
});

test('版本列表返回时只解析仍选择 latest 的面板', async (t) => {
  const { createWorkspaceStore } = await jiti.import('../../packages/playground/src/app/store/workspace.ts');
  const { snapshot, environment } = await parseShare(fixtures.react, environments);
  snapshot.panels = [1, 2].map(id => ({ id, version: 'latest' }));
  const store = createWorkspaceStore({ environment, snapshot, themeMode: 'light' });
  const { controls, updateVersion, setCatalog } = store.getState();
  t.after(() => controls.dispose());
  updateVersion(1, { version: '1.18.0' });
  setCatalog({ catalog: { latest: '1.19.0', releases: ['1.19.0'] }, error: null });
  assert.deepEqual(store.getState().panels.map(panel => panel.version), ['1.18.0', '1.19.0']);
});

test('普通分享固定已运行依赖，保留未引用的候选和未就绪面板', async () => {
  const { resolvedPanels, unchangedTargets } = await jiti.import('../../packages/playground/src/app/store/recording.ts');
  const env = { extension: () => ({}) };
  const panel = {
    id: 1, version: 'https://pkg.pr.new/tdesign-react@12', iconVersion: '0.4.12',
    extensions: ['@tdesign-react/chat@latest', '@tdesign/other@latest'],
  };
  const pinned = { id: 1, version: 'https://pkg.pr.new/tdesign-react@abcdef1', extensions: ['@tdesign-react/chat@1.0.1'] };
  const panels = [panel, { ...panel, id: 2 }];
  const actual = resolvedPanels(panels, { 1: pinned, 2: { ...pinned, id: 2 } }, [1], env);
  assert.deepEqual(actual, [
    { ...pinned, iconVersion: '0.4.12', extensions: ['@tdesign-react/chat@1.0.1', '@tdesign/other@latest'] },
    panels[1],
  ]);
  assert.ok(unchangedTargets(panels, actual, [2]));
  assert.ok(!unchangedTargets(panels, actual, [1]));
  assert.ok(!unchangedTargets(panels, [{ ...panel, extensions: [] }], [1]));
});
