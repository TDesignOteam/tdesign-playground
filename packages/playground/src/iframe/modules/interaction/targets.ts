import { CHECK_INPUT_SELECTOR, SYNC_ID_ATTRIBUTE } from '@playground/common/dom';

import type { AnchorField, DragBounds, ElementAnchor, ElementStep, SyncTarget } from '@playground/common/protocol';
import type { IframeAdapter } from '@playground/iframe/type';

type Editable = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLElement;

const NON_EDITABLE_INPUT_SELECTOR = 'input:is([type="button"],[type="submit"],[type="reset"],[type="image"],[type="hidden"],[type="file"])';
const INTERACTIVE_CONTENT_SELECTOR = 'a[href],audio[controls],button,details,embed,iframe,img[usemap],input:not([type="hidden"]),select,textarea,video[controls]';

const SEMANTIC_FIELDS = ['label', 'name', 'placeholder', 'id', 'text'] as const;

function isSingleBranch(matches: Element[]) {
  // 匹配结果按文档顺序排列，同一分支上的最后一项是最内层节点
  const innermost = matches.at(-1);
  return !!innermost && matches.every(element => element.contains(innermost));
}

export class InteractionTargets {
  readonly disabledSelector: string;
  private readonly hiddenSelector: string;
  private readonly portalSelector: string;
  private readonly semanticSelector: string;

  constructor(private readonly root: Element, private readonly controls: IframeAdapter['controls']) {
    const selector = (base: string, extra?: string) => extra ? base + ',' + extra : base;
    this.semanticSelector = selector('button,a,summary,input,textarea,select,[contenteditable],label', controls?.select);
    this.portalSelector = this.semanticSelector + ',li,[role="button"],[role="link"],[role="option"],[role^="menuitem"]';
    this.hiddenSelector = selector('[hidden]', controls?.leaving);
    this.disabledSelector = selector(':disabled', controls?.disabled);
  }

  capture(element: Element, anchorText = true): SyncTarget | undefined {
    const scope = this.root.contains(element) ? 'demo' : 'portal';
    if (!this.includes(element, scope) || !this.isAvailable(element)) return;

    const base = scope === 'demo' ? this.root : document.body;
    let repeated: {
      anchor: ElementAnchor;
      element: Element;
    } | undefined;

    for (let current: Element | null = element; current && current !== base; current = current.parentElement) {
      const anchor = this.toAnchor(scope, current, SYNC_ID_ATTRIBUTE);

      if (anchor?.count === 1) {
        return {
          anchor,
          path: this.pathFrom(current, element),
          scope,
        };
      }

      if (anchor && !repeated) {
        repeated = {
          anchor,
          element: current,
        };
      }
    }

    // SVG 内部的绘图节点可能在多个图标实例中复用 ID，自动锚点从 SVG 容器开始查找
    const svg = element instanceof SVGElement ? element.ownerSVGElement ?? element : null;
    const locator = svg ?? element;
    const semantic = element.closest(this.semanticSelector);

    for (const current of new Set([semantic, locator])) {
      if (!current || !this.includes(current, scope)) continue;
      for (const by of SEMANTIC_FIELDS) {
        if (by === 'text' && !anchorText) continue;
        const anchor = this.toAnchor(scope, current, by);

        if (anchor?.count === 1) {
          return {
            anchor,
            path: this.pathFrom(current, element),
            scope,
          };
        }

        if (anchor && !repeated) {
          repeated = {
            anchor,
            element: current,
          };
        }
      }
    }

    if (anchorText && (repeated || svg)) {
      const candidates = repeated ? this.matchesFor(scope, repeated.anchor) : [];

      // 嵌套布局容器共享文本时，通过节点路径定位具体容器
      if (!semantic && repeated?.anchor.by === 'text' && isSingleBranch(candidates)) {
        return {
          path: this.pathFrom(base, element),
          scope,
        };
      }

      // 同名控件和无文本图标优先使用容器文本定位，避免按排列顺序选择其它目标
      for (let current = (semantic ?? locator).parentElement; current && current !== base; current = current.parentElement) {
        if (candidates.filter(candidate => current?.contains(candidate)).length > 1) break;
        const anchor = this.toAnchor(scope, current, 'text');

        if (anchor?.count === 1) {
          return {
            anchor,
            path: this.pathFrom(current, element),
            scope,
          };
        }
      }
    }

    if (repeated) {
      return {
        anchor: repeated.anchor,
        path: this.pathFrom(repeated.element, element),
        scope,
      };
    }
    return {
      path: this.pathFrom(base, element),
      scope,
    };
  }

