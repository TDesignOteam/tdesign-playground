import type { VisualMark, VisualNode, VisualSnapshot } from '@common/protocol';

interface NodePair {
  peerIndex: number;
  primaryIndex: number;
}

type NodeChange =
  | { kind: 'added'; peerIndex: number; primaryIndex?: never }
  | { kind: 'removed'; peerIndex?: never; primaryIndex: number }
  | ({ kind: 'layout' | 'content' | 'style' } & NodePair);

/**
 * 描述主面板和对比面板之间的差异及其在各自快照中的定位信息
 */
export type VisualDifference = (NodeChange | {
  kind: 'observation';
  label: string;
  peerIndex?: number;
  primaryIndex?: number;
}) & {
  afterDOM?: string;
  afterText?: string;
  beforeDOM?: string;
  beforeText?: string;
  // 缺失节点所在面板中的相邻锚点
  gap?: { anchorIndex: number; edge: NonNullable<VisualMark['gap']> };
  layoutImpacts?: { offset: number; selector: string }[];
  // 同幅位移共用列表项，保留每个节点的高亮位置
  relatedNodes?: NodePair[];
  selector?: string;
  unexpanded?: boolean;
};

// 忽略子像素取整和面板宽度微差带来的布局噪声
const LAYOUT_TOLERANCE = 2;
const MAX_ANCHOR_DISTANCE = 80;

function observations(snapshot: VisualSnapshot) {
  const points = new Map<string, { index: number; selector?: string; value: string }>();

  for (const [index, node] of snapshot.nodes.entries()) {
    if (!node.observation) continue;
    const { label, value } = node.observation;
    if (points.has(label)) return;

    points.set(label, { index, value, selector: node.detail?.selector });
  }
  return points;
}

/**
 * 按名称比较两侧观察点，返回值为空数组时表示结果一致
 */
export function compareResults(primary: VisualSnapshot, comparison: VisualSnapshot) {
  const primaryPoints = observations(primary);
  const peerPoints = observations(comparison);
  // 观察点缺失、重名或快照截断时，整组面板改用画面对比
  if (!primaryPoints?.size || !peerPoints?.size || primary.limited || comparison.limited) return;

  const changes: VisualDifference[] = [];

  for (const label of new Set([...primaryPoints.keys(), ...peerPoints.keys()])) {
    const beforePoint = primaryPoints.get(label);
    const afterPoint = peerPoints.get(label);

    if (beforePoint?.value !== afterPoint?.value) {
      const selector = (beforePoint ?? afterPoint)?.selector;

      changes.push({
        kind: 'observation',
        label,
        primaryIndex: beforePoint?.index,
        peerIndex: afterPoint?.index,
        beforeText: beforePoint?.value,
        afterText: afterPoint?.value,
        ...(selector && { selector }),
      });
    }
  }
  return changes;
}

