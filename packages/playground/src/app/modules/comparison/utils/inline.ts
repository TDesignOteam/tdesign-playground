const MAX_LCS_CELLS = 16_384;

/**
 * 将类名、颜色和数字保留为完整单元，中文按字切分
 */
function tokens(text: string) {
  return text.match(/rgba?\([^)]*\)|#[\da-f]{3,8}\b|[a-z_][\w-]*|\d+(?:\.\d+)?|\s+|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*|./giu) ?? [];
}

/**
 * 返回文本变化的 UTF-16 偏移区间，供 DOM Range 直接定位
 */
export function changedRanges(text: string, peer: string) {
  const ranges: [number, number][] = [];
  if (!text || text === peer) return ranges;

  const sourceTokens = tokens(text);
  const peerTokens = tokens(peer);
  let start = 0;
  let sourceEnd = sourceTokens.length;
  let peerEnd = peerTokens.length;
  let offset = 0;

  while (start < sourceEnd && sourceTokens[start] === peerTokens[start]) offset += sourceTokens[start++].length;
  while (sourceEnd > start && peerEnd > start && sourceTokens[sourceEnd - 1] === peerTokens[peerEnd - 1]) {
    sourceEnd--;
    peerEnd--;
  }

  if (start === sourceEnd) return ranges;

  // 超长片段仅高亮首尾相同部分之间的区间，限制每条差异的开销
  if ((sourceEnd - start) * (peerEnd - start) > MAX_LCS_CELLS || peerEnd === start) {
    ranges.push([offset, offset + sourceTokens.slice(start, sourceEnd).join('').length]);
    return ranges;
  }

  const lcsLengths = Array.from({ length: sourceEnd - start + 1 }, () => new Uint16Array(peerEnd - start + 1));

  for (let i = sourceEnd - start - 1; i >= 0; i--) {
    for (let j = peerEnd - start - 1; j >= 0; j--) {
      lcsLengths[i][j] = sourceTokens[start + i] === peerTokens[start + j] ? 1 + lcsLengths[i + 1][j + 1] : Math.max(lcsLengths[i + 1][j], lcsLengths[i][j + 1]);
    }
  }

  let j = 0;

  for (let i = 0; i < sourceEnd - start; i++) {
    const token = sourceTokens[start + i];

    while (j < peerEnd - start && token !== peerTokens[start + j] && lcsLengths[i][j + 1] > lcsLengths[i + 1][j]) j++;
    if (j < peerEnd - start && token === peerTokens[start + j]) {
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
