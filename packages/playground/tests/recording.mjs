import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

import { pinPanel, sharePanels } from '../src/app/store/recording.ts';
import { isRecording, MAX_DURATION, MAX_STEPS, Recorder } from '../src/common/recording.ts';
import { mockGlobals } from './helpers/globals.mjs';

const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.25, target: 'background' };

test('录制保留首次等待和长间隔，剔除结束录制时的失焦', () => {
  const recorder = new Recorder(0);
  recorder.append(action, 2000);
  recorder.append(action, 2050);
  recorder.append(action, 9000);
  recorder.append({ type: 'focus', target: null, visible: false }, 9100);
  const steps = recorder.finish();
  assert.deepEqual(steps.map(step => step.delay), [2000, 50, 6950]);
  const ids = new Set([1, 3]);
  const recording = { primaryId: 3, enabled: false, steps };
  assert.ok(isRecording(JSON.parse(JSON.stringify(recording)), ids));
  assert.ok(isRecording({ ...recording, enabled: true }, ids));
  assert.equal(isRecording({ ...recording, primaryId: 2 }, ids), false);
  assert.equal(isRecording({ ...recording, enabled: 'false' }, ids), false);
  assert.equal(isRecording({ ...recording, enabled: true }, new Set([3])), true);
});

test('分享拒绝未知动作、无效定位、异常延时及超限录制', () => {
  const step = { delay: 80, action };
  for (const value of [
    null, [], [null], [{ ...step, action: { type: 'script' } }],
    [{ ...step, action: { ...action, target: {} } }],
    [{ ...step, action: { ...action, x: Infinity } }],
    ...[-1, 1.5, 60001].map(delay => [{ ...step, delay }]),
    Array(MAX_STEPS + 1).fill(step), Array(21).fill({ ...step, delay: 3000 }),
  ]) {
    assert.equal(isRecording({ primaryId: 1, enabled: false, steps: value }, new Set([1])), false);
  }
  const recorder = new Recorder(0);
  for (let i = 0; i < MAX_STEPS; i++) assert.ok(recorder.append(action, i));
  assert.equal(recorder.append(action, MAX_STEPS), false);
  const timed = new Recorder(100);
  assert.ok(timed.append(action, 60100));
  assert.equal(timed.append(action, 60101), false);
});

const jiti = createJiti(import.meta.url, { alias: { '@app': import.meta.dirname + '/../src/app', '@common': import.meta.dirname + '/../src/common' } });
const { InteractionController } = await jiti.import('../src/app/modules/comparison/controllers/interaction.ts');

function previewConnection(controller, receive, onApply) {
  return (id) => {
    controller.attach(id, {
      close() {},
      subscribe(callback) { receive[id] = callback; },
      send(message) {
        if (message.type === 'apply') onApply?.(id, message.action);
      },
    });
    receive[id]({ type: 'ready' });
  };
}

for (const enabled of [false, true]) {
  test((enabled ? '同步' : '独立') + '录制与复现使用相同面板，分享后恢复原模式', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const targets = enabled ? [1, 3] : [3];
    const applied = [];
    const receive = {};
    let state = { enabled, primaryId: 3, failedIds: [], pausedIds: [], revisions: {} };
    const controller = new InteractionController([1, 3], state, () => {}, () => {}, next => { state = next; });
    t.after(() => controller.dispose());

    const connect = previewConnection(controller, receive, id => applied.push(id));

    [1, 3].forEach(connect);
    controller.startRecording();
    assert.deepEqual(Object.keys(state.revisions).map(Number), [1, 3]);
    [1, 3].forEach(connect);
    controller.setEnabled(!enabled);
    controller.setPrimary(1);
    receive[3]({ type: 'action', action });
    assert.deepEqual(applied.splice(0), enabled ? [1] : []);
    if (enabled) receive[1]({ type: 'result', id: 1 });
    controller.stopRecording();
    assert.equal(state.recording.primaryId, 3);
    assert.equal(state.recording.enabled, enabled);

    controller.setPrimary(1);
    controller.setEnabled(!enabled);
    controller.startRecording(true);
    targets.forEach(connect);
    t.mock.timers.tick(180);
    assert.equal(state.primaryId, enabled ? 3 : 1);
    assert.equal(state.enabled, enabled);
    assert.deepEqual(applied, targets);
  });
}

test('录制到时自动保留已录操作并恢复工作区', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let state = { enabled: false, primaryId: 1, failedIds: [], pausedIds: [], revisions: {} };
  const receive = {};
  const controller = new InteractionController([1], state, () => {}, () => {}, next => { state = next; });
  t.after(() => controller.dispose());
  const connect = previewConnection(controller, receive);
  connect(1);
  controller.startRecording();
  connect(1);
  receive[1]({ type: 'action', action });
  t.mock.timers.tick(MAX_DURATION);
  assert.equal(state.phase, undefined);
  assert.equal(state.recording.steps.length, 1);
});

