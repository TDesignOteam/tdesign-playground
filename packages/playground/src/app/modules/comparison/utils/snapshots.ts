import type { VisualMark, VisualNode, VisualSnapshot } from '@common/protocol';

export interface Difference {
  after?: string;
  afterDOM?: string;
  before?: string;
  beforeDOM?: string;
  gap?: { edge: NonNullable<VisualMark['gap']>; index: number };
  impacts?: { offset: number; selector: string }[];
  label: string;
  left?: number;
  right?: number;
  selector?: string;
}

function observations(snapshot: VisualSnapshot) {
  const points = new Map<string, { index: number; value: string }>();

  for (const [index, node] of snapshot.nodes.entries()) {
    if (!node.observation) continue;
    const { label, value } = node.observation;
    if (points.has(label)) return;

    points.set(label, { index, value });
  }
  return points;
}

export function compareResults(left: VisualSnapshot, right: VisualSnapshot) {
  const a = observations(left);
  const b = observations(right);
  if (!a?.size || !b?.size || left.limited || right.limited) return;

  const changes: Difference[] = [];

  for (const label of new Set([...a.keys(), ...b.keys()])) {
    const before = a.get(label);
    const after = b.get(label);

    if (before?.value !== after?.value) {
      const selector = before ? left.nodes[before.index].detail?.selector : right.nodes[after!.index].detail?.selector;
      changes.push({ label, left: before?.index, right: after?.index, before: before?.value, after: after?.value, ...(selector && { selector }) });
    }
  }
  return changes;
}

function describeChange(item: Difference, left: VisualSnapshot, right: VisualSnapshot): Difference {
  const a = item.left === undefined ? undefined : left.nodes[item.left];
  const b = item.right === undefined ? undefined : right.nodes[item.right];
  const selector = a?.detail?.selector ?? b?.detail?.selector;
  const detail = { ...item, selector, beforeDOM: a?.detail?.markup, afterDOM: b?.detail?.markup };

  if (a && b && item.label === '布局变化') {
    const fields = ['x', 'y', '宽', '高'];
    const dimensions = (node: VisualNode) => node.box.flatMap((value, i) => (
      Math.abs(a.box[i] - b.box[i]) > 2 ? [`${fields[i]} ${Number(value.toFixed(1))}px`] : []
    )).join(' · ');
    return { ...detail, before: dimensions(a), after: dimensions(b) };
  }

  if (a?.detail && b?.detail && item.label === '样式变化') {
    const from = new Map(a.detail.styles);
    const to = new Map(b.detail.styles);
    const keys = [...from.keys()].filter(key => to.has(key) && from.get(key) !== to.get(key));
    const borders = ['borderTop', 'borderRight', 'borderBottom', 'borderLeft'];
    const uniform = borders.every(key => keys.includes(key) && from.get(key) === from.get('borderTop') && to.get(key) === to.get('borderTop'));
    const describe = (styles: Map<string, string>) => keys.flatMap((key) => {
      if (uniform && borders.includes(key)) return key === 'borderTop' ? [`border: ${styles.get(key)}`] : [];
      return [`${key}: ${styles.get(key)}`];
    }).join(' · ');
    if (keys.length) return { ...detail, before: describe(from), after: describe(to) };
    return { ...detail, label: '样式变化（伪元素或未展开的属性）', before: a.detail.selector, after: b.detail.selector };
  }

  const summary = (node?: VisualNode) => node && (node.observation?.value ?? (node.detail?.text || node.detail?.selector || '可见'));
  const before = summary(a);
  const after = summary(b);
  if (a && b && before === after) return { ...detail, label: '内容或状态变化（值未展开）', before, after };
  return { ...detail, before, after };
}

function contains(parent: VisualNode, child: VisualNode) {
  const [x, y, w, h] = parent.box;
  const [cx, cy, cw, ch] = child.box;
  return x <= cx && y <= cy && x + w >= cx + cw && y + h >= cy + ch;
}

// 以另一侧的实际节点为锚点，避免直接复制坐标导致行高变化后错位
function findGap(source: VisualSnapshot, index: number, target: Map<string, number>) {
  const missing = source.nodes[index];
  const [x, y, width, height] = missing.box;
  let gap: Difference['gap'];
  let best = Infinity;

  for (const node of source.nodes) {
    const peer = target.get(node.key);
    if (peer === undefined || node.key.startsWith(missing.key + '/')) continue;
    const [left, top, w, h] = node.box;
    if (left + w <= x || left >= x + width) continue;

    const above = top + h <= y + 1;
    const below = top >= y + height - 1;

    if (!above && !below) {
      if (!gap && missing.key.startsWith(node.key + '/')) gap = { index: peer, edge: 'inside' };
      continue;
    }

    const distance = above ? y - top - h : top - y - height;
    if (distance > 80) continue;
    const score = distance + Math.abs(left - x) + Math.abs(w - width) / 2;
    if (score >= best) continue;
    best = score;
    gap = { index: peer, edge: above ? 'below' : 'above' };
  }
  return gap;
}

