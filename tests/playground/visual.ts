import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { changedRanges, compareVisuals, VisualController } from '@playground/core/modules/comparison';

import { mockGlobals } from './helpers/globals';

import type { TestContext } from 'node:test';
import type { VisualCommand, VisualNode, VisualSnapshot } from '@playground/common/protocol';
import type { VisualState } from '@playground/core/modules/comparison';

const node = (key: string, y: number, height = 20): VisualNode => ({
  appearance: 1,
  box: [0, y, 100, height],
  content: 1,
  interacting: false,
  key,
});
const frame = (...nodes: VisualNode[]): VisualSnapshot => ({
  limited: false,
  nodes,
  width: 400,
});

function resultFrom(state: VisualState) {
  assert.ok(state.result);
  return state.result;
}

function comparison(t: TestContext, enabled = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  mockGlobals(t, { document: { hidden: false } });
  const state: VisualState = {
    enabled,
    result: null,
    status: 'idle',
  };
  const marks = new Map<number, number[]>();
  const frames = [frame(node('a', 0), node('b', 20)), frame(node('a', 0), node('b', 20))];
  const busy = t.mock.fn(() => false);
  const send = t.mock.fn((id: number, message: VisualCommand) => {
    if (message.type === 'visual-highlight') {
      marks.set(id, message.marks.map(mark => mark.index));
    } else {
      controller.receive(id, {
        type: 'visual-snapshot',
        id: message.id,
        snapshot: frames[id - 1],
      });
    }
  });
  const controller = new VisualController(state, busy, next => Object.assign(state, next), send);
  t.after(() => controller.dispose());
  controller.setConnections([1, 2], [1, 2], 1);
  const sample = () => t.mock.timers.tick(160);
  const settle = () => {
    sample();
    sample();
  };

  return {
    controller,
    state,
    marks,
    frames,
    busy,
    send,
    sample,
    settle,
  };
}

