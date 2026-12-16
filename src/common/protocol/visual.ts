export const MAX_VISUAL_NODES = 800;

export interface VisualNode {
  appearance: number;
  box: number[];
  content: number | null;
  detached?: boolean;
  detail?: { markup: string; selector: string; styles: [string, string][]; text: string };
  interacting: boolean;
  key: string;
  observation?: { label: string; value: string };
}

export interface VisualSnapshot {
  limited: boolean;
  nodes: VisualNode[];
  width: number;
}

export interface VisualMark {
  active: boolean;
  gap?: 'above' | 'below' | 'inside';
  index: number;
  text?: { ranges: [number, number][]; value: string };
}

export type VisualCommand =
  | { id: number; type: 'visual-sample' }
  | { focus?: number; id: number; marks: VisualMark[]; side: 'before' | 'after'; type: 'visual-highlight' };

export type VisualEvent =
  | { type: 'visual-dirty' }
  | { id: number; state: 'done' | 'error' | 'manual'; type: 'reproduced' }
  | {
    id: number;
    snapshot: VisualSnapshot | null;
    type: 'visual-snapshot';
  };

function isVisualSnapshot(value: unknown): value is VisualSnapshot {
  if (!value || typeof value !== 'object' || !('width' in value) || !Number.isFinite(value.width)
    || !('limited' in value) || typeof value.limited !== 'boolean'
    || !('nodes' in value) || !Array.isArray(value.nodes) || value.nodes.length > MAX_VISUAL_NODES) return false;
  return Array.from(value.nodes).every((node: VisualNode | null | undefined) => node
    && (node.detached === undefined || typeof node.detached === 'boolean')
    && (node.detail === undefined || (node.detail && typeof node.detail.selector === 'string' && node.detail.selector.length <= 180
      && typeof node.detail.markup === 'string' && node.detail.markup.length <= 1200
      && typeof node.detail.text === 'string' && node.detail.text.length <= 180
      && Array.isArray(node.detail.styles) && node.detail.styles.length <= 32
      && Array.from(node.detail.styles).every(pair => Array.isArray(pair) && pair.length === 2
        && Array.from(pair).every(item => typeof item === 'string' && item.length <= 120))))
      && (node.observation === undefined || (node.observation && typeof node.observation.label === 'string'
        && node.observation.label.length <= 80 && typeof node.observation.value === 'string' && node.observation.value.length <= 512))
      && typeof node.key === 'string' && node.key.length <= 1024 && Number.isSafeInteger(node.appearance)
      && (node.content === null || Number.isSafeInteger(node.content)) && typeof node.interacting === 'boolean'
      && Array.isArray(node.box) && node.box.length === 4 && Array.from(node.box).every(Number.isFinite));
}

function validText(text: VisualMark['text']) {
  return text === undefined || Boolean(text && typeof text.value === 'string' && text.value.length <= 512
    && Array.isArray(text.ranges) && text.ranges.length <= 32 && Array.from(text.ranges).every(pair => Array.isArray(pair)
      && pair.length === 2 && Number.isInteger(pair[0]) && Number.isInteger(pair[1])
      && pair[0] >= 0 && pair[0] < pair[1] && pair[1] <= text.value.length));
}

function isVisualMarkIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MAX_VISUAL_NODES;
}

export function isVisualCommand(value: unknown): value is VisualCommand {
  if (!value || typeof value !== 'object' || !('type' in value)
    || !('id' in value) || !Number.isSafeInteger(value.id)) return false;
  if (value.type === 'visual-sample') return true;

  if (value.type === 'visual-highlight') {
    if (!('side' in value) || (value.side !== 'before' && value.side !== 'after')) return false;
    if (!('marks' in value) || !Array.isArray(value.marks)) return false;
    if (value.marks.length > MAX_VISUAL_NODES) return false;
    return (!('focus' in value) || value.focus === undefined || isVisualMarkIndex(value.focus))
      && value.marks.every(mark => mark && typeof mark.active === 'boolean' && (mark.gap === undefined || ['above', 'below', 'inside'].includes(mark.gap))
        && validText(mark.text) && isVisualMarkIndex(mark.index));
  }
  return false;
}

export function isVisualEvent(value: unknown): value is VisualEvent {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  if (value.type === 'visual-dirty') return true;

  if (value.type === 'reproduced') {
    return 'id' in value && Number.isSafeInteger(value.id) && 'state' in value
      && (value.state === 'done' || value.state === 'error' || value.state === 'manual');
  }
  return Boolean(value.type === 'visual-snapshot'
    && 'id' in value && Number.isSafeInteger(value.id) && 'snapshot' in value
    && (value.snapshot === null || isVisualSnapshot(value.snapshot)));
}
