// 类名、颜色和数字按整体比较，中文按字比较。保留 UTF-16 偏移供 DOM Range 使用。
function tokens(text: string) {
  return text.match(/rgba?\([^)]*\)|#[\da-f]{3,8}\b|[a-z_][\w-]*|\d+(?:\.\d+)?|\s+|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*|./giu) ?? [];
}

export function changedRanges(text: string, peer: string) {
  const ranges: [number, number][] = [];
  if (!text || text === peer) return ranges;

  const a = tokens(text);
  const b = tokens(peer);
  let start = 0;
  let end = a.length;
  let other = b.length;
  let offset = 0;

  while (start < end && a[start] === b[start]) offset += a[start++].length;
  while (end > start && other > start && a[end - 1] === b[other - 1]) {
    end--;
    other--;
  }

  if (start === end) return ranges;

  // 超长片段仅高亮首尾相同部分之间的区间，限制每条差异的开销
  if ((end - start) * (other - start) > 16384 || other === start) {
    ranges.push([offset, offset + a.slice(start, end).join('').length]);
    return ranges;
  }

  const lengths = Array.from({ length: end - start + 1 }, () => new Uint16Array(other - start + 1));

  for (let i = end - start - 1; i >= 0; i--) {
    for (let j = other - start - 1; j >= 0; j--) {
      lengths[i][j] = a[start + i] === b[start + j] ? 1 + lengths[i + 1][j + 1] : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }

  let j = 0;

  for (let i = 0; i < end - start; i++) {
    const token = a[start + i];

    while (j < other - start && token !== b[start + j] && lengths[i][j + 1] > lengths[i + 1][j]) j++;
    if (j < other - start && token === b[start + j]) {
      j++;
    } else {
      const previous = ranges.at(-1);

      if (previous?.[1] === offset) {
        previous[1] += token.length;
      } else {
        ranges.push([offset, offset + token.length]);
      }
    }

    offset += token.length;
  }
  return ranges;
}
