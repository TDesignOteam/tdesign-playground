import assert from 'node:assert/strict';
import test from 'node:test';

import { changedRanges } from '../src/app/modules/comparison/utils/inline.ts';
import { compareResults, compareVisuals } from '../src/app/modules/comparison/utils/snapshots.ts';

const node = (key, y, height = 20) => ({ appearance: 1, box: [0, y, 100, height], content: 1, interacting: false, key });
const frame = (...nodes) => ({ limited: false, nodes, width: 400 });
const result = (label, value) => ({ ...node(label, 0), observation: { label, value } });

test('前项增高造成的整体位移只算一次，独立位移仍保留', () => {
  const base = frame(node('a/1', 0), node('a/2', 20), node('a/2/b', 20), node('a/3', 40));
  const changed = frame(node('a/1', 0, 40), node('a/2', 40), node('a/2/b', 40), node('a/3', 70));
  assert.deepEqual(compareVisuals(base, changed).map(item => item.left), [0, 3]);
});

test('匹配观察点名称，忽略顺序，跳过重复与截断结果', () => {
  const a = result('第一行', '保留');
  const b = result('历史', '2');
  const c = result('历史', '1');
  assert.deepEqual(compareResults(frame(a, b), frame(c, a)), [{ label: '历史', left: 1, right: 0, before: '2', after: '1' }]);
  assert.equal(compareResults(frame(a, a), frame(a)), undefined);
  assert.equal(compareResults({ ...frame(b), limited: true }, frame(c)), undefined);
});

test('仅一侧有内容时标记新增或移除，截断时不误判', () => {
  const a = frame(node('x', 0));
  assert.equal(compareVisuals(a, frame())[0].label, '移除元素');
  assert.equal(compareVisuals(frame(), a)[0].label, '新增元素');
  assert.deepEqual(compareVisuals({ ...a, limited: true }, frame()), []);
});

test('画面对比展示具体节点、文字、颜色和尺寸', () => {
  const a = { ...node('a', 0), detail: { selector: 'span.tip', text: '不能为空', styles: [['color', 'red']] } };
  const b = { ...a, appearance: 2, detail: { ...a.detail, styles: [['color', 'blue']] } };
  const change = compareVisuals(frame(a), frame(b))[0];
  assert.equal(change.selector, 'span.tip');
  assert.equal(change.before, 'color: red');
  assert.equal(change.after, 'color: blue');
  assert.equal(compareVisuals(frame(a), frame())[0].before, '不能为空');
  assert.equal(compareVisuals(frame(), frame(a))[0].after, '不能为空');
  assert.equal(compareVisuals(frame(a), frame(node('a', 10)))[0].after, 'y 10px');
});

test('合并跨容器的连续同幅位移，保留不同的位移', () => {
  const a = frame(node('x/a', 0), node('y/a', 20), node('z/a', 40));
  const b = frame(node('x/a', 12), node('y/a', 32), node('z/a', 60));
  assert.deepEqual(compareVisuals(a, b).map(item => item.label), ['布局变化（2 处同幅位移）', '布局变化']);
});

test('保留两侧各自的 DOM 片段，单侧缺失时不虚构节点', () => {
  const a = { ...node('x', 0), detail: { markup: '<div>提示</div>', styles: [['color', 'red']], text: '提示', selector: 'div' } };
  const b = { ...a, appearance: 2, detail: { ...a.detail, markup: '<div style="color: blue">提示</div>', styles: [['color', 'blue']] } };
  const diff = compareVisuals(frame(a), frame(b))[0];
  assert.equal(diff.beforeDOM, a.detail.markup);
  assert.equal(diff.afterDOM, b.detail.markup);
  assert.equal(compareVisuals(frame(a), frame())[0].afterDOM, undefined);
});


test('仅高亮发生变化的类名、颜色、中文、数字和表情', () => {
  const changed = (a, b) => changedRanges(a, b).map(([start, end]) => a.slice(start, end).trim());
  assert.deepEqual(changed('<div class="t-input t-is-error">…</div>', '<div class="t-input">…</div>'), ['t-is-error']);
  assert.deepEqual(changed('border: 1px solid rgb(213, 73, 65)', 'border: 1px solid rgb(221, 221, 221)'), ['rgb(213, 73, 65)']);
  assert.deepEqual(changed('第一行提示消失，结果 2 → 2', '第一行提示保留，结果 2 → 1'), ['消失', '2']);
  assert.deepEqual(changed('结果✅', '结果❌'), ['✅']);
  assert.deepEqual(changed('相同', '相同'), []);
});

test('缺失位置跟随另一侧相邻行，支持新增和移除', () => {
  const a = frame(node('row1', 0), node('tip1', 20), node('row2', 40), node('tip2', 60));
  const b = frame(node('row1', 0), node('row2', 20));
  assert.deepEqual(compareVisuals(a, b).find(item => item.left === 3).gap, { edge: 'below', index: 1 });
  assert.deepEqual(compareVisuals(b, a).find(item => item.right === 3).gap, { edge: 'below', index: 1 });
  assert.deepEqual(compareVisuals(frame(node('tip', 0), node('next', 20)), frame(node('next', 0)))[0].gap, { edge: 'above', index: 0 });
  assert.equal(compareVisuals(frame(node('tip', 0)), frame())[0].gap, undefined);
});

test('提示增删引起的位移附在原差异下，额外的 12px 独立保留', () => {
  const a = frame(node('form/tip', 0), node('form/button', 20), node('form/next', 40));
  const b = frame(node('form/button', 0), node('form/next', 32));
  for (const [first, second] of [[a, b], [b, a]]) {
    const changes = compareVisuals(first, second);
    assert.equal(changes.length, 2);
    assert.equal(changes[0].impacts[0].selector, 'form/button');
    assert.equal(changes[1].label, '布局变化');
  }
});

test('不同列、脱离文档流的元素以及宽高变化保持独立', () => {
  const old = frame(node('a/tip', 0), node('a/body', 20));
  for (const field of [{ detached: true }, { box: [150, 0, 100, 20] }, { box: [0, 0, 100, 40] }]) {
    const next = frame({ ...node('a/body', 0), ...field });
    assert.equal(compareVisuals(old, next).length, 2);
  }
});

test('父容器跟随提示下移时保留内部按钮额外的偏移', () => {
  const a = frame(node('form/outer', 0, 100), node('form/outer/button', 10));
  const b = frame(node('form/tip', 0), node('form/outer', 20, 100), node('form/outer/button', 42));
  const changes = compareVisuals(a, b);
  assert.equal(changes[0].impacts[0].selector, 'form/outer');
  assert.equal(changes[1].left, 1);
});