test('独立录制按操作顺序回放，只重置涉及的面板，删除目标后不改投其他面板', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(performance, 'now', () => 0);
  const applied = [];
  const receive = {};
  let state = { enabled: false, primaryId: 1, failedIds: [], pausedIds: [], revisions: {} };
  const controller = new InteractionController([1, 3, 5], state, () => {}, () => {}, next => { state = next; });
  t.after(() => controller.dispose());
  const connect = previewConnection(controller, receive, id => applied.push(id));
  [1, 3, 5].forEach(connect);
  controller.startRecording();
  [1, 3, 5].forEach(connect);
  const order = [5, 3, 5];
  for (const id of order) receive[id]({ type: 'action', action });
  controller.stopRecording();
  assert.deepEqual(state.recording.steps.map(step => step.panelId), order);
  controller.startRecording(true);
  assert.deepEqual(state.revisions, { 1: 1, 3: 2, 5: 2 });
  [3, 5].forEach(connect);
  order.forEach((panelId, index) => {
    t.mock.timers.tick(1);
    receive[panelId]({ type: 'result', id: index + 1 });
  });
  assert.deepEqual(applied, order);
  t.mock.timers.tick(480);
  controller.removePreview(3);
  controller.startRecording(true);
  assert.match(state.recordingError, /已删除/);
  assert.equal(state.phase, undefined);
});

test('分享操作随当前面板更新依赖，切换时不沿用旧包', async (t) => {
  const { createWorkspaceStore } = await jiti.import('../src/app/store/workspace.ts');
  const chat = 'https://pkg.pr.new/tdesign-vue-next@7179';
  const panel = { id: 1, version: chat };
  const recording = { enabled: false, primaryId: 1, steps: [{ action, delay: 0, panelId: 1 }] };
  const snapshot = { panels: [panel], primaryId: 1, recording };
  const store = createWorkspaceStore({ environment: { repository: 'Tencent/tdesign-vue-next', packageName: 'tdesign-vue-next' }, snapshot, themeMode: 'light', blocked: true });
  const { controls, setLoaded, updateVersion, updateCompilation } = store.getState();
  t.after(() => controls.dispose());
  const share = () => {
    const { panels, loaded, comparison } = store.getState();
    return sharePanels(panels, loaded, comparison.recording)[0];
  };
  setLoaded(pinPanel(panel, 'abc1234'));
  assert.equal(share().version, chat.replace('7179', 'abc1234'));
  updateVersion(1, { version: '1.21.1' });
  assert.equal(share().version, '1.21.1');
  updateCompilation({ artifact: { source: 'changed' } });
  assert.equal(store.getState().comparison.recording, recording);
});

for (const outcome of ['success', 'error', 'timeout']) {
  test('结束录制等待全部同步结果，保留连续拖动并处理 ' + outcome, (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const receive = {};
    const applied = [];
    let state = { enabled: true, primaryId: 1, failedIds: [], pausedIds: [], revisions: {} };
    const controller = new InteractionController([1, 2], state, () => {}, () => {}, next => { state = next; });
    t.after(() => controller.dispose());
    const connect = previewConnection(controller, receive, (_, action) => applied.push(action));
    [1, 2].forEach(connect);
    controller.startRecording();
    [1, 2].forEach(connect);
    const events = [action, { type: 'drag', x: 0.1, y: 0.2 }, { type: 'drag', x: 0.3, y: 0.4 }];
    events.forEach(action => receive[1]({ type: 'action', action }));
    controller.stopRecording();
    assert.equal(state.phase, 'finishing');
    receive[1]({ type: 'action', action });
    receive[2]({ type: 'result', id: 1 });
    receive[2]({ type: 'result', id: 2 });
    assert.deepEqual(applied, events);
    assert.equal(state.recording, undefined);
    if (outcome === 'success') {
      receive[2]({ type: 'result', id: 3 });
      assert.deepEqual(state.recording.steps.map(step => step.action), events);
    } else {
      if (outcome === 'timeout') t.mock.timers.tick(7000);
      else receive[2]({ type: 'result', id: 3, error: new Error('late') });
      assert.ok(state.recordingError);
      assert.equal(state.recording, undefined);
    }
    assert.equal(state.phase, undefined);
  });
}

test('回放从预览就绪开始计时，面板确认耗时不叠加到下一步', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const recording = { enabled: false, primaryId: 1, steps: [2000, 5000].map(delay => ({ action, delay })) };
  const applied = [];
  const playback = [];
  let receive;
  const state = { ...recording, recording, revisions: {}, failedIds: [], pausedIds: [] };
  const controller = new InteractionController([1], state, () => {}, () => {}, () => {});
  t.after(() => controller.dispose());
  controller.startRecording(true);
  controller.attach(1, {
    close() {},
    subscribe(callback) { receive = callback; },
    send(message) {
      if (message.type === 'apply') applied.push(message.id);
      if (message.type === 'sync') playback.push(message.playback);
    },
  });
  function advance(ms) {
    now += ms;
    t.mock.timers.tick(ms);
  }
  advance(16000);
  receive({ type: 'ready' });
  advance(1999);
  assert.deepEqual(applied, []);
  advance(1);
  assert.deepEqual(applied, [1]);
  advance(800);
  receive({ type: 'result', id: 1 });
  advance(4199);
  assert.deepEqual(applied, [1]);
  advance(1);
  assert.deepEqual(applied, [1, 2]);
  receive({ type: 'result', id: 2 });
  advance(480);
  assert.deepEqual(playback.slice(-2), ['playing', 'completed']);
});

