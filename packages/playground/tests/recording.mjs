import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

import { checkpoint, previous } from '../src/app/modules/editor/history.ts';
import { isRecording, MAX_STEPS, Recorder } from '../src/common/recording.ts';

const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.25, target: 'background' };

test('源码去重并保留五次回退，回退后不会重复入栈', () => {
  let history = ['0'];
  for (let i = 1; i <= 7; i++) {
    history = checkpoint(history, String(i));
    assert.equal(checkpoint(history, String(i)), history);
  }
  for (let i = 7; i > 2; i--) {
    history = previous(history, String(i));
    assert.equal(history.at(-1), String(i - 1));
  }
  assert.deepEqual(history, ['2']);
  assert.deepEqual(previous(['a', 'b'], 'unfinished'), ['a', 'b']);
  assert.deepEqual(checkpoint(history, 'new'), ['2', 'new']);
});

test('录制保留操作顺序，缩短空闲，剔除结束录制时的失焦', () => {
  const recorder = new Recorder();
  recorder.append(action, 0);
  recorder.append(action, 50);
  recorder.append(action, 9000);
  recorder.append({ type: 'focus', target: null, visible: false }, 9100);
  const steps = recorder.finish();
  assert.deepEqual(steps.map(step => step.delay), [180, 50, 3000]);
  const ids = new Set([1, 3]);
  const recording = { primaryId: 3, enabled: false, steps };
  assert.ok(isRecording(JSON.parse(JSON.stringify(recording)), ids));
  assert.ok(isRecording({ ...recording, enabled: true }, ids));
  assert.equal(isRecording({ ...recording, primaryId: 2 }, ids), false);
  assert.equal(isRecording({ ...recording, enabled: 'false' }, ids), false);
  assert.equal(isRecording({ ...recording, enabled: true }, new Set([3])), false);
});

test('分享拒绝未知动作、无效定位、异常延时及超限录制', () => {
  const step = { delay: 80, action };
  for (const value of [
    null, [], [null], [{ ...step, action: { type: 'script' } }],
    [{ ...step, action: { ...action, target: {} } }],
    [{ ...step, action: { ...action, x: Infinity } }],
    ...[-1, 1.5, 3001].map(delay => [{ ...step, delay }]),
    Array(MAX_STEPS + 1).fill(step), Array(21).fill({ ...step, delay: 3000 }),
  ]) {
    assert.equal(isRecording({ primaryId: 1, enabled: false, steps: value }, new Set([1])), false);
  }
  const recorder = new Recorder();
  for (let i = 0; i < MAX_STEPS; i++) assert.ok(recorder.append(action, i));
  assert.equal(recorder.append(action, MAX_STEPS), false);
});

const jiti = createJiti(import.meta.url, { alias: { '@common': import.meta.dirname + '/../src/common' } });
const { InteractionController } = await jiti.import('../src/app/modules/comparison/controllers/interaction.ts');

for (const enabled of [false, true]) {
  test((enabled ? '同步' : '独立') + '录制与复现使用相同面板，分享后恢复原模式', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const targets = enabled ? [1, 3] : [3];
    const applied = [];
    const receive = {};
    let state = { enabled, primaryId: 3, failedIds: [], pausedIds: [], revisions: {} };
    const controller = new InteractionController([1, 3], state, () => {}, () => {}, next => { state = next; });
    t.after(() => controller.dispose());

    function connect(id) {
      controller.attach(id, {
        close() {},
        subscribe(callback) { receive[id] = callback; },
        send(message) {
          if (message.type === 'apply' || message.type === 'reproduce') applied.push(id);
        },
      });
      receive[id]({ type: 'ready', reproducible: true });
    }

    [1, 3].forEach(connect);
    controller.reproduce(() => 1);
    assert.deepEqual(applied.splice(0), targets);
    controller.startRecording();
    assert.deepEqual(Object.keys(state.revisions).map(Number), targets);
    targets.forEach(connect);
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
    assert.equal(state.primaryId, 3);
    assert.equal(state.enabled, enabled);
    assert.deepEqual(applied, targets);
  });
}
