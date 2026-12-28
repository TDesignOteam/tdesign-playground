import { interactionStyles, mirroredClasses } from './styles';

/**
 * 同步跟随面板的焦点样式和焦点事件
 */
export class FocusMirror {
  private active: Element | null = null;
  private ancestors: Element[] = [];
  private restoreFocus: (() => void) | undefined;

  apply(next: Element | null, visible = false) {
    if (next) interactionStyles.extend();
    if (this.active === next) {
      next?.classList.toggle(mirroredClasses['focus-visible'], visible);
      return;
    }

    const previous = this.active;
    this.active = next;
    previous?.classList.remove(mirroredClasses.focus);
    previous?.classList.remove(mirroredClasses['focus-visible']);
    for (const ancestor of this.ancestors) {
      ancestor.classList.remove(mirroredClasses['focus-within']);
    }

    this.ancestors = [];
    if (previous) this.emitFocus(previous, 'blur', next);
    if (!next) return;

    // 通过类名还原焦点样式，避免移动主面板的真实焦点
    next.classList.add(mirroredClasses.focus);
    next.classList.toggle(mirroredClasses['focus-visible'], visible);
    for (let node: Element | null = next; node; node = node.parentElement) {
      node.classList.add(mirroredClasses['focus-within']);
      this.ancestors.push(node);
    }

    this.emitFocus(next, 'focus', previous);
  }

  setFollowing(following: boolean) {
    if (!following) {
      this.restoreFocus?.();
      this.restoreFocus = undefined;
      return;
    }

    if (this.restoreFocus) return;

    // 组件处理回放事件时可能调用原生 focus，使键盘焦点离开主面板
    const prototype = HTMLElement.prototype;
    const focus = prototype.focus;
    const ignoreFocus = () => {};
    prototype.focus = ignoreFocus;
    this.restoreFocus = () => {
      if (prototype.focus === ignoreFocus) prototype.focus = focus;
    };
  }

  private emitFocus(element: Element, type: 'focus' | 'blur', relatedTarget: Element | null) {
    element.dispatchEvent(new FocusEvent(type, {
      composed: true,
      relatedTarget,
    }));
    element.dispatchEvent(new FocusEvent(type === 'focus' ? 'focusin' : 'focusout', {
      bubbles: true,
      composed: true,
      relatedTarget,
    }));
  }
}