function describeChange(item: NodeChange, primary: VisualSnapshot, comparison: VisualSnapshot): VisualDifference {
  const source = item.primaryIndex === undefined ? undefined : primary.nodes[item.primaryIndex];
  const target = item.peerIndex === undefined ? undefined : comparison.nodes[item.peerIndex];
  const selector = source?.detail?.selector ?? target?.detail?.selector;
  const detail = { ...item, selector, beforeDOM: source?.detail?.markup, afterDOM: target?.detail?.markup };

  if (source && target && item.kind === 'layout') {
    const fields = ['x', 'y', '宽', '高'];
    const dimensions = (node: VisualNode) => node.box.flatMap((value, i) => (
      Math.abs(source.box[i] - target.box[i]) > LAYOUT_TOLERANCE ? [`${fields[i]} ${Number(value.toFixed(1))}px`] : []
    )).join(' · ');
    return { ...detail, beforeText: dimensions(source), afterText: dimensions(target) };
  }

  if (source?.detail && target?.detail && item.kind === 'style') {
    const from = new Map(source.detail.styles);
    const to = new Map(target.detail.styles);
    const keys = [...from.keys()].filter(key => to.has(key) && from.get(key) !== to.get(key));
    const borders = ['borderTop', 'borderRight', 'borderBottom', 'borderLeft'];
    const uniform = borders.every(key => keys.includes(key) && from.get(key) === from.get('borderTop') && to.get(key) === to.get('borderTop'));
    const describe = (styles: Map<string, string>) => keys.flatMap((key) => {
      if (uniform && borders.includes(key)) return key === 'borderTop' ? [`border: ${styles.get(key)}`] : [];
      return [`${key}: ${styles.get(key)}`];
    }).join(' · ');
    if (keys.length) return { ...detail, beforeText: describe(from), afterText: describe(to) };
    return { ...detail, unexpanded: true, beforeText: source.detail.selector, afterText: target.detail.selector };
  }

  const summary = (node?: VisualNode) => node && (node.observation?.value ?? (node.detail?.text || node.detail?.selector || '可见'));
  const beforeText = summary(source);
  const afterText = summary(target);
  if (item.kind === 'content' && beforeText === afterText) return { ...detail, unexpanded: true, beforeText, afterText };
  return { ...detail, beforeText, afterText };
}

function contains(parent: VisualNode, child: VisualNode) {
  // 只有结构路径能确认从属关系时才折叠，独立锚点和浮层即使重叠也分别定位
  if (child.detached || !child.key.startsWith(parent.key + '/')) return false;

  const [x, y, w, h] = parent.box;
  const [cx, cy, cw, ch] = child.box;
  return x <= cx && y <= cy && x + w >= cx + cw && y + h >= cy + ch;
}

/**
 * 在缺失侧查找相邻节点，用其边缘标记新增或删除的位置
 */
function findGap(source: VisualSnapshot, index: number, target: Map<string, number>) {
  const missing = source.nodes[index];
  const [x, y, width, height] = missing.box;
  let gap: VisualDifference['gap'];
  let best = Infinity;

  for (const node of source.nodes) {
    const anchorIndex = target.get(node.key);
    if (anchorIndex === undefined || node.key.startsWith(missing.key + '/')) continue;
    const [anchorX, top, anchorWidth, anchorHeight] = node.box;
    if (anchorX + anchorWidth <= x || anchorX >= x + width) continue;

    const above = top + anchorHeight <= y + 1;
    const below = top >= y + height - 1;

    if (!above && !below) {
      if (!gap && missing.key.startsWith(node.key + '/')) gap = { anchorIndex, edge: 'inside' };
      continue;
    }

    const distance = above ? y - top - anchorHeight : top - y - height;
    if (distance > MAX_ANCHOR_DISTANCE) continue;
    const score = distance + Math.abs(anchorX - x) + Math.abs(anchorWidth - width) / 2;
    if (score >= best) continue;
    best = score;
    gap = { anchorIndex, edge: above ? 'below' : 'above' };
  }
  return gap;
}

/**
 * 查找同列中足以解释当前纵向位移的前序变化
 */
