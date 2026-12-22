import assert from 'node:assert/strict';
import test from 'node:test';

import { checkpoint, previous } from '../../packages/playground/src/app/modules/editor/history.ts';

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
