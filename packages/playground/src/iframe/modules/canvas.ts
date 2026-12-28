export const MAX_SCANNED_ELEMENTS = 6000;

/**
 * 单次更新的所有遍历共用额度，分批检查耗时，避免逐个节点读取时钟
 */
export function createScanBudget(milliseconds: number) {
  const deadline = performance.now() + milliseconds;
  let scanned = 0;

  return (depth: number) => {
    if (depth > 40 || ++scanned > MAX_SCANNED_ELEMENTS) return false;
    return scanned % 64 !== 0 || performance.now() < deadline;
  };
}

interface CanvasOverflow {
  end: number;
  start: number;
  width: number;
}

export function canvasOffset(canvas: HTMLElement) {
  const start = Number.parseFloat(canvas.style.paddingInlineStart);
  if (!start) return 0;
  return getComputedStyle(canvas).direction === 'rtl' ? -start : start;
}

export function viewportScrollEnd() {
  const viewport = document.documentElement;
  const distance = viewport.scrollWidth - viewport.clientWidth;
  return getComputedStyle(viewport).direction === 'rtl' ? -distance : distance;
}

/**
 * 判断元素是否随预览画布移动
 */
export function followsCanvas(element: Element, position: string, canvas: HTMLElement) {
  if (position === 'fixed') return false;
  if (position !== 'absolute' || !(element instanceof HTMLElement)) return true;
  return canvas.contains(element.offsetParent);
}

function measureOverflow(canvas: HTMLElement, root: HTMLElement, visit: (depth: number) => boolean) {
  const rect = canvas.getBoundingClientRect();
  const style = getComputedStyle(canvas);
  // 以内容区为基准，排除画布留白和页面滚动对测量结果的影响
  const canvasLeft = rect.left + Number.parseFloat(style.paddingLeft);
  const canvasRight = rect.right - Number.parseFloat(style.paddingRight);
  let leftEdge = canvasLeft;
  let rightEdge = canvasRight;

  function measure(element: Element, left: number, right: number, depth: number): boolean {
    if (!visit(depth)) return false;

    const style = getComputedStyle(element);

    if (style.display === 'none' || style.opacity === '0' || style.contentVisibility === 'hidden') {
      return true;
    }

    if (!followsCanvas(element, style.position, canvas)) return true;

    const rect = element.getBoundingClientRect();
    const visibleLeft = Math.max(left, rect.left);
    const visibleRight = Math.min(right, rect.right);

    if (style.visibility === 'visible' && visibleRight > visibleLeft && rect.height > 0) {
      leftEdge = Math.min(leftEdge, visibleLeft);
      rightEdge = Math.max(rightEdge, visibleRight);
    }

    // 将容器的横向裁剪范围传递给后代，避免为不可见的内容扩展画布
    if (style.overflowX !== 'visible' && style.display !== 'contents' && style.display !== 'inline') {
      const innerLeft = rect.left + element.clientLeft;
      left = Math.max(left, innerLeft);
      right = Math.min(right, innerLeft + element.clientWidth);
    }

    if (right <= left) return true;

    for (const child of element.children) {
      if (!measure(child, left, right, depth + 1)) return false;
    }
    return true;
  }

  if (!measure(root, -Infinity, Infinity, 0)) return;

  const left = Math.ceil(canvasLeft - leftEdge);
  const right = Math.ceil(rightEdge - canvasRight);
  const width = canvasRight - canvasLeft;

  return style.direction === 'rtl'
    ? {
        end: left,
        start: right,
        width,
      }
    : {
        end: right,
        start: left,
        width,
      };
}

/**
 * 为越界内容预留排版空间，仅在示例无法收窄时扩展滚动范围
 */
export function observeCanvas(canvas: HTMLElement, root: HTMLElement) {
  const listeners = new AbortController();
  let previous: CanvasOverflow | undefined;
  let frame = 0;
  let retryAfter = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;

  function reset() {
    canvas.style.removeProperty('padding-inline');
    canvas.classList.remove('preview-canvas--overflow');
  }

  // 超限时丢弃不完整的测量，恢复默认布局。后续变更降频重试，内容缩减后可自行恢复。
  function pause() {
    reset();
    previous = undefined;
    retryAfter = performance.now() + 500;
  }

  function update() {
    frame = 0;
    const expanded = canvas.classList.contains('preview-canvas--overflow');
    const visit = createScanBudget(32);
    let overflow = measureOverflow(canvas, root, visit);
    if (!overflow) return pause();

    if (previous && previous.start === overflow.start && previous.end === overflow.end) {
      // 面板缩放时，只要内容区仍有宽度且越界距离不变，就可沿用已有留白
      if (!expanded && overflow.width > 0) return;
      if (previous.width === overflow.width) return;
    }

    // 从原始宽度重新计算，避免将上次收窄造成的溢出反复计入留白
    if (!expanded && canvas.style.paddingInline) {
      reset();
      overflow = measureOverflow(canvas, root, visit);
      if (!overflow) return pause();
    }

    previous = fit(overflow, visit);
    if (!previous) pause();
  }

  function fit(overflow: CanvasOverflow, visit: (depth: number) => boolean) {
    const bodyStyle = getComputedStyle(document.body);
    const startGutter = Number.parseFloat(bodyStyle.paddingInlineStart);
    const endGutter = Number.parseFloat(bodyStyle.paddingInlineEnd);
    const start = overflow.start > startGutter ? overflow.start : 0;
    const end = overflow.end > endGutter ? overflow.end : 0;

    if (!start && !end) {
      reset();
      return overflow;
    }

    const scrollLeft = scrollX;

    // 仅试排一次，固定宽度的内容在收窄后仍可能超出视口
    if (start + end < overflow.width) {
      canvas.classList.remove('preview-canvas--overflow');
      canvas.style.paddingInline = `${start}px ${end}px`;
      const fitted = measureOverflow(canvas, root, visit);
      if (!fitted) return;
      if (fitted.start <= start + startGutter && fitted.end <= end + endGutter) return fitted;
    }

    canvas.classList.add('preview-canvas--overflow');
    canvas.style.paddingInline = `${start}px ${overflow.end + endGutter}px`;
    // 试排会临时缩短滚动范围，恢复被浏览器截断的滚动位置
    if (scrollLeft && scrollLeft !== scrollX) {
      scrollTo({
        behavior: 'instant',
        left: scrollLeft,
      });
    }
    return overflow;
  }

  function schedule() {
    if (frame || retry !== undefined) return;

    const delay = retryAfter - performance.now();

    if (delay <= 0) {
      frame = requestAnimationFrame(update);
      return;
    }

    retry = setTimeout(() => {
      retry = undefined;
      frame = requestAnimationFrame(update);
    }, delay);
  }

  const resize = new ResizeObserver(schedule);
  const mutations = new MutationObserver(schedule);
  resize.observe(root);
  mutations.observe(root, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
  addEventListener('resize', schedule, { signal: listeners.signal });
  root.addEventListener('load', schedule, {
    capture: true,
    signal: listeners.signal,
  });
  document.fonts.addEventListener('loadingdone', schedule, { signal: listeners.signal });
  update();

  return () => {
    clearTimeout(retry);
    cancelAnimationFrame(frame);
    resize.disconnect();
    mutations.disconnect();
    listeners.abort();
    reset();
  };
}