  hoverRegion(element: EventTarget | null) {
    const selector = this.controls?.hoverRegion;
    if (!selector || !(element instanceof Element)) return null;

    const region = element.closest(selector);
    if (!region) return null;

    const anchor = element.closest('[' + SYNC_ID_ATTRIBUTE + ']');
    return anchor && region !== anchor && region.contains(anchor) ? null : region;
  }

  isBackground(candidate: EventTarget | null) {
    return candidate instanceof Element && candidate.contains(this.root);
  }

  mouse(candidate: EventTarget | null, hover = false) {
    if (!(candidate instanceof Element)) return null;
    if (this.isBackground(candidate)) return 'background' as const;

    // 普通内容可能随版本变化，悬停时跳过文本。控件可能重新排序，保留语义定位
    const anchorText = this.root.contains(candidate)
      ? !hover || candidate.closest(this.semanticSelector) !== null
      : !hover && candidate.closest(this.portalSelector) !== null;
    return this.capture(candidate, anchorText) ?? null;
  }

  resolve(target: SyncTarget): Element | undefined {
    let current = target.scope === 'demo' ? this.root : document.body;

    if (target.anchor) {
      if (target.anchor.count !== 1) return;

      const matches = this.matchesFor(target.scope, target.anchor);
      if (matches.length !== 1) return;

      current = matches[0];
    }

    for (const step of target.path) {
      const matches = Array.from(current.children).filter(child => child.localName === step.tag);
      if (matches.length !== step.count) return;

      current = matches[step.index];
    }

    if (this.includes(current, target.scope) && this.isAvailable(current)) return current;
  }

  private anchorValue(element: Element, field: AnchorField) {
    if (field === 'label') {
      const fieldControl = element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement || element instanceof HTMLButtonElement;
      const labels = fieldControl ? Array.from(element.labels ?? []).map(label => this.labelText(label)).join(' ') : '';
      return this.normalize(labels) || this.normalize(this.controls?.formLabel?.(element));
    }

    if (field === 'text') {
      if (element instanceof HTMLElement && element.isContentEditable) return '';
      return this.normalize(element.textContent) || this.normalize(element.getAttribute('title'));
    }

    const value = element.getAttribute(field) ?? '';
    if (field === 'id' && /^(?::|_r_)/.test(value)) return '';
    return value;
  }

  private includes(element: Element, scope: SyncTarget['scope']) {
    if (scope === 'demo') return element !== this.root && this.root.contains(element);
    return document.body.contains(element) && !element.contains(this.root) && !this.root.contains(element)
      && !element.closest('playground-visual-diff,script,style');
  }

  private isAvailable(element: Element) {
    // 上传组件通常通过可见按钮触发隐藏的文件输入框
    if (element instanceof HTMLInputElement && element.type === 'file') {
      return !element.parentElement?.closest(this.hiddenSelector);
    }

    if (element.closest(this.hiddenSelector)) return false;

    if (element instanceof HTMLInputElement && element.matches(CHECK_INPUT_SELECTOR)) {
      if (Array.from(element.labels ?? []).some(label => this.isAvailable(label))) return true;
    }

    const style = getComputedStyle(element);
    return style.visibility === 'visible' && (element.getClientRects().length > 0 || style.display === 'contents');
  }

