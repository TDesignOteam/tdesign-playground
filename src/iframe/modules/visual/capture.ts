import { CHECK_INPUT_SELECTOR, STABLE_ANCHOR_FIELDS } from '../../../common/dom';
import { MAX_VISUAL_NODES } from '../../../common/protocol';
import { canvasOffset, followsCanvas } from '../canvas';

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
const MAX_SCANNED_ELEMENTS = 6000;
const ANCHOR_ATTRIBUTES = [...STABLE_ANCHOR_FIELDS, 'id'];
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
    if (element.matches(CHECK_INPUT_SELECTOR)) return [element.type, element.checked, element.indeterminate, element.disabled];

    const value = element.type === 'password' || element.type === 'file' ? '' : element.value;
    return [element.type, value, value ? '' : element.placeholder, element.disabled];
  }

  if (element instanceof HTMLTextAreaElement) return [element.value, element.value ? '' : element.placeholder, element.disabled];
  if (element instanceof HTMLSelectElement) return [Array.from(element.selectedOptions, option => option.label), element.disabled];
  if (element instanceof HTMLImageElement) return [element.currentSrc || element.src, element.alt];
  if (element instanceof SVGElement) return SVG_GEOMETRY_ATTRIBUTES.map(attribute => element.getAttribute(attribute));
  return [];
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
  const hovered = Array.from(document.querySelectorAll(':hover')).at(-1);
  const focused = document.querySelector(':focus,[data-playground-focus]');
  const hoverRegion = hovered?.closest(INTERACTIVE_CONTROL_SELECTOR) ?? hovered;
  if (hoverRegion) regions.add(hoverRegion);
  if (focused) regions.add(focused.closest(INTERACTIVE_CONTROL_SELECTOR) ?? focused);
  if (typeof CSSTransition !== 'undefined') {
    for (const animation of document.getAnimations()) {
      if (animation instanceof CSSTransition && animation.playState === 'running'
        && animation.effect instanceof KeyframeEffect && animation.effect.target) {
        regions.add(animation.effect.target);
      }
    }
  }

  for (const element of regions) {
    // 预览空白区域的悬停不应暂停整个示例的差异比较
    if (element === root || element === document.body || element === document.documentElement) {
      regions.delete(element);
      continue;
    }

    for (let parent = element.parentElement; parent && parent !== root && parent !== document.body; parent = parent.parentElement) {
      ancestors.add(parent);
    }
  }
  return { regions, ancestors };
}

export function capture(root: Element, canvas: HTMLElement) {
  const snapshot: VisualSnapshot = { width: document.documentElement.clientWidth, nodes: [], limited: false };
  const elements: Element[] = [];
  const { regions, ancestors } = interactionRegions(root);
  const offset = canvasOffset(canvas);
  const scopes = [
    { name: 'demo', children: Array.from(root.children), offset },
    { name: 'portal', children: Array.from(document.body.children).filter(element => element !== canvas && !element.matches(SKIPPED_ELEMENTS_SELECTOR)), offset: 0 },
  ];
  let scanned = 0;

  function visitChildren(children: Element[], parent: string, scope: string, counts: Map<string, number>, depth: number, offset: number, inRegion = false) {
    const indexes = new Map<string, number>();

    for (const element of children) {
      if (++scanned > MAX_SCANNED_ELEMENTS || elements.length >= MAX_VISUAL_NODES || depth > 40) {
        snapshot.limited = true;
        return;
      }

      if (element.matches(SKIPPED_ELEMENTS_SELECTOR)) continue;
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
      if (style.display === 'none' || style.opacity === '0' || style.contentVisibility === 'hidden') continue;
      const insideRegion = inRegion || regions.has(element);
      // 抵消预览画布的偏移，比较示例自身的坐标
      const nodeOffset = offset && followsCanvas(element, style.position, canvas) ? offset : 0;
      const rect = element.getBoundingClientRect();

      if (style.visibility === 'visible' && rect.width > 0 && rect.height > 0) {
        const text = Array.from(element.childNodes, node => node.nodeType === Node.TEXT_NODE ? node.textContent : '')
          .join('').replace(/\s+/g, ' ').trim().slice(0, 4000);
        const before = generatedContent(element, '::before');
        const after = generatedContent(element, '::after');
        const painted = (style.backgroundColor !== 'rgba(0, 0, 0, 0)' || style.backgroundImage !== 'none'
          || Number.parseFloat(style.borderTopWidth) > 0 || Number.parseFloat(style.borderRightWidth) > 0
          || Number.parseFloat(style.borderBottomWidth) > 0 || Number.parseFloat(style.borderLeftWidth) > 0
          || style.boxShadow !== 'none' || style.outlineStyle !== 'none');
        const visual = element.matches(VISUAL_ELEMENTS_SELECTOR) || element.hasAttribute('contenteditable');

        if (text || painted || visual || before || after) {
          const appearance = fingerprint([
            before,
            after,
            ...PAINT_PROPERTIES.map(name => style[name]),
            ...(element instanceof SVGElement ? SVG_PROPERTIES.map(name => style[name]) : []),
            ...(text || visual ? TEXT_PROPERTIES.map(name => style[name]) : []),
          ]);

          snapshot.nodes.push({
            key,
            content: text || visual ? fingerprint([text, ...fieldAppearance(element)]) : null,
            appearance,
            box: [rect.left + scrollX - nodeOffset, rect.top + scrollY, rect.width, rect.height],
            interacting: insideRegion || ancestors.has(element),
          });
          elements.push(element);
        }
      }

      if (element.childElementCount) visitChildren(Array.from(element.children), key, scope, counts, depth + 1, nodeOffset, insideRegion);
    }
  }

  for (const { name, children, offset } of scopes) {
    const counts = new Map<string, number>();
    let candidates = 0;

    for (const child of children) {
      const walker = document.createTreeWalker(child, NodeFilter.SHOW_ELEMENT);

      for (let node: Node | null = child; node && candidates < MAX_SCANNED_ELEMENTS; node = walker.nextNode()) {
        candidates++;
        const id = anchor(node as Element);
        if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
      }

      if (candidates === MAX_SCANNED_ELEMENTS) break;
    }

    visitChildren(children, name, name, counts, 0, offset);
  }
  return { snapshot, elements };
}
