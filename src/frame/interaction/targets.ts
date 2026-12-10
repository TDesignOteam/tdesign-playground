import { CHECK_INPUT_SELECTOR, STABLE_ANCHOR_FIELDS } from '../../common/dom';

import type { AnchorField, ElementAnchor, ElementStep, SyncTarget } from '../../common/protocol';

type Editable = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLElement;

const PRIVATE_INPUT_SELECTOR = 'input:is([type="file"],[type="password"])';
const BUTTON_INPUT_SELECTOR = 'input:is([type="button"],[type="submit"],[type="reset"],[type="image"],[type="hidden"])';
const INTERACTIVE_CONTENT_SELECTOR = 'a[href],audio[controls],button,details,embed,iframe,img[usemap],input:not([type="hidden"]),select,textarea,video[controls]';

const SEMANTIC_FIELDS = ['label', 'name', 'placeholder', 'id', 'text'] as const;
const SEMANTIC_CONTROL_SELECTOR = 'button,a,summary,input,textarea,select,[contenteditable],label,.t-select__wrap';
const FADING_POPUP_SELECTOR = '.t-popup--animation-leave,.t-popup--animation-leave-active,.t-popup--animation-leave-to';

function normalize(text: string | null | undefined) {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

function isAvailable(element: Element) {
  if (element.closest(`[hidden],${FADING_POPUP_SELECTOR}`)) return false;
  if (element instanceof HTMLInputElement && element.matches(CHECK_INPUT_SELECTOR)) {
    if (Array.from(element.labels ?? []).some(isAvailable)) return true;
  }
  const style = getComputedStyle(element);
  return style.visibility === 'visible' && (element.getClientRects().length > 0 || style.display === 'contents');
}

function includes(root: Element, element: Element, scope: SyncTarget['scope']) {
  if (scope === 'demo') return element !== root && root.contains(element);
  return document.body !== element && document.body.contains(element) && !root.contains(element)
    && !element.closest('playground-visual-diff,script,style');
}

function labelText(label: HTMLLabelElement) {
  const copy = label.cloneNode(true) as HTMLLabelElement;
  copy.querySelectorAll('input,select,textarea').forEach(element => element.remove());
  return copy.textContent;
}

function anchorValue(element: Element, field: AnchorField) {
  if (field === 'label') {
    const fieldControl = element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement || element instanceof HTMLButtonElement;
    const labels = fieldControl ? Array.from(element.labels ?? []).map(labelText).join(' ') : '';
    const formLabel = element.matches('input,select,textarea,.t-select__wrap')
      ? element.closest('.t-form__item')?.querySelector('.t-form__label')?.textContent
      : undefined;
    return normalize(labels) || normalize(formLabel);
  }
  if (field === 'text') {
    if (element instanceof HTMLElement && element.isContentEditable) return '';
    return normalize(element.textContent) || normalize(element.getAttribute('title'));
  }
  const value = element.getAttribute(field) ?? '';
  if (field === 'id' && /^(?::|_r_)/.test(value)) return '';
  return value;
}

function matchesFor(root: Element, scope: SyncTarget['scope'], anchor: Pick<ElementAnchor, 'tag' | 'by' | 'value'>) {
  const searchRoot = scope === 'demo' ? root : document.body;
  return Array.from(searchRoot.getElementsByTagName(anchor.tag)).filter(element => (
    includes(root, element, scope) && anchorValue(element, anchor.by) === anchor.value && isAvailable(element)
  ));
}

function pathFrom(base: Element, element: Element): ElementStep[] {
  const steps: ElementStep[] = [];
  for (let current = element; current !== base && current.parentElement; current = current.parentElement) {
    const tag = current.localName;
    const siblings = Array.from(current.parentElement.children).filter(child => child.localName === tag);
    steps.push({ tag, index: siblings.indexOf(current), count: siblings.length });
  }
  return steps.reverse();
}

function toAnchor(root: Element, scope: SyncTarget['scope'], element: Element, by: AnchorField): ElementAnchor | undefined {
  const value = anchorValue(element, by);
  if (!value || value.length > 300) return;
  const key = { tag: element.localName, by, value };
  const matches = matchesFor(root, scope, key);
  const index = matches.indexOf(element);
  if (index >= 0) return { ...key, index, count: matches.length };
}

export function captureTarget(root: Element, element: Element, { anchorText = true } = {}): SyncTarget | undefined {
  const scope = root.contains(element) ? 'demo' : 'portal';
  if (!includes(root, element, scope) || !isAvailable(element)) return;
  const base = scope === 'demo' ? root : document.body;
  let repeated: { anchor: ElementAnchor; element: Element } | undefined;

  for (let current: Element | null = element; current && current !== base; current = current.parentElement) {
    for (const by of STABLE_ANCHOR_FIELDS) {
      const anchor = toAnchor(root, scope, current, by);
      if (anchor?.count === 1) return { scope, anchor, path: pathFrom(current, element) };
      if (anchor && !repeated) repeated = { element: current, anchor };
    }
  }

  const semantic = element.closest(SEMANTIC_CONTROL_SELECTOR);
  for (const current of new Set([semantic, element])) {
    if (!current || !includes(root, current, scope)) continue;
    for (const by of SEMANTIC_FIELDS) {
      if (by === 'text' && !anchorText) continue;
      const anchor = toAnchor(root, scope, current, by);
      if (anchor?.count === 1) return { scope, anchor, path: pathFrom(current, element) };
      if (anchor && !repeated) repeated = { element: current, anchor };
    }
  }

  if (repeated && anchorText) {
    // 同名控件优先使用容器文本定位，避免按列表顺序选择其它记录
    const candidates = matchesFor(root, scope, repeated.anchor);
    for (let current = (semantic ?? element).parentElement; current && current !== base; current = current.parentElement) {
      if (candidates.filter(candidate => current?.contains(candidate)).length > 1) break;
      const anchor = toAnchor(root, scope, current, 'text');
      if (anchor?.count === 1) return { scope, anchor, path: pathFrom(current, element) };
    }
  }
  if (repeated) return { scope, anchor: repeated.anchor, path: pathFrom(repeated.element, element) };
  return { scope, path: pathFrom(base, element) };
}

export function resolveTarget(root: Element, target: SyncTarget): Element | undefined {
  let current = target.scope === 'demo' ? root : document.body;
  if (target.anchor) {
    if (target.anchor.count !== 1) return;
    const matches = matchesFor(root, target.scope, target.anchor);
    if (matches.length !== 1) return;
    current = matches[0];
  }
  for (const step of target.path) {
    const matches = Array.from(current.children).filter(child => child.localName === step.tag);
    if (matches.length !== step.count) return;
    current = matches[step.index];
  }
  if (includes(root, current, target.scope) && isAvailable(current)) return current;
}

export function editableFrom(element: Element): Editable | undefined {
  if (element instanceof HTMLInputElement) {
    if (!element.matches(`${PRIVATE_INPUT_SELECTOR},${BUTTON_INPUT_SELECTOR}`)) return element;
    return;
  }
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return element;
  if (!(element instanceof HTMLElement) || !element.isContentEditable) return;
  let host = element;
  while (host.parentElement?.isContentEditable) host = host.parentElement;
  return host;
}

export function dragScale(element: Element) {
  // 滑块以轨道比例计算值，普通拖动保留 CSS 像素距离
  const bounds = element.closest('.t-slider')?.getBoundingClientRect();
  return { width: bounds?.width || 1, height: bounds?.height || 1 };
}

export function labelControlFor(element: Element) {
  const label = element.closest('label');
  if (!label || label.contains(element.closest(INTERACTIVE_CONTENT_SELECTOR))) return null;
  return label.control;
}
