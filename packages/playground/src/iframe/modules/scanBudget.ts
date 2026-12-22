export const MAX_SCANNED_ELEMENTS = 6000;

/**
 * 单次更新的所有遍历共用额度，分批检查耗时，避免逐个节点读取时钟。
 */
export function createScanBudget(milliseconds: number) {
  const deadline = performance.now() + milliseconds;
  let scanned = 0;

  return (depth: number) => {
    if (depth > 40 || ++scanned > MAX_SCANNED_ELEMENTS) return false;
    return scanned % 64 !== 0 || performance.now() < deadline;
  };
}