describe('visual', () => {
  test('前项增高造成的整体位移只算一次，独立位移仍保留', () => {
    const base = frame(node('a/1', 0), node('a/2', 20), node('a/2/b', 20), node('a/3', 40));
    const changed = frame(node('a/1', 0, 40), node('a/2', 40), node('a/2/b', 40), node('a/3', 70));
    assert.deepEqual(compareVisuals(base, changed).map(item => item.primaryIndex), [0, 3]);
  });

  test('仅一侧有内容时标记新增或移除，截断时不误判', () => {
    const a = frame(node('x', 0));
    assert.equal(compareVisuals(a, frame())[0].kind, 'removed');
    assert.equal(compareVisuals(frame(), a)[0].kind, 'added');
    assert.deepEqual(compareVisuals({
      ...a,
      limited: true,
    }, frame()), []);
  });

  test('画面对比展示具体节点、文字、颜色和尺寸', () => {
    const a: VisualNode = {
      ...node('a', 0),
      detail: {
        markup: '',
        selector: 'span.tip',
        text: '不能为空',
        styles: [['color', 'red']],
      },
    };
    const b: VisualNode = {
      ...a,
      appearance: 2,
      detail: {
        ...a.detail!,
        styles: [['color', 'blue']],
      },
    };
    const change = compareVisuals(frame(a), frame(b))[0];
    assert.equal(change.selector, 'span.tip');
    assert.equal(change.beforeText, 'color: red');
    assert.equal(change.afterText, 'color: blue');
    assert.equal(compareVisuals(frame(a), frame())[0].beforeText, '不能为空');
    assert.equal(compareVisuals(frame(), frame(a))[0].afterText, '不能为空');
    assert.equal(compareVisuals(frame(a), frame(node('a', 10)))[0].afterText, 'y 10px');
  });

  test('合并跨容器的连续同幅位移，保留不同的位移', () => {
    const a = frame(node('x/a', 0), node('y/a', 20), node('z/a', 40));
    const b = frame(node('x/a', 12), node('y/a', 32), node('z/a', 60));
    const changes = compareVisuals(a, b);
    assert.deepEqual(changes.map(item => item.primaryIndex), [0, 2]);
    assert.equal(changes[0].relatedNodes![0].peerIndex, 1);
  });

  test('保留两侧各自的 DOM 片段，单侧缺失时不虚构节点', () => {
    const a: VisualNode = {
      ...node('x', 0),
      detail: {
        markup: '<div>提示</div>',
        styles: [['color', 'red']],
        text: '提示',
        selector: 'div',
      },
    };
    const b: VisualNode = {
      ...a,
      appearance: 2,
      detail: {
        ...a.detail!,
        markup: '<div style="color: blue">提示</div>',
        styles: [['color', 'blue']],
      },
    };
    const diff = compareVisuals(frame(a), frame(b))[0];
    assert.equal(diff.beforeDOM, a.detail!.markup);
    assert.equal(diff.afterDOM, b.detail!.markup);
    assert.equal(compareVisuals(frame(a), frame())[0].afterDOM, undefined);
  });

  test('仅高亮发生变化的类名、颜色、中文、数字和表情', () => {
    const changed = (a: string, b: string) => changedRanges(a, b).map(([start, end]) => a.slice(start, end).trim());
    assert.deepEqual(changed('<div class="t-input t-is-error">…</div>', '<div class="t-input">…</div>'), ['t-is-error']);
    assert.deepEqual(changed('border: 1px solid rgb(213, 73, 65)', 'border: 1px solid rgb(221, 221, 221)'), ['rgb(213, 73, 65)']);
    assert.deepEqual(changed('第一行提示消失，结果 2 → 2', '第一行提示保留，结果 2 → 1'), ['消失', '2']);
    assert.deepEqual(changed('结果✅', '结果❌'), ['✅']);
    assert.deepEqual(changed('相同', '相同'), []);
  });

  test('缺失位置跟随另一侧相邻行，支持新增和移除', () => {
    const a = frame(node('row1', 0), node('tip1', 20), node('row2', 40), node('tip2', 60));
    const b = frame(node('row1', 0), node('row2', 20));

    assert.deepEqual(compareVisuals(a, b).find(item => item.primaryIndex === 3)!.gap, {
      edge: 'below',
      anchorIndex: 1,
    });
    assert.deepEqual(compareVisuals(b, a).find(item => item.peerIndex === 3)!.gap, {
      edge: 'below',
      anchorIndex: 1,
    });
    assert.deepEqual(compareVisuals(frame(node('tip', 0), node('next', 20)), frame(node('next', 0)))[0].gap, {
      edge: 'above',
      anchorIndex: 0,
    });
    assert.equal(compareVisuals(frame(node('tip', 0)), frame())[0].gap, undefined);
  });

  test('提示增删引起的位移附在原差异下，额外的 12px 独立保留', () => {
    const a = frame(node('form/tip', 0), node('form/button', 20), node('form/next', 40));
    const b = frame(node('form/button', 0), node('form/next', 32));

    for (const [first, second] of [[a, b], [b, a]]) {
      const changes = compareVisuals(first, second);
      assert.equal(changes.length, 2);
      assert.equal(changes[0].layoutImpacts![0].selector, 'form/button');
      assert.equal(changes[1].kind, 'layout');
    }
  });

  test('不同列、脱离文档流的元素以及宽高变化保持独立', () => {
    const old = frame(node('a/tip', 0), node('a/body', 20));

    for (const field of [{ detached: true }, { box: [150, 0, 100, 20] }, { box: [0, 0, 100, 40] }] satisfies Partial<VisualNode>[]) {
      const next = frame({
        ...node('a/body', 0),
        ...field,
      });

      assert.equal(compareVisuals(old, next).length, 2);
    }
  });

  test('父容器跟随提示下移时保留内部按钮额外的偏移', () => {
    const a = frame(node('form/outer', 0, 100), node('form/outer/button', 10));
    const b = frame(node('form/tip', 0), node('form/outer', 20, 100), node('form/outer/button', 42));
    const changes = compareVisuals(a, b);
    assert.equal(changes[0].layoutImpacts![0].selector, 'form/outer');
    assert.equal(changes[1].primaryIndex, 1);
  });

  test('开关控制自动采样和差异标记，取消定位恢复全部标记', (t) => {
    const { controller, state, marks, frames, send, settle } = comparison(t);
    controller.edited();
    t.mock.timers.tick(500);
    assert.equal(send.mock.callCount(), 0);
    frames[1].nodes.forEach((item) => {
      item.appearance = 2;
    });
    controller.setEnabled(true);
    assert.equal(state.status, 'comparing');
    settle();
    assert.equal(state.status, 'idle');
    assert.deepEqual([...marks.values()], [[0, 1], [0, 1]]);
    controller.select(0);
    assert.deepEqual([...marks.values()], [[0], [0]]);
    controller.select(-1);
    assert.deepEqual([...marks.values()], [[0, 1], [0, 1]]);
    controller.setEnabled(false);
    assert.equal(state.result, null);
    assert.deepEqual([...marks.values()], [[], []]);
    controller.edited();
    const calls = send.mock.callCount();
    t.mock.timers.tick(500);
    assert.equal(send.mock.callCount(), calls);
  });

  test('后台采样保留当前结论和标记定位，相同结果保留选中的差异', (t) => {
    const { controller, state, frames, send, sample } = comparison(t, true);
    frames[1].nodes[0].appearance++;
    sample();
    sample();
    const original = state.result;
    const displayed = send.mock.calls.at(-1)!.arguments[1].id;
    controller.edited();
    t.mock.timers.tick(240);
    sample();
    assert.equal(state.status, 'idle');
    assert.equal(state.result, original);

    controller.select(0);
    assert.equal(send.mock.calls.at(-1)!.arguments[1].id, displayed);
    const selected = state.result;
    sample();
    assert.equal(state.result, selected);
    assert.notEqual(send.mock.calls.at(-1)!.arguments[1].id, displayed);
  });

  test('主动对比重新采样，面板断开或超时时拒绝本轮对比', async (t) => {
    const { controller, frames, settle, state } = comparison(t, true);
    settle();
    assert.equal(resultFrom(state).changes.length, 0);

    frames[1].nodes[0].appearance++;
    const comparisonDone = controller.compare();
    settle();
    await comparisonDone;
    assert.equal(resultFrom(state).changes.length, 1);

    const timedOut = controller.compare();
    t.mock.timers.tick(6000);
    await assert.rejects(timedOut, /超时/);

    const cancelled = controller.compare();
    controller.setConnections([1, 2], [1], 1);
    await assert.rejects(cancelled);
  });

  test('自动对比等待同步完成，持续变化超时后停止采样，收到稳定通知再恢复', (t) => {
    const { controller, busy, send, frames, state, sample, settle } = comparison(t, true);
    busy.mock.mockImplementation(() => true);
    t.mock.timers.tick(6000);
    assert.equal(send.mock.callCount(), 0);
    busy.mock.mockImplementation(() => false);
    for (let i = 0; i < 36; i++) {
      frames[0].nodes[0].appearance++;
      sample();
    }

    assert.equal(state.status, 'timeout');
    const calls = send.mock.callCount();
    t.mock.timers.tick(6000);
    assert.equal(send.mock.callCount(), calls);
    controller.receive(1, { type: 'visual-dirty' });
    controller.edited();
    t.mock.timers.tick(240);
    settle();
    assert.equal(state.result!.changes.length, 1);
    controller.setEnabled(false);
    assert.equal(state.result, null);
    assert.equal(state.status, 'idle');
  });

  test('第二轮快照返回时有操作尚未确认，丢弃该轮并重新等待稳定', (t) => {
    const { busy, frames, state, sample, settle } = comparison(t, true);
    sample();
    // 发出采样时空闲，第一份快照返回前开始同步
    busy.mock.mockImplementationOnce(() => false);
    busy.mock.mockImplementation(() => true);
    sample();
    assert.equal(state.result, null);
    busy.mock.mockImplementation(() => false);
    frames[1].nodes[0].content!++;
    settle();
    assert.deepEqual(resultFrom(state).changes.map(item => item.kind), ['content']);
  });

  test('面板重新就绪后按开关自动对比样式和内容差异', (t) => {
    const { controller, frames, state, marks, settle } = comparison(t, true);
    frames[1].nodes[0].appearance++;
    frames[1].nodes[1].content!++;
    controller.setConnections([1, 2], [1], 1);
    settle();
    assert.equal(state.result, null);
    controller.setConnections([1, 2], [1, 2], 1);
    settle();
    const automatic = resultFrom(state);
    controller.setConnections([1, 2], [2, 1], 1);
    settle();
    assert.equal(state.result, automatic);
    assert.deepEqual(automatic!.changes.map(item => item.kind), ['style', 'content']);
    assert.deepEqual([...marks.values()], [[0, 1], [0, 1]]);
    controller.setEnabled(false);
    controller.setConnections([1, 2], [1, 2], 1);
    settle();
    assert.equal(state.result, null);
    controller.setEnabled(true);
    settle();
    assert.deepEqual(state.result, automatic);
  });

  test('同幅位移保留所有标记，跨列和脱离文档流的位移独立定位', (t) => {
    const { controller, frames, state, marks, settle } = comparison(t);
    const shifted = (offset: number) => frame(
      node('list/a', offset),
      node('list/b', 20 + offset),
      {
        ...node('side', offset),
        box: [200, offset, 100, 20],
      },
      {
        ...node('popup', offset),
        box: [200, 40 + offset, 100, 20],
        detached: true,
      },
    );

    frames[0] = shifted(12);
    frames[1] = shifted(0);
    controller.setConnections([1, 2], [1, 2], 2);
    controller.setEnabled(true);
    settle();
    assert.deepEqual(state.result!.changes.map(item => item.primaryIndex), [0, 2, 3]);
    assert.deepEqual([...marks.values()], [[0, 1, 2, 3], [0, 1, 2, 3]]);
    controller.select(0);
    assert.deepEqual([...marks.values()], [[0, 1], [0, 1]]);
    controller.select(2);
    assert.deepEqual([...marks.values()], [[3], [3]]);
  });

  test('宽度差超过容差时跳过布局并保留样式，等宽后重新比较布局', (t) => {
    const { controller, frames, state, settle } = comparison(t);
    frames[1].width += 3;
    frames[1].nodes[0].box[1] += 120;
    frames[1].nodes[1].appearance++;
    controller.setEnabled(true);
    settle();
    assert.equal(state.result!.layoutSkipped, true);
    assert.deepEqual(state.result!.changes.map(item => item.kind), ['style']);
    frames[1].width -= 3;
    controller.edited();
    t.mock.timers.tick(240);
    settle();
    assert.equal(state.result!.layoutSkipped, false);
    assert.deepEqual(state.result!.changes.map(item => item.kind), ['style', 'layout']);
  });

  test('独立浮层、兄弟节点和跨区域节点重叠时不按父子关系折叠', () => {
    for (const other of [{
      key: 'demo/a/b',
      detached: true,
    }, { key: 'demo/b' }, { key: 'portal/b' }]) {
      const overlap = (y: number) => frame(node('demo/a', y), {
        ...node(other.key, y),
        ...other,
      });

      assert.deepEqual(compareVisuals(overlap(0), overlap(12)).map(item => item.peerIndex), [0, 1]);
    }
  });

  test('连续变更只在稳定后重新采样，截断结果保留范围标识', (t) => {
    const { controller, state, send, frames, settle } = comparison(t, true);
    settle();
    frames[0].limited = true;
    controller.edited();
    const calls = send.mock.callCount();

    for (let i = 0; i < 5; i++) {
      t.mock.timers.tick(200);
      controller.edited();
    }

    assert.equal(send.mock.callCount(), calls);
    t.mock.timers.tick(240);
    settle();
    assert.equal(state.result!.limited, true);
  });
});
