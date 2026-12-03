const FOCUS_ATTRIBUTE = 'data-playground-focus';
const FOCUS_WITHIN_ATTRIBUTE = 'data-playground-focus-within';
const FOCUS_VISIBLE_ATTRIBUTE = 'data-playground-focus-visible';
const FOCUS_TOKENS = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|:(focus-within|focus-visible|focus)(?![\w-])/g;

const updatedSelectors = new WeakMap<CSSStyleRule, string>();

function extendSelectors(rules: CSSRuleList) {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule && updatedSelectors.get(rule) !== rule.selectorText) {
      const selector = rule.selectorText.replace(FOCUS_TOKENS, (token, state: string | undefined) => (
        state ? `:is(${token},[data-playground-${state}])` : token
      ));
      if (selector !== rule.selectorText) rule.selectorText = selector;
      updatedSelectors.set(rule, rule.selectorText);
    }
    if ('cssRules' in rule && rule.cssRules instanceof CSSRuleList) extendSelectors(rule.cssRules);
  }
}

function extendFocusStyles() {
  for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
    try {
      extendSelectors(sheet.cssRules);
    } catch {
      // 部分样式表不允许通过 CSSOM 读取规则
    }
  }
}

function emitFocus(element: Element, type: 'focus' | 'blur', relatedTarget: Element | null) {
  element.dispatchEvent(new FocusEvent(type, { relatedTarget, composed: true }));
  element.dispatchEvent(new FocusEvent(type === 'focus' ? 'focusin' : 'focusout', { relatedTarget, bubbles: true, composed: true }));
}

export function createFocusMirror() {
  let active: Element | null = null;
  let ancestors: Element[] = [];

  // 跟随面板使用镜像焦点，避免键盘输入离开主面板
  return (next: Element | null, visible = false) => {
    if (next) extendFocusStyles();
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