  private labelText(label: HTMLLabelElement) {
    const copy = label.cloneNode(true) as HTMLLabelElement;
    copy.querySelectorAll('input,select,textarea').forEach(element => element.remove());
    return copy.textContent;
  }

  private matchesFor(scope: SyncTarget['scope'], anchor: Pick<ElementAnchor, 'tag' | 'by' | 'value'>) {
    const searchRoot = scope === 'demo' ? this.root : document.body;
    const matches = Array.from(searchRoot.getElementsByTagName(anchor.tag)).filter(element => (
      this.includes(element, scope) && this.anchorValue(element, anchor.by) === anchor.value && this.isAvailable(element)
    ));

    // 控件与嵌套容器共享文本时，以唯一的控件为锚点，保留控件内部的相对路径
    if (anchor.by === 'text' && matches.length > 1 && isSingleBranch(matches)) {
      const controls = matches.filter(element => element.matches(this.semanticSelector));
      if (controls.length === 1) return controls;
    }
    return matches;
  }

  private normalize(text: string | null | undefined) {
    return (text ?? '').replace(/\s+/g, ' ').trim();
  }

  private pathFrom(base: Element, element: Element): ElementStep[] {
    const steps: ElementStep[] = [];

    for (let current = element; current !== base && current.parentElement; current = current.parentElement) {
      const tag = current.localName;
      const siblings = Array.from(current.parentElement.children).filter(child => child.localName === tag);

      steps.push({
        count: siblings.length,
        index: siblings.indexOf(current),
        tag,
      });
    }
    return steps.reverse();
  }

  private toAnchor(scope: SyncTarget['scope'], element: Element, by: AnchorField): ElementAnchor | undefined {
    const value = this.anchorValue(element, by);
    if (!value || value.length > 300) return;

    const key = {
      by,
      tag: element.localName,
      value,
    };
    const matches = this.matchesFor(scope, key);
    const index = matches.indexOf(element);

    if (index >= 0) {
      return {
        ...key,
        count: matches.length,
        index,
      };
    }
  }
}

export function editableFrom(element: Element): Editable | undefined {
  if (element instanceof HTMLInputElement) {
    // 文件选择只能由用户手动完成，无法通过写入字符串回放
    if (!element.matches(NON_EDITABLE_INPUT_SELECTOR)) return element;
    return;
  }

  if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
    return element;
  }

  if (!(element instanceof HTMLElement) || !element.isContentEditable) return;

  let host = element;

  while (host.parentElement?.isContentEditable) host = host.parentElement;
  return host;
}

/**
 * 获取拖动手柄各轴的定位基准
 */
export function getDragBounds(element: Element, point: Pick<MouseEvent, 'clientX' | 'clientY'>): DragBounds | undefined {
  for (let current: Element | null = element; current; current = current.parentElement) {
    if (!(current instanceof HTMLElement)) continue;
    const position = getComputedStyle(current).position;
    if (position === 'fixed') break;
    if (position !== 'absolute') continue;

    // 只检查最近的绝对定位元素，避免外层容器的布局影响内部拖动
    const { bottom, left, right, top } = current.style;
    const horizontal = left.endsWith('%') || right.endsWith('%');
    const vertical = top.endsWith('%') || bottom.endsWith('%');
    if (!horizontal && !vertical) break;

    const parent = current.offsetParent;
    if (!parent) return;

    const rect = parent.getBoundingClientRect();

    return {
      x: horizontal && parent.clientWidth
        ? {
            offset: point.clientX - rect.left - parent.clientLeft,
            size: parent.clientWidth,
          }
        : null,
      y: vertical && parent.clientHeight
        ? {
            offset: point.clientY - rect.top - parent.clientTop,
            size: parent.clientHeight,
          }
        : null,
    };
  }
}

export function labelControlFor(element: Element) {
  const label = element.closest('label');
  if (!label || label.contains(element.closest(INTERACTIVE_CONTENT_SELECTOR))) return null;
  return label.control;
}