test('分享编译失败立即退出准备状态，保留编译错误和原录制', async (t) => {
  const { createWorkspaceStore } = await jiti.import('../src/app/store/workspace.ts');
  const recording = { enabled: false, primaryId: 1, steps: [{ action, delay: 100 }] };
  const snapshot = { recording, source: 'invalid', primaryId: 1, panels: [{ id: 1, version: '1.0.0' }] };
  const store = createWorkspaceStore({ environment: {}, snapshot, themeMode: 'light', blocked: true });
  const { controls, updateCompilation } = store.getState();
  t.after(() => controls.dispose());
  controls.playRecording();
  assert.equal(store.getState().comparison.phase, 'loading');
  updateCompilation({ error: 'syntax error', compiling: false });
  const { comparison, compilation } = store.getState();
  assert.equal(comparison.phase, undefined);
  assert.equal(comparison.recording, recording);
  assert.equal(compilation.error, 'syntax error');
});

test('录制固定的默认图标走原始脚本入口且不再请求 latest', async (t) => {
  const { loadPreviewIcons } = await jiti.import('../src/app/modules/preview/services/icons.ts');
  const icons = { name: 'tdesign-icons-vue-next', file: 'dist/index.min.js' };
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(url);
    return new Response('demo', { headers: { 'content-type': 'text/javascript' } });
  });
  const result = await loadPreviewIcons({ icons }, [icons.name], '0.4.12');
  assert.deepEqual(result, { script: 'demo', version: '0.4.12' });
  assert.deepEqual(urls, ['https://cdn.jsdelivr.net/npm/tdesign-icons-vue-next@0.4.12/dist/index.min.js']);
});

test('回放选择提示去重，正常结束后自行消失，中止时立即移除', async (t) => {
  const { ReplayIndicators } = await import('../src/iframe/modules/interaction/pointer.ts');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const boxes = new Set();
  mockGlobals(t, {
    window: new EventTarget(),
    innerWidth: 400,
    document: {
      documentElement: { append: box => boxes.add(box) },
      createElement: () => ({ style: {}, offsetWidth: 100, append(child) { this.label = child.textContent; }, remove() { boxes.delete(this); } }),
    },
  });
  const hints = new ReplayIndicators();
  const select = { selectedOptions: [{ label: '80 ms' }], getBoundingClientRect: () => ({ left: 8, top: 40, width: 80, height: 30 }) };
  hints.showSelection(select, '280 ms');
  assert.equal(boxes.size, 0);
  hints.reset('playing');
  hints.showSelection(select, '280 ms');
  const [box] = boxes;
  assert.equal(box.label, '280 ms → 80 ms');
  hints.showSelection(select, '80 ms');
  hints.reset('completed');
  assert.deepEqual([...boxes], [box]);
  t.mock.timers.tick(1100);
  assert.equal(boxes.size, 0);
  hints.reset('playing');
  hints.showSelection(select, '600 ms');
  hints.reset('idle');
  assert.equal(boxes.size, 0);
});

test('跟随面板未响应时限制积压操作，重复就绪不能重置队列', (t) => {
  t.mock.method(console, 'error', () => {});
  let state = { enabled: true, primaryId: 1, failedIds: [], pausedIds: [], revisions: {} };
  const receive = {};
  const controller = new InteractionController([1, 2], state, () => {}, () => {}, next => { state = next; });
  t.after(() => controller.dispose());
  for (const id of [1, 2]) {
    controller.attach(id, { close() {}, send() {}, subscribe(callback) { receive[id] = callback; } });
    receive[id]({ type: 'ready' });
  }
  for (let i = 0; i <= MAX_STEPS; i++) receive[1]({ type: 'action', action });
  assert.deepEqual(state.pausedIds, []);
  receive[1]({ type: 'ready' });
  receive[1]({ type: 'action', action });
  assert.deepEqual(state.pausedIds, [1]);
  assert.equal(controller.busy, false);
});

test('同步录制删至单面板后仍可分享，再加面板时恢复同步回放', (t) => {
  const recording = { enabled: true, primaryId: 1, steps: [{ delay: 0, action }] };
  let state = { recording, enabled: true, primaryId: 1, failedIds: [], pausedIds: [], revisions: {} };
  const controller = new InteractionController([1, 2], state, () => {}, () => {}, next => { state = next; });
  t.after(() => controller.dispose());
  controller.removePreview(1);
  assert.equal(state.enabled, false);
  assert.deepEqual(state.recording, { ...recording, primaryId: 2 });
  assert.ok(isRecording(state.recording, new Set([2])));
  controller.addPreview(3);
  controller.startRecording(true);
  assert.equal(state.enabled, true);
  assert.deepEqual(state.revisions, { 2: 1, 3: 1 });
});
