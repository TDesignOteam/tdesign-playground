export const MAX_VISUAL_NODES = 800;

/**
 * 记录可见节点参与对比所需的结构、内容和布局信息
 */
export interface VisualNode {
  // 计算样式指纹
  appearance: number;
  box: [x: number, y: number, width: number, height: number];
  // 内容指纹，纯容器节点为空
  content: number | null;
  // 是否脱离正常文档流
  detached?: boolean;
  detail?: {
    markup: string;
    selector: string;
    styles: [string, string][];
    text: string;
  };
  interacting: boolean;
  key: string;
}

export interface VisualSnapshot {
  // 本轮采集是否因达到上限而截断
  limited: boolean;
  nodes: VisualNode[];
  width: number;
}

export interface VisualMark {
  active: boolean;
  gap?: 'above' | 'below' | 'inside';
  index: number;
  text?: {
    ranges: [number, number][];
    value: string;
  };
}

interface VisualSampleCommand {
  id: number;
  type: 'visual-sample';
}

interface VisualHighlightCommand {
  focus?: number;
  id: number;
  marks: VisualMark[];
  side: 'before' | 'after';
  type: 'visual-highlight';
  watch?: boolean;
}

export type VisualCommand = VisualHighlightCommand | VisualSampleCommand;

interface VisualDirtyEvent {
  type: 'visual-dirty';
}

interface VisualSnapshotEvent {
  id: number;
  snapshot: VisualSnapshot | null;
  type: 'visual-snapshot';
}

export type VisualEvent = VisualDirtyEvent | VisualSnapshotEvent;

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
    if ('watch' in value && (value.id !== 0 || typeof value.watch !== 'boolean')) return false;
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
  return Boolean(value.type === 'visual-snapshot'
    && 'id' in value && Number.isSafeInteger(value.id) && 'snapshot' in value
    && (value.snapshot === null || isVisualSnapshot(value.snapshot)));
}
