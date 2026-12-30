import type { VisualMark } from '@playground/common/protocol';

const COLORS = {
  after: 'var(--td-success-color, #2ba471)',
  before: 'var(--td-error-color, #d54941)',
};

export class PreviewHighlighter {
  private readonly host = document.createElement('playground-visual-diff');
  private readonly shadow = this.host.attachShadow({ mode: 'open' });
  private animation = 0;
  private highlighted: {
    color: string;
    element: Element;
    gap?: VisualMark['gap'];
    selected: boolean;
    text?: VisualMark['text'];
  }[] = [];

  constructor() {
    // 隔离示例样式，并置于最上层且不拦截指针事件
    this.host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;contain:strict';
  }

  dispose() {
    this.highlighted = [];
    this.clear();
  }

  highlight(elements: Element[], marks: VisualMark[], side: keyof typeof COLORS, focus?: number) {
    if (focus !== undefined) {
      elements[focus]?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      });
    }

    this.highlighted = marks.flatMap(({ active, gap, index, text }) => {
      const element = elements[index];

      return element
        ? [{
            color: COLORS[side],
            element,
            gap,
            selected: active,
            text,
          }]
        : [];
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

    for (const { color, element, gap, selected, text } of this.highlighted) {
      if (!element.isConnected) continue;
      const rect = element.getBoundingClientRect();
      let bounds = rect;

      if (gap) {
        let y = rect.top + 4;
        if (gap === 'below') y = rect.bottom + 4;
        if (gap === 'above') y = rect.top - 6;
        bounds = new DOMRect(rect.left, y, rect.width, 3);
      }

      const box = this.visibleBox(element, bounds);
      if (!box) continue;
      const mark = document.createElement('div');
      mark.style.cssText = `position:absolute;box-sizing:border-box;pointer-events:none;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;border:${selected ? '2px solid' : '1px dashed'} ${color};border-radius:var(--td-radius-default);background:${selected ? `color-mix(in srgb, ${color} 7%, transparent)` : 'transparent'}`;
      if (gap) {
        mark.dataset.gap = gap;
        mark.style.border = 'none';
        mark.style.borderTop = `${selected ? 3 : 2}px dashed ${color}`;
        mark.style.borderRadius = '0';
        if (selected) {
          mark.style.boxShadow = `0 0 0 3px color-mix(in srgb, ${color} 13%, transparent)`;
        }
      }

      boxes.append(mark);
      if (text) this.paintText(mark, element, text, box, color);
    }

    this.shadow.replaceChildren(boxes);
  };

  // 只在文本与快照一致时标记字形，避免修改示例 DOM 或破坏事件绑定
  private paintText(mark: HTMLElement, element: Element, text: NonNullable<VisualMark['text']>, box: {
    left: number;
    top: number;
  }, color: string) {
    if (element.textContent?.trim() !== text.value) return;

    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let offset = -element.textContent.indexOf(text.value);
    mark.style.overflow = 'hidden';
    const inset = Number.parseFloat(mark.style.borderWidth);

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = node.nodeValue?.length ?? 0;

      for (const [start, end] of text.ranges) {
        if (end <= offset || start >= offset + length || !length) continue;
        range.setStart(node, Math.max(0, start - offset));
        range.setEnd(node, Math.min(length, end - offset));
        for (const rect of range.getClientRects()) {
          const highlight = document.createElement('span');
          highlight.style.cssText = `position:absolute;left:${rect.left - box.left - inset}px;top:${rect.top - box.top - inset}px;width:${rect.width}px;height:${rect.height}px;background:color-mix(in srgb, ${color} 21%, transparent);box-shadow:inset 0 -2px ${color};border-radius:2px`;
          mark.append(highlight);
        }
      }

      offset += length;
    }
  }

  private readonly queuePaint = () => {
    this.animation ||= requestAnimationFrame(this.paint);
  };

  private visibleBox(element: Element, rect: DOMRect) {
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

    if (right > left && bottom > top) {
      return {
        height: bottom - top,
        left,
        top,
        width: right - left,
      };
    }
  }
}