function flowCause(item: NodePair, details: VisualDifference[], primary: VisualSnapshot, comparison: VisualSnapshot) {
  const node = primary.nodes[item.primaryIndex];
  const peer = comparison.nodes[item.peerIndex];
  if (node.detached || peer.detached) return;

  const y = node.box[1];
  const offset = peer.box[1] - y;
  let expectedOffset = 0;
  let bottom = -Infinity;
  let cause: VisualDifference | undefined;
  const candidates: { bottomShift?: number; change: VisualDifference; height: number; heightDelta: number; top: number }[] = [];

  for (const change of details) {
    const source = change.primaryIndex === undefined ? undefined : primary.nodes[change.primaryIndex];
    const target = change.peerIndex === undefined ? undefined : comparison.nodes[change.peerIndex];
    const anchor = source ?? target;
    if (!anchor || source?.detached || target?.detached || anchor.key.split(/[:/]/)[0] !== node.key.split(/[:/]/)[0]) continue;
    const [, top, , height] = anchor.box;
    if (!sameColumn(node, anchor)) continue;
    if (change.primaryIndex !== undefined && change.primaryIndex >= item.primaryIndex) continue;
    if (source && source.box[1] + source.box[3] > y + LAYOUT_TOLERANCE) continue;
    if (change.peerIndex !== undefined && change.peerIndex >= item.peerIndex) continue;
    if (target && target.box[1] + target.box[3] > peer.box[1] + LAYOUT_TOLERANCE) continue;
    const heightDelta = (target?.box[3] ?? 0) - (source?.box[3] ?? 0);
    if (Math.abs(heightDelta) <= LAYOUT_TOLERANCE) continue;
    const bottomShift = source && target ? target.box[1] - source.box[1] + heightDelta : undefined;
    candidates.push({ change, top, height, heightDelta, bottomShift });
  }

  for (const entry of candidates.sort((source, target) => source.top - target.top)) {
    if (entry.bottomShift === undefined && entry.top < bottom - LAYOUT_TOLERANCE) continue;
    // 已匹配节点的底边位移已包含前序变化，新增或移除的节点才累加高度差
    expectedOffset = entry.bottomShift ?? expectedOffset + entry.heightDelta;
    bottom = entry.top + entry.height;
    cause = entry.change;
  }

  if (cause && Math.abs(expectedOffset - offset) <= LAYOUT_TOLERANCE) return cause;
}

export function canCompareLayout(primary: VisualSnapshot, comparison: VisualSnapshot) {
  return Math.abs(primary.width - comparison.width) <= LAYOUT_TOLERANCE;
}

function collectDifferences(primary: VisualSnapshot, comparison: VisualSnapshot) {
  const unmatchedNodes = new Map(comparison.nodes.map((node, index) => [node.key, { node, index }]));
  const changes: NodeChange[] = [];
  const limited = primary.limited || comparison.limited;
  const compareLayout = canCompareLayout(primary, comparison);
  const layoutChanges: NodeChange[] = [];

  primary.nodes.forEach((node, index) => {
    const match = unmatchedNodes.get(node.key);

    if (!match) {
      // 截断的快照无法区分节点缺失与未采集
      if (!limited) changes.push({ primaryIndex: index, kind: 'removed' });
      return;
    }

    unmatchedNodes.delete(node.key);
    const peer = match.node;
    const pair = { primaryIndex: index, peerIndex: match.index };

    if (node.content !== peer.content) {
      changes.push({ ...pair, kind: 'content' });
    } else if (!node.interacting && !peer.interacting) {
      if (node.appearance !== peer.appearance) {
        changes.push({ ...pair, kind: 'style' });
      } else if (compareLayout && node.box.some((value, axis) => Math.abs(value - peer.box[axis]) > LAYOUT_TOLERANCE)) {
        layoutChanges.push({ ...pair, kind: 'layout' });
      }
    }
  });
  if (!limited) {
    for (const { index } of unmatchedNodes.values()) {
      changes.push({ peerIndex: index, kind: 'added' });
    }
  }
  return { changes, layoutChanges };
}

