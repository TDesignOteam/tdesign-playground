import assert from 'node:assert/strict';
import test from 'node:test';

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
  assert.ok(isRecording(JSON.parse(JSON.stringify(steps))));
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
    assert.equal(isRecording(value), false);
  }
  const recorder = new Recorder();
  for (let i = 0; i < MAX_STEPS; i++) assert.ok(recorder.append(action, i));
  assert.equal(recorder.append(action, MAX_STEPS), false);
});
