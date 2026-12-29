import { CHECK_INPUT_SELECTOR, SYNC_ID_ATTRIBUTE } from '../../../common/dom';
import { MAX_VISUAL_NODES } from '../../../common/protocol';
import { canvasOffset, createScanBudget, followsCanvas, MAX_SCANNED_ELEMENTS } from '../canvas';
import { exampleClassNames, mirroredClasses } from '../interaction/styles';
import { isSensitive, privateValues } from '../privacy';

import type { VisualSnapshot } from '../../../common/protocol';

const SKIPPED_ELEMENTS_SELECTOR = 'style,script,template,playground-visual-diff';
const VISUAL_ELEMENTS_SELECTOR = 'input,select,textarea,button,img,video,canvas,svg,path,circle,rect,line,ellipse,polyline,polygon,use,iframe';
const SVG_GEOMETRY_ATTRIBUTES = ['d', 'points', 'viewBox', 'href', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry'];
const PAINT_PROPERTIES = [
  'backgroundColor',
  'backgroundImage',
  'borderTop',
  'borderRight',
  'borderBottom',
  'borderLeft',
  'borderRadius',
  'boxShadow',
  'outline',
  'opacity',
  'filter',
  'clipPath',
] as const;
const TEXT_PROPERTIES = ['color', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textDecorationLine', 'textAlign', 'whiteSpace'] as const;
const SVG_PROPERTIES = ['fill', 'fillOpacity', 'stroke', 'strokeWidth', 'strokeOpacity'] as const;
const ANCHOR_ATTRIBUTES = [SYNC_ID_ATTRIBUTE, 'id', 'data-row-key'];
const INTERACTIVE_CONTROL_SELECTOR = 'button,input,select,textarea,a[href],summary,label,[contenteditable]';

function anchor(element: Element) {
  for (const attribute of ANCHOR_ATTRIBUTES) {
    const value = element.getAttribute(attribute);

    if (value && value.length <= 200 && (attribute !== 'id' || !/^(?::|_r_)/.test(value))) {
      return JSON.stringify([attribute, value]);
    }
  }
}

function fieldAppearance(element: Element) {
  if (element instanceof HTMLInputElement) {
    if (element.matches(CHECK_INPUT_SELECTOR)) {
      return [element.type, element.checked, element.indeterminate, element.disabled];
    }

    const value = element.type === 'password' || element.type === 'file' ? '' : element.value;
    return [element.type, value, value ? '' : element.placeholder, element.disabled];
  }

  if (element instanceof HTMLTextAreaElement) {
    return [element.value, element.value ? '' : element.placeholder, element.disabled];
  }

  if (element instanceof HTMLSelectElement) {
    return [Array.from(element.selectedOptions, option => option.label), element.disabled];
  }

  if (element instanceof HTMLImageElement) return [element.currentSrc || element.src, element.alt];

  if (element instanceof SVGElement) {
    return SVG_GEOMETRY_ATTRIBUTES.map(attribute => element.getAttribute(attribute));
  }
  return [];
}

// 只提供可见内容和控件状态，不复制完整 DOM、输入值或资源地址
function describe(element: Element, text: string) {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const state = [element.type, element.disabled ? '禁用' : '可用'];

    if (element.matches(CHECK_INPUT_SELECTOR)) {
      state.push(element.matches(':checked') ? '已选中' : '未选中');
    } else if (!element.matches('[type=password],[type=file]')) {
      state.push(element.value ? '已填写' : element.placeholder || '空');
    }
    return state.join(' · ');
  }

  if (element instanceof HTMLSelectElement) return `选中索引 ${element.selectedIndex}`;
  if (element.closest('[contenteditable]')) return '可编辑内容';
  return text;
}

// 仅展示允许的属性，计算样式单独列出，避免将样式表规则误写为内联样式
function markup(element: Element, text: string, classes: string[]) {
  const tag = element.localName;
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const shorten = (value: string) => value.length > 140 ? `${value.slice(0, 139)}…` : value;
  let html = `<${tag}`;
  if (classes.length) html += ` class="${escape(shorten(classes.join(' ')))}"`;

  for (const name of ['type', 'role', 'disabled', 'aria-invalid']) {
    const value = element.getAttribute(name);
    if (value !== null) html += ` ${name}="${escape(shorten(value))}"`;
  }

  if (element.hasAttribute('style') && (element instanceof HTMLElement || element instanceof SVGElement)) {
    const inline = Array.from(element.style).flatMap((name) => {
      if (name.startsWith('--') || name === 'content') return [];

      const value = element.style.getPropertyValue(name);
      return /url\(|image-set\(/i.test(value) ? [] : [`${name}: ${value}`];
    }).join('; ');
    if (inline) html += ` style="${escape(shorten(inline))}"`;
  }

  html += '>';
  if (!element.matches('input,img,br,hr,area,base,col,embed,link,meta,param,source,track,wbr')) {
    const masked = element.closest('[contenteditable],textarea,select');
    const content = masked ? '…' : escape(shorten(text));
    html += `${content}${element.childElementCount && !masked ? '…' : ''}</${tag}>`;
  }
  return html.length > 1200 ? `${html.slice(0, 1199)}…` : html;
}

function selector(element: Element, token?: string) {
  const row = element.closest('tr');
  const cell = element.closest('td,th');
  const path = [];

  if (row === element) {
    return `${row.parentElement?.localName} tr:nth-child(${row.sectionRowIndex + 1})`;
  }

  if (row) path.push(`tr:nth-child(${row.sectionRowIndex + 1})`);
  if (cell instanceof HTMLTableCellElement && element !== cell) {
    path.push(`${cell.localName}:nth-child(${cell.cellIndex + 1})`);
  }

  path.push(element.localName + (token ? `.${CSS.escape(token)}` : ''));
  return path.join(' ');
}

function fingerprint(values: unknown[]) {
  const text = JSON.stringify(values);
  let hash = 2166136261;

  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function generatedContent(element: Element, pseudo: string) {
  const style = getComputedStyle(element, pseudo);

  return style.content === 'none' || style.content === 'normal'
    ? null
    : [
        style.content,
        style.display,
        style.width,
        style.height,
        ...PAINT_PROPERTIES.map(name => style[name]),
        ...TEXT_PROPERTIES.map(name => style[name]),
      ];
}

function interactionRegions(root: Element) {
  const regions = new Set<Element>();
  const ancestors = new Set<Element>();
  const transitions: CSSTransition[] = [];

  const hovered = Array.from(document.querySelectorAll(':hover')).at(-1);
  const focused = document.querySelector(`:focus,.${mirroredClasses.focus}`);
  const hoverRegion = hovered?.closest(INTERACTIVE_CONTROL_SELECTOR) ?? hovered;
  if (hoverRegion) regions.add(hoverRegion);
  if (focused) regions.add(focused.closest(INTERACTIVE_CONTROL_SELECTOR) ?? focused);

  if (typeof CSSTransition !== 'undefined') {
    for (const animation of document.getAnimations()) {
      if (animation instanceof CSSTransition && animation.playState === 'running'
        && animation.effect instanceof KeyframeEffect && animation.effect.target
        && (document.body.contains(animation.effect.target) || animation.effect.target === document.documentElement)) {
        regions.add(animation.effect.target);
        transitions.push(animation);
      }
    }
  }

  for (const element of regions) {
    // 预览空白区域的悬停不应暂停整个示例的差异比较
    if (element.contains(root)) {
      regions.delete(element);
      continue;
    }

    for (let parent = element.parentElement; parent && parent !== root && parent !== document.body; parent = parent.parentElement) {
      ancestors.add(parent);
    }
  }
  return {
    ancestors,
    hoverRegion: hoverRegion && regions.has(hoverRegion) ? hoverRegion : undefined,
    regions,
    transitions,
  };
}

/**
 * 采集示例与独立弹层的可见节点，按快照顺序保留沙盒内的元素引用
 */
export function capture(root: Element, canvas: HTMLElement) {
  const snapshot: VisualSnapshot = {
    limited: false,
    nodes: [],
    width: document.documentElement.clientWidth,
  };
  const elements: Element[] = [];

  const { ancestors, hoverRegion, regions, transitions } = interactionRegions(root);

  const offset = canvasOffset(canvas);
  const scopes = [
    {
      children: root.children,
      name: 'demo',
      offset,
    },
    {
      children: document.body.children,
      name: 'portal',
      offset: 0,
    },
  ];

  const containsPrivate = privateValues();
  const visit = createScanBudget(150);

  function visitChildren(children: HTMLCollection, parent: string, scope: string, counts: Map<string, number>, depth: number, offset: number, inRegion = false) {
    const indexes = new Map<string, number>();

    for (const element of children) {
      if (element === canvas) continue;
      if (!visit(depth) || elements.length >= MAX_VISUAL_NODES) {
        snapshot.limited = true;
        return;
      }

      if (element.matches(SKIPPED_ELEMENTS_SELECTOR) || isSensitive(element)) continue;
      if ([...ANCHOR_ATTRIBUTES, 'class', 'role', 'aria-invalid', 'placeholder'].some(name => containsPrivate(element.getAttribute(name) ?? ''))) {
        continue;
      }

      const tag = element.localName;
      const index = indexes.get(tag) ?? 0;
      indexes.set(tag, index + 1);
      const id = anchor(element);
      const key = id && counts.get(id) === 1 ? `${scope}:${id}` : `${parent}/${tag}:${index}`;

      if (key.length > 1024) {
        snapshot.limited = true;
        continue;
      }

      const style = getComputedStyle(element);

      if (style.display === 'none' || style.opacity === '0' || style.contentVisibility === 'hidden') {
        continue;
      }

      const insideRegion = inRegion || regions.has(element);
      // 抵消预览画布的偏移，比较示例自身的坐标
      const nodeOffset = offset && followsCanvas(element, style.position, canvas) ? offset : 0;
      const rect = element.getBoundingClientRect();

      if (style.visibility === 'visible' && rect.width > 0 && rect.height > 0) {
        if (element.childNodes.length > MAX_SCANNED_ELEMENTS) {
          snapshot.limited = true;
          return;
        }

        let direct = '';

        for (const node of element.childNodes) {
          if (node.nodeType === Node.TEXT_NODE) direct += node.textContent;
        }

        const text = containsPrivate(direct) ? '已隐藏' : direct.replace(/\s+/g, ' ').trim().slice(0, 4000);
        const before = generatedContent(element, '::before');
        const after = generatedContent(element, '::after');

        const painted = (style.backgroundColor !== 'rgba(0, 0, 0, 0)' || style.backgroundImage !== 'none'
          || Number.parseFloat(style.borderTopWidth) > 0 || Number.parseFloat(style.borderRightWidth) > 0
          || Number.parseFloat(style.borderBottomWidth) > 0 || Number.parseFloat(style.borderLeftWidth) > 0
          || style.boxShadow !== 'none' || style.outlineStyle !== 'none');
        const visual = element.matches(VISUAL_ELEMENTS_SELECTOR) || element.hasAttribute('contenteditable');

        if (text || painted || visual || before || after) {
          const properties = [
            ...PAINT_PROPERTIES,
            ...(element instanceof SVGElement ? SVG_PROPERTIES : []),
            ...(text || visual ? TEXT_PROPERTIES : []),
          ];
          const styles = properties.map((name): [string, string] => [name, style[name]]);
          const appearance = fingerprint([before, after, ...styles.map(pair => pair[1])]);

          const classes = exampleClassNames(element.getAttribute('class') ?? '');
          const detail = {
            markup: markup(element, text, classes),
            selector: selector(element, classes[0]).slice(0, 180),
            styles: styles.map(([name, value]): [string, string] => [name, /url\(/i.test(value) ? '资源地址已隐藏' : value.slice(0, 120)]),
            text: describe(element, text).slice(0, 180),
          };

          snapshot.nodes.push({
            appearance,
            box: [rect.left + scrollX - nodeOffset, rect.top + scrollY, rect.width, rect.height],
            content: text || visual ? fingerprint([text, ...fieldAppearance(element)]) : null,
            detached: ['absolute', 'fixed', 'sticky'].includes(style.position),
            detail,
            interacting: insideRegion || ancestors.has(element),
            key,
          });
          elements.push(element);
        }
      }

      if (element.childElementCount) {
        visitChildren(element.children, key, scope, counts, depth + 1, nodeOffset, insideRegion);
      }

      if (snapshot.limited) return;
    }
  }

  for (const { children, name, offset } of scopes) {
    const counts = new Map<string, number>();
    let candidates = 0;

    for (const child of children) {
      if (child === canvas || child.matches(SKIPPED_ELEMENTS_SELECTOR)) continue;
      const walker = document.createTreeWalker(child, NodeFilter.SHOW_ELEMENT);

      for (let node: Node | null = child; node && candidates < MAX_SCANNED_ELEMENTS; node = walker.nextNode()) {
        candidates++;
        const id = anchor(node as Element);
        if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
      }

      if (candidates === MAX_SCANNED_ELEMENTS) break;
    }

    visitChildren(children, name, name, counts, 0, offset);
    if (snapshot.limited) break;
  }
  return {
    elements,
    hoverRegion,
    snapshot,
    transitions,
  };
}