function removeNestedDifferences(primary: VisualSnapshot, comparison: VisualSnapshot, changes: NodeChange[], layoutChanges: NodeChange[]) {
  // 优先保留内容变化，避免容器边框遮盖内部差异
  const groups: NodeChange[] = [];

  for (const item of [...changes, ...layoutChanges]) {
    const side = item.primaryIndex === undefined ? 'peerIndex' : 'primaryIndex';
    const nodes = side === 'primaryIndex' ? primary.nodes : comparison.nodes;
    const node = nodes[item.primaryIndex ?? item.peerIndex];

    // 子节点已描述同一变化时，避免整块容器遮盖内容
    if (item.primaryIndex !== undefined && item.peerIndex !== undefined && node.content === null && changes.some(child => (
      child !== item && child[side] !== undefined && nodes[child[side]].content !== null && contains(node, nodes[child[side]])
    ))) continue;
    const nested = groups.some((group) => {
      const index = group[side];
      if (index === undefined) return false;

      const other = nodes[index];

      // 容器整体平移时，仍保留内部节点相对容器的独立偏移或尺寸变化
      if (item.kind === 'layout' && group.kind === 'layout' && contains(other, node)) {
        const parent = comparison.nodes[group.peerIndex];
        const child = comparison.nodes[item.peerIndex];
        const delta = other.box.map((value, axis) => parent.box[axis] - value);

        if (Math.abs(delta[2]) <= LAYOUT_TOLERANCE && Math.abs(delta[3]) <= LAYOUT_TOLERANCE) {
          return node.box.every((value, axis) => Math.abs(child.box[axis] - value - delta[axis]) <= LAYOUT_TOLERANCE);
        }
      }
      return (contains(other, node) && (other.content === null || item.kind === 'layout'))
        || (contains(node, other) && node.content === null);
    });
    if (!nested) groups.push(item);
  }
  return groups;
}

function sameColumn(first: VisualNode, second: VisualNode) {
  if (first.detached || second.detached) return false;
  if (first.key.startsWith('portal') !== second.key.startsWith('portal')) return false;

  const [x, , width] = first.box;
  const [otherX, , otherWidth] = second.box;
  const overlap = Math.min(x + width, otherX + otherWidth) - Math.max(x, otherX);
  return overlap >= Math.min(width, otherWidth) * 0.5;
}

/**
 * 对齐主面板与对比面板的可见节点，合并关联位移并保留可定位的差异
 */
export function compareVisuals(primary: VisualSnapshot, comparison: VisualSnapshot) {
  const { changes, layoutChanges } = collectDifferences(primary, comparison);
  const groups = removeNestedDifferences(primary, comparison, changes, layoutChanges);
  const details: VisualDifference[] = [];
  let primaryKeys: Map<string, number> | undefined;
  let peerKeys: Map<string, number> | undefined;
  let previousShift: (NodePair & { offset: number }) | undefined;

  for (const item of groups) {
    const last = previousShift;
    previousShift = undefined;

    if (item.kind === 'layout') {
      const source = primary.nodes[item.primaryIndex];
      const target = comparison.nodes[item.peerIndex];
      const offset = target.box[1] - source.box[1];
      const onlyMovedVertically = [0, 2, 3].every(axis => Math.abs(source.box[axis] - target.box[axis]) <= LAYOUT_TOLERANCE);

      if (onlyMovedVertically) {
        const cause = !primary.limited && !comparison.limited && flowCause(item, details, primary, comparison);

        if (cause) {
          cause.layoutImpacts ??= [];
          cause.layoutImpacts.push({ offset, selector: source.detail?.selector ?? source.key });
          continue;
        }

        // 仅合并两侧均处于同列文档流的连续位移，浮层和其他列独立定位
        if (last && Math.abs(offset - last.offset) < 1
          && source.box[1] > primary.nodes[last.primaryIndex].box[1]
          && sameColumn(source, primary.nodes[last.primaryIndex])
          && sameColumn(target, comparison.nodes[last.peerIndex])) {
          const group = details[details.length - 1];
          group.relatedNodes ??= [];
          group.relatedNodes.push(item);
          previousShift = last;
          continue;
        }

        previousShift = { ...item, offset };
      }
    }

    const detail = describeChange(item, primary, comparison);

    if (item.kind === 'added') {
      primaryKeys ??= new Map(primary.nodes.map((node, index) => [node.key, index]));
      detail.gap = findGap(comparison, item.peerIndex, primaryKeys);
    }

    if (item.kind === 'removed') {
      peerKeys ??= new Map(comparison.nodes.map((node, index) => [node.key, index]));
      detail.gap = findGap(primary, item.primaryIndex, peerKeys);
    }

    details.push(detail);
  }
  return details;
}
