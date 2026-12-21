import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

import { pinPanel, sharePanels } from '../src/app/store/recording.ts';
import { isSyncCommand, isSyncEvent } from '../src/common/protocol/interaction.ts';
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

test('轨迹独立限长，不占用操作步数或改变操作间隔，拒绝非法时间、坐标和面板', () => {
  const recorder = new Recorder(0);
  recorder.append(action, 100, 1);
  for (let i = 0; i <= 1500; i++) recorder.move(100, 200, i * 40, 1);
  assert.ok(recorder.append(action, MAX_DURATION, 1));
  const recording = { enabled: false, primaryId: 1, trail: recorder.trail, steps: recorder.finish() };
  assert.deepEqual(recording.steps.map(step => step.delay), [100, MAX_DURATION - 100]);
  assert.equal(recording.trail.length, 1201);
  assert.equal(isRecording({ ...recording, trail: [[50, 1, 1, 2]] }, new Set([1, 2])), false);
  const ids = new Set([1]);
  assert.ok(isRecording(recording, ids));
  for (const trail of [null, [null], [...recorder.trail, [60000, 1, 1, 1]], [[2, 0, 0, 1], [-1, 0, 0, 1]], [[60000, 0, 0, 1], [1, 0, 0, 1]],
    [[0, 0, 0]], [[1, 1, 1, 3]], [[60001, 0, 0, 1]]]) {
    assert.equal(isRecording({ ...recording, trail }, ids), false);
  }
  for (const x of [NaN, -1, 1.2, 4097, '0']) {
    const message = { type: 'pointer', x, y: 0 };
    assert.equal(isSyncEvent(message), false);
    assert.equal(isSyncCommand(message), false);
    assert.equal(isRecording({ ...recording, trail: [[0, x, 0, 1]] }, ids), false);
  }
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

function previewConnection(controller, receive, onApply, onPointer) {
  return (id) => {
    controller.attach(id, {
      close() {},
      subscribe(callback) { receive[id] = callback; },
      send(message) {
        if (message.type === 'pointer') onPointer?.(id);
        if (message.type === 'apply') onApply?.(id, message.action);
      },
    });
    receive[id]({ type: 'ready' });
  };
}

for (const enabled of [false, true]) {
  test((enabled ? '同步' : '独立') + '录制与复现使用相同面板，分享后恢复原模式', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let now = 0;
    t.mock.method(performance, 'now', () => now);
    const pointers = [];
    const targets = enabled ? [1, 3] : [3];
    const applied = [];
    const receive = {};
    let state = { enabled, primaryId: 3, failedIds: [], pausedIds: [], revisions: {} };
    const controller = new InteractionController([1, 3], state, () => {}, () => {}, next => { state = next; });
    t.after(() => controller.dispose());

    const connect = previewConnection(controller, receive, id => applied.push(id), id => pointers.push(id));

    [1, 3].forEach(connect);
    controller.startRecording();
    assert.deepEqual(Object.keys(state.revisions).map(Number), [1, 3]);
    [1, 3].forEach(connect);
    controller.setEnabled(!enabled);
    controller.setPrimary(1);
    now = 50;
    receive[1]({ type: 'pointer', x: 50, y: 70 });
    receive[3]({ type: 'pointer', x: 10, y: 20 });
    assert.equal(controller.busy, false);
    assert.deepEqual(pointers.splice(0), enabled ? [1] : []);
    now = 100;
    receive[3]({ type: 'action', action });
    assert.deepEqual(applied.splice(0), enabled ? [1] : []);
    if (enabled) receive[1]({ type: 'result', id: 1 });
    controller.stopRecording();
    assert.equal(state.recording.trail.length, 1);
    assert.equal(state.recording.primaryId, 3);
    assert.equal(state.recording.enabled, enabled);

    controller.setPrimary(1);
    controller.setEnabled(!enabled);
    controller.startRecording(true);
    targets.forEach(connect);
    now += 50;
    t.mock.timers.tick(50);
    assert.deepEqual(applied, []);
    now += 50;
    t.mock.timers.tick(50);
    assert.equal(state.primaryId, enabled ? 3 : 1);
    assert.equal(state.enabled, enabled);
    assert.deepEqual(applied, targets);
    assert.deepEqual(pointers, targets);
  });
}

test('慢面板确认期间仍播放轨迹，停止后清理未播点', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const receive = {};
  const points = [];
  const recording = { enabled: true, primaryId: 1, steps: [{ action, delay: 10 }],
    trail: Array.from({ length: 6 }, (_, i) => [50, i, i]) };
  const state = { enabled: true, primaryId: 1, failedIds: [], pausedIds: [], revisions: {}, recording };
  let actions = 0;
  const controller = new InteractionController([1, 2], state, () => actions++, () => {}, () => {});
  t.after(() => controller.dispose());
  const connect = previewConnection(controller, receive, undefined, id => points.push(id));
  controller.startRecording(true);
  [1, 2].forEach(connect);
  for (now = 50; now <= 250; now += 50) t.mock.timers.tick(50);
  assert.deepEqual(points, [1, 2, 1, 2, 1, 2, 1, 2, 1, 2]);
  assert.equal(actions, 1);
  controller.stopRecording();
  t.mock.timers.tick(500);
  assert.equal(points.length, 10);
});

