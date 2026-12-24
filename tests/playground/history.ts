import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkpoint, previous } from '@playground/main/modules/editor/history';

describe('history', () => {
  test('源码去重并保留全部回退，回退后不会重复入栈', () => {
    let history = ['0'];

    for (let i = 1; i <= 7; i++) {
      history = checkpoint(history, String(i));
      assert.equal(checkpoint(history, String(i)), history);
    }

    assert.deepEqual(history, ['0', '1', '2', '3', '4', '5', '6', '7']);
    for (let i = 7; i > 0; i--) {
      history = previous(history, String(i));
      assert.equal(history.at(-1), String(i - 1));
    }

    assert.deepEqual(history, ['0']);
    assert.deepEqual(previous(['a', 'b'], 'unfinished'), ['a', 'b']);
    assert.deepEqual(checkpoint(history, 'new'), ['0', 'new']);
  });
});
