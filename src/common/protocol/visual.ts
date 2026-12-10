export const MAX_VISUAL_NODES = 800;

export interface VisualNode {
  appearance: number;
  box: number[];
  content: number | null;
  interacting: boolean;
  key: string;
}

export interface VisualSnapshot {
  limited: boolean;
  nodes: VisualNode[];
  width: number;
}

export type VisualCommand =
  | { id: number; type: 'visual-sample' }
  | { id: number; marks: number[]; type: 'visual-highlight' };

export interface VisualEvent {
  id: number;
  snapshot: VisualSnapshot | null;
  type: 'visual-snapshot';
}

function isVisualSnapshot(value: unknown): value is VisualSnapshot {
  if (!value || typeof value !== 'object' || !('width' in value) || !Number.isFinite(value.width)
    || !('limited' in value) || typeof value.limited !== 'boolean'
    || !('nodes' in value) || !Array.isArray(value.nodes) || value.nodes.length > MAX_VISUAL_NODES) return false;
  return Array.from(value.nodes).every((node: VisualNode | null | undefined) => node
    && typeof node.key === 'string' && node.key.length <= 1024 && Number.isSafeInteger(node.appearance)
    && (node.content === null || Number.isSafeInteger(node.content)) && typeof node.interacting === 'boolean'
    && Array.isArray(node.box) && node.box.length === 4 && Array.from(node.box).every(Number.isFinite));
}

function isVisualMarkIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MAX_VISUAL_NODES;
}

export function isVisualCommand(value: unknown): value is VisualCommand {
  if (!value || typeof value !== 'object' || !('type' in value)
    || !('id' in value) || !Number.isSafeInteger(value.id)) return false;
  if (value.type === 'visual-sample') return true;

  if (value.type === 'visual-highlight') {
    if (!('marks' in value) || !Array.isArray(value.marks)) return false;
    if (value.marks.length > MAX_VISUAL_NODES) return false;
    return value.marks.every(isVisualMarkIndex);
  }
  return false;
}

export function isVisualEvent(value: unknown): value is VisualEvent {
  return Boolean(value && typeof value === 'object' && 'type' in value && value.type === 'visual-snapshot'
    && 'id' in value && Number.isSafeInteger(value.id) && 'snapshot' in value
    && (value.snapshot === null || isVisualSnapshot(value.snapshot)));
}
