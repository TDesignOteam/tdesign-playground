export class PreviewHighlighter {
  private readonly host = document.createElement('playground-visual-diff');
  private readonly shadow = this.host.attachShadow({ mode: 'open' });
  private animation = 0;
  private highlighted: Element[] = [];

  constructor() {
    // 隔离示例样式，并置于最上层且不拦截指针事件
    this.host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;contain:strict';
  }

  dispose() {
    this.highlighted = [];
    this.clear();
  }

  highlight(elements: Element[], marks: number[]) {
    this.highlighted = marks.flatMap((index) => {
      const element = elements[index];
      return element ? [element] : [];
    });
    if (!this.highlighted.length) {
      this.clear();
      return;
    }

    if (!this.host.isConnected) {
      document.body.append(this.host);
      document.addEventListener('scroll', this.queuePaint, true);
      addEventListener('resize', this.queuePaint);
    }

    this.queuePaint();
  }

  private clear() {
    cancelAnimationFrame(this.animation);
    this.animation = 0;
    this.shadow.replaceChildren();
    this.host.remove();
    document.removeEventListener('scroll', this.queuePaint, true);
    removeEventListener('resize', this.queuePaint);
  }

  private readonly paint = () => {
    this.animation = 0;
    const boxes = document.createDocumentFragment();

    for (const element of this.highlighted) {
      if (!element.isConnected) continue;
      const box = this.visibleBox(element);
      if (!box) continue;
      const mark = document.createElement('div');
      mark.style.cssText = `position:absolute;box-sizing:border-box;pointer-events:none;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;border:2px solid #d35a06;border-radius:var(--td-radius-default);background:#d35a0617`;
      boxes.append(mark);
    }

    this.shadow.replaceChildren(boxes);
  };

  private readonly queuePaint = () => {
    this.animation ||= requestAnimationFrame(this.paint);
  };

  private visibleBox(element: Element) {
    const rect = element.getBoundingClientRect();
    let left = Math.max(0, rect.left);
    let top = Math.max(0, rect.top);
    let right = Math.min(document.documentElement.clientWidth, rect.right);
    let bottom = Math.min(document.documentElement.clientHeight, rect.bottom);

    // 沿溢出裁剪的祖先收紧可见区域，避免高亮画出滚动容器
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
}
