import type { VisualSnapshot } from '../../../../common/protocol';

export function compareVisuals(left: VisualSnapshot, right: VisualSnapshot, previous: ReadonlyMap<string, boolean>) {
  const leftMarks: number[] = [];
  const rightMarks: number[] = [];
  const observed = new Map<string, boolean>();
  const rightByKey = new Map(right.nodes.map((node, index) => [node.key, { node, index }]));

  // 宽度接近时比较位移，避免面板尺寸不同造成的整页偏移被记为差异
  const layoutComparable = Math.abs(left.width - right.width) <= 2;
  const limited = left.limited || right.limited;

  // 记录同类差异是否已通过第二次采样确认
  function confirm(key: string, differs: boolean, deferred = false) {
    const confirmed = deferred ? previous.get(key) === true : previous.has(key);

    if (deferred ? confirmed : differs) {
      observed.set(key, confirmed);
      return confirmed;
    }
    return false;
  }

  left.nodes.forEach((node, index) => {
    const match = rightByKey.get(node.key);

    if (!match) {
      if (!limited && confirm(`left:${node.key}`, true, node.content === null && node.interacting)) {
        leftMarks.push(index);
      }
      return;
    }

    rightByKey.delete(node.key);
    const shifted = layoutComparable && node.box.some((value, axis) => Math.abs(value - match.node.box[axis]) > 2);
    const contentChanged = confirm(`content:${node.key}`, node.content !== match.node.content);
    const styleChanged = confirm(
      `appearance:${node.key}`,
      node.appearance !== match.node.appearance || shifted,
      node.interacting || match.node.interacting,
    );
    if (!contentChanged && !styleChanged) return;

    leftMarks.push(index);
    rightMarks.push(match.index);
  });

  let count = leftMarks.length;

  if (!limited) {
    for (const { node, index } of rightByKey.values()) {
      if (confirm(`right:${node.key}`, true, node.content === null && node.interacting)) {
        rightMarks.push(index);
        count++;
      }
    }
  }
  return { leftMarks, rightMarks, count, limited, observed };
}