test('最后一次操作已确认时，保留尾部轨迹并在播放后结束', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const receive = {};
  const points = [];
  const recording = { enabled: false, primaryId: 1, steps: [{ action, delay: 10 }], trail: [[800, 1, 2, 1]] };
  let state = { enabled: false, primaryId: 1, failedIds: [], pausedIds: [], revisions: {}, recording };
  const controller = new InteractionController([1], state, () => {}, () => {}, next => { state = next; });
  t.after(() => controller.dispose());
  controller.startRecording(true);
  previewConnection(controller, receive, undefined, id => points.push(id))(1);
  now = 10;
  t.mock.timers.tick(10);
  receive[1]({ type: 'result', id: 1 });
  now = 800;
  t.mock.timers.tick(790);
  assert.equal(state.phase, 'playing');
  assert.deepEqual(points, [1]);
  t.mock.timers.tick(480);
  assert.equal(state.phase, undefined);
});

test('实时移动按时间段保留终点，分面板操作不会互相覆盖', () => {
  const recorder = new Recorder(0);
  recorder.move(1, 2, 10, 1);
  recorder.move(3, 4, 25, 1);
  recorder.move(5, 6, 40, 2);
  recorder.move(7, 8, 65, 2);
  recorder.append(action, 100, 1);
  recorder.append(action, 150, 2);
  assert.deepEqual(recorder.trail, [[25, 3, 4, 1], [15, 5, 6, 2], [25, 7, 8, 2]]);
});

test('轨迹按相邻时间差保存，过滤未操作面板后保留原始间隔', () => {
  const recorder = new Recorder(100);
  recorder.move(1, 2, 150, 1);
  recorder.move(2, 3, 200, 2);
  recorder.move(3, 4, 250, 1);
  recorder.append(action, 300, 1);
  assert.deepEqual(recorder.trail, [[50, 1, 2, 1], [100, 3, 4, 1]]);
});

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
  assert.equal(controller.busy, false);
  advance(1999);
  assert.deepEqual(applied, []);
  advance(1);
  assert.deepEqual(applied, [1]);
  assert.equal(controller.busy, true);
  advance(800);
  receive({ type: 'result', id: 1 });
  assert.equal(controller.busy, false);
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
  const { ReplayIndicators } = await jiti.import('../src/iframe/modules/interaction/pointer.ts');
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
  hints.reset('playing', true);
  hints.showSelection(select, '280 ms');
  const [box] = boxes;
  assert.equal(box.label, '280 ms → 80 ms');
  hints.showSelection(select, '80 ms');
  hints.reset('completed', false);
  assert.deepEqual([...boxes], [box]);
  t.mock.timers.tick(1100);
  assert.equal(boxes.size, 0);
  hints.reset('playing', true);
  hints.showSelection(select, '600 ms');
  hints.reset('idle', false);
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
