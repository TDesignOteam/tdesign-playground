function visibleBox(element: Element) {
  const rect = element.getBoundingClientRect();
  let left = Math.max(0, rect.left);
  let top = Math.max(0, rect.top);
  let right = Math.min(document.documentElement.clientWidth, rect.right);
  let bottom = Math.min(document.documentElement.clientHeight, rect.bottom);
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(parent);
    if (overflowX === 'visible' && overflowY === 'visible') continue;
    const bounds = parent.getBoundingClientRect();
    if (overflowX !== 'visible') {
      left = Math.max(left, bounds.left);
      right = Math.min(right, bounds.right);
    }
    if (overflowY !== 'visible') {
      top = Math.max(top, bounds.top);
      bottom = Math.min(bottom, bounds.bottom);
    }
  }
  if (right > left && bottom > top) return { left, top, width: right - left, height: bottom - top };
}

export function createHighlighter() {
  let highlighted: Element[] = [];
  let animation = 0;
  const host = document.createElement('playground-visual-diff');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;contain:strict';
  const shadow = host.attachShadow({ mode: 'open' });

  function paint() {
    animation = 0;
    const boxes = document.createDocumentFragment();
    for (const element of highlighted) {
      if (!element.isConnected) continue;
      const box = visibleBox(element);
      if (!box) continue;
      const mark = document.createElement('div');
      mark.style.cssText = `position:absolute;box-sizing:border-box;pointer-events:none;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;border:2px solid #d35a06;border-radius:var(--td-radius-default);background:#d35a0617`;
      boxes.append(mark);
    }
    shadow.replaceChildren(boxes);
  }

  function queuePaint() {
    animation ||= requestAnimationFrame(paint);
  }

  return {
    highlight(elements: Element[], marks: number[]) {
      highlighted = marks.flatMap((index) => {
        const element = elements[index];
        return element ? [element] : [];
      });
      if (highlighted.length > 0) {
        if (!host.isConnected) {
          document.body.append(host);
          document.addEventListener('scroll', queuePaint, true);
          window.addEventListener('resize', queuePaint);
        }
        queuePaint();
      } else {
        cancelAnimationFrame(animation);
        animation = 0;
        shadow.replaceChildren();
        host.remove();
        document.removeEventListener('scroll', queuePaint, true);
        window.removeEventListener('resize', queuePaint);
      }
    },
    dispose() {
      cancelAnimationFrame(animation);
      host.remove();
      document.removeEventListener('scroll', queuePaint, true);
      window.removeEventListener('resize', queuePaint);
    },
  };
}
