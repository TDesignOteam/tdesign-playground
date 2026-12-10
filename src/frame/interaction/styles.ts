const PSEUDO_STATES = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|:(focus-within|focus-visible|focus|hover)(?![\w-])/g;
const HOVER_ATTRIBUTE = 'data-playground-hover';

const extendedSheets = new WeakMap<CSSStyleSheet, number>();
const extendedSelectors = new WeakMap<CSSStyleRule, string>();

function extendSelectors(rules: CSSRuleList) {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule && extendedSelectors.get(rule) !== rule.selectorText) {
      const selector = rule.selectorText.replace(PSEUDO_STATES, (token, state: string | undefined) => (
        state ? `:is(${token},[data-playground-${state}])` : token
      ));
      if (selector !== rule.selectorText) rule.selectorText = selector;
      extendedSelectors.set(rule, rule.selectorText);
    }
    if ('cssRules' in rule && rule.cssRules instanceof CSSRuleList) extendSelectors(rule.cssRules);
  }
}

export function extendInteractionStyles() {
  for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
    try {
      const { cssRules } = sheet;
      if (extendedSheets.get(sheet) === cssRules.length) continue;
      extendSelectors(cssRules);
      extendedSheets.set(sheet, cssRules.length);
    } catch {
      // 部分样式表不允许通过 CSSOM 读取规则
    }
  }
}

export function createHoverMirror() {
  let hovered = new Set<Element>();

  return (element: Element | null) => {
    if (element) extendInteractionStyles();
    const next = new Set<Element>();
    for (let current = element; current; current = current.parentElement) {
      next.add(current);
      if (!hovered.has(current)) current.setAttribute(HOVER_ATTRIBUTE, '');
    }
    for (const current of hovered) {
      if (!next.has(current)) current.removeAttribute(HOVER_ATTRIBUTE);
    }
    hovered = next;
  };
}
