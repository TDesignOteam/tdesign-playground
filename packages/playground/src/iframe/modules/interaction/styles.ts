const PSEUDO_STATES = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|:(focus-within|focus-visible|focus|hover)(?![\w-])/g;

export const mirroredClasses = {
  focus: 'playground-mirror-focus',
  'focus-visible': 'playground-mirror-focus-visible',
  'focus-within': 'playground-mirror-focus-within',
  hover: 'playground-mirror-hover',
};

const mirrorClassNames = new Set(Object.values(mirroredClasses));

export function exampleClassNames(value: string) {
  return value.split(/[\t\n\f\r ]+/).filter(name => name && !mirrorClassNames.has(name));
}

class InteractionStyles {
  private readonly extendedSelectors = new WeakMap<CSSStyleRule, string>();
  private readonly extendedSheets = new WeakMap<CSSStyleSheet, number>();

  extend() {
    for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
      try {
        const { cssRules } = sheet;
        if (this.extendedSheets.get(sheet) === cssRules.length) continue;
        this.extendSelectors(cssRules);
        this.extendedSheets.set(sheet, cssRules.length);
      } catch {
        // 部分样式表不允许通过 CSSOM 读取规则
      }
    }
  }

  private extendSelectors(rules: CSSRuleList) {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule && this.extendedSelectors.get(rule) !== rule.selectorText) {
        const selector = rule.selectorText.replace(PSEUDO_STATES, (token, state: keyof typeof mirroredClasses | undefined) => (
          state ? `:is(${token},.${mirroredClasses[state]})` : token
        ));
        if (selector !== rule.selectorText) rule.selectorText = selector;
        this.extendedSelectors.set(rule, rule.selectorText);
      }

      if ('cssRules' in rule && rule.cssRules instanceof CSSRuleList) {
        this.extendSelectors(rule.cssRules);
      }
    }
  }
}

export const interactionStyles = new InteractionStyles();

export class HoverMirror {
  private hovered = new Set<Element>();

  apply(element: Element | null) {
    if (element) interactionStyles.extend();
    const next = new Set<Element>();

    for (let current = element; current; current = current.parentElement) {
      next.add(current);
      if (!this.hovered.has(current)) current.classList.add(mirroredClasses.hover);
    }

    for (const current of this.hovered) {
      if (!next.has(current)) current.classList.remove(mirroredClasses.hover);
    }

    this.hovered = next;
  }
}
