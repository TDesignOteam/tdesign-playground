const FOCUS_ATTRIBUTE = 'data-playground-focus';
const FOCUS_WITHIN_ATTRIBUTE = 'data-playground-focus-within';
const FOCUS_VISIBLE_ATTRIBUTE = 'data-playground-focus-visible';

function emitFocus(element: Element, type: 'focus' | 'blur', relatedTarget: Element | null) {
  element.dispatchEvent(new FocusEvent(type, { relatedTarget, composed: true }));
  element.dispatchEvent(new FocusEvent(type === 'focus' ? 'focusin' : 'focusout', { relatedTarget, bubbles: true, composed: true }));
}

export function createFocusMirror() {
  let active: Element | null = null;
  let ancestors: Element[] = [];

  // 跟随面板使用镜像焦点，避免键盘输入离开主面板
  return (next: Element | null, visible = false) => {
    if (next) extendInteractionStyles();
    if (active === next) {
      next?.toggleAttribute(FOCUS_VISIBLE_ATTRIBUTE, visible);
      return;
    }
    const previous = active;
    active = next;
    previous?.removeAttribute(FOCUS_ATTRIBUTE);
    previous?.removeAttribute(FOCUS_VISIBLE_ATTRIBUTE);
    for (const ancestor of ancestors) ancestor.removeAttribute(FOCUS_WITHIN_ATTRIBUTE);
    ancestors = [];
    if (previous) emitFocus(previous, 'blur', next);
    if (!next) return;

    next.setAttribute(FOCUS_ATTRIBUTE, '');
    next.toggleAttribute(FOCUS_VISIBLE_ATTRIBUTE, visible);
    for (let node: Element | null = next; node; node = node.parentElement) {
      node.setAttribute(FOCUS_WITHIN_ATTRIBUTE, '');
      ancestors.push(node);
    }
    emitFocus(next, 'focus', previous);
  };
}
import { extendInteractionStyles } from './styles';