// 仅折叠同一纵向区域、可用前序内容增减解释的位移。匹配节点以底边差计入累计位移。
function flowCause(item: Difference, details: Difference[], left: VisualSnapshot, right: VisualSnapshot) {
  const node = left.nodes[item.left!];
  const peer = right.nodes[item.right!];
  if (node.detached || peer.detached) return;

  const [x, y, width] = node.box;
  const offset = peer.box[1] - y;
  let expected = 0;
  let bottom = -Infinity;
  let cause: Difference | undefined;
  const candidates: { change: Difference; delta: number; height: number; shift?: number; top: number }[] = [];

  for (const change of details) {
    const a = change.left === undefined ? undefined : left.nodes[change.left];
    const b = change.right === undefined ? undefined : right.nodes[change.right];
    const anchor = a ?? b!;
    if (a?.detached || b?.detached || anchor.key.split(/[:/]/)[0] !== node.key.split(/[:/]/)[0]) continue;
    const [start, top, w, height] = anchor.box;
    if (Math.min(start + w, x + width) - Math.max(start, x) < Math.min(w, width) * 0.5) continue;
    if (a && (change.left! >= item.left! || a.box[1] + a.box[3] > y + 2)) continue;
    if (b && (change.right! >= item.right! || b.box[1] + b.box[3] > peer.box[1] + 2)) continue;
    const delta = (b?.box[3] ?? 0) - (a?.box[3] ?? 0);
    if (Math.abs(delta) <= 2) continue;
    const shift = a && b ? b.box[1] - a.box[1] + delta : undefined;
    candidates.push({ change, top, height, delta, shift });
  }

  for (const entry of candidates.sort((a, b) => a.top - b.top)) {
    if (entry.shift === undefined && entry.top < bottom - 2) continue;
    expected = entry.shift ?? expected + entry.delta;
    bottom = entry.top + entry.height;
    cause = entry.change;
  }

  if (cause && Math.abs(expected - offset) <= 2) return cause;
}

export function compareVisuals(left: VisualSnapshot, right: VisualSnapshot) {
  const byKey = new Map(right.nodes.map((node, index) => [node.key, { node, index }]));
  const changes: Difference[] = [];
  const limited = left.limited || right.limited;
  const comparable = Math.abs(left.width - right.width) <= 2;
  const leftKeys = new Map(left.nodes.map((node, index) => [node.key, index]));
  const rightKeys = new Map(right.nodes.map((node, index) => [node.key, index]));
  const geometry: Difference[] = [];

  left.nodes.forEach((node, index) => {
    const match = byKey.get(node.key);

    if (!match) {
      if (!limited) changes.push({ left: index, label: '移除元素' });
      return;
    }

    byKey.delete(node.key);
    const peer = match.node;
    const pair = { left: index, right: match.index };
    const [dx, dy, dw, dh] = node.box.map((value, axis) => peer.box[axis] - value);

    if (node.content !== peer.content) {
      changes.push({ ...pair, label: '内容或状态变化' });
    } else if (!node.interacting && !peer.interacting) {
      if (node.appearance !== peer.appearance) {
        changes.push({ ...pair, label: '样式变化' });
      } else if (comparable && ([dx, dy, dw, dh].some(n => Math.abs(n) > 2))) {
        geometry.push({ ...pair, label: '布局变化' });
      }
    }
  });
  if (!limited) {
    for (const { index } of byKey.values()) {
      changes.push({ right: index, label: '新增元素' });
    }
  }

  // 优先保留内容变化，折叠同一区域的容器、嵌套边框及被动位移
  const groups: Difference[] = [];

  const ordered = [...changes, ...geometry];

  for (const item of ordered) {
    const side = item.left === undefined ? 'right' : 'left';
    const nodes = side === 'left' ? left.nodes : right.nodes;
    const node = nodes[item[side]!];

    // 子节点已描述同一变化时，避免整块容器遮盖内容
    if (item.left !== undefined && item.right !== undefined && node.content === null && changes.some(child => (
      child !== item && child[side] !== undefined && nodes[child[side]].content !== null && contains(node, nodes[child[side]])
    ))) continue;
    const nested = groups.some((group) => {
      const index = group[side];
      if (index === undefined) return false;

      const other = nodes[index];

      // 容器整体平移时，仍保留内部节点相对容器的独立偏移或尺寸变化
      if (item.label === '布局变化' && group.label === '布局变化' && contains(other, node)) {
        const parent = right.nodes[group.right!];
        const child = right.nodes[item.right!];
        const delta = other.box.map((value, axis) => parent.box[axis] - value);

        if (Math.abs(delta[2]) <= 2 && Math.abs(delta[3]) <= 2) {
          return node.box.every((value, axis) => Math.abs(child.box[axis] - value - delta[axis]) <= 2);
        }
      }
      return (contains(other, node) && (other.content === null || item.label === '布局变化'))
        || (contains(node, other) && node.content === null);
    });
    if (!nested) groups.push(item);
  }

  // 等量纵向位移只标记首处，避免把同一段内容的下移逐行列出
  const details: Difference[] = [];
  let previous: number | undefined;
  let repeated = 1;

  for (const item of groups) {
    let offset: number | undefined;

    if (item.label === '布局变化') {
      const a = left.nodes[item.left!].box;
      const b = right.nodes[item.right!].box;
      if ([0, 2, 3].every(i => Math.abs(a[i] - b[i]) <= 2)) offset = b[1] - a[1];
    }

    if (offset !== undefined && Math.abs(offset) > 2 && !limited) {
      const cause = flowCause(item, details, left, right);

      if (cause) {
        const node = left.nodes[item.left!];
        cause.impacts ??= [];
        cause.impacts.push({ offset, selector: node.detail?.selector ?? node.key });
        continue;
      }
    }

    if (offset !== undefined && previous !== undefined && Math.abs(offset - previous) < 1) {
      repeated++;
      details[details.length - 1].label = `布局变化（${repeated} 处同幅位移）`;
      continue;
    }

    repeated = 1;
    previous = offset;
    if (item.left === undefined) item.gap = findGap(right, item.right!, leftKeys);
    if (item.right === undefined) item.gap = findGap(left, item.left!, rightKeys);
    details.push(describeChange(item, left, right));
  }
  return details;
}
