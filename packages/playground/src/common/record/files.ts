import { isSyncTarget } from '@playground/common/protocol';

import type { SyncAction, SyncTarget } from '@playground/common/protocol';
import type { Recording } from './recorder';

interface RecordedFiles {
  extensions: string[];
  target: SyncTarget;
  type: 'files';
}

interface MissingFiles {
  actions: RecordedFiles[];
  counts: Map<string, number>;
  total: number;
}

export type RecordedAction = Exclude<SyncAction, { type: 'files' }> | RecordedFiles;

// 文件仅随当前录制步骤保留在内存中，不参与分享序列化
const selections = new WeakMap<RecordedFiles, FileList>();
const extensionPattern = /^\.[a-z0-9]{1,16}$/;

function extension(file: File) {
  const dot = file.name.lastIndexOf('.');
  const suffix = dot > 0 ? file.name.slice(dot).toLowerCase() : '';
  return extensionPattern.test(suffix) ? suffix : '';
}

export function isRecordedFiles(value: unknown): value is RecordedFiles {
  return value !== null && typeof value === 'object' && 'type' in value && value.type === 'files'
    && 'target' in value && isSyncTarget(value.target) && !('files' in value)
    && 'extensions' in value && Array.isArray(value.extensions)
    && value.extensions.every(item => typeof item === 'string' && (!item || extensionPattern.test(item)));
}

export function recordAction(action: SyncAction): RecordedAction {
  if (action.type !== 'files') return action;

  const selection: RecordedFiles = {
    extensions: Array.from(action.files, extension),
    target: action.target,
    type: 'files',
  };

  selections.set(selection, action.files);
  return selection;
}

export function missingFiles(recording: Recording): MissingFiles | undefined {
  const actions: RecordedFiles[] = [];
  const counts = new Map<string, number>();
  let total = 0;

  for (const { action } of recording.steps) {
    if (action.type !== 'files' || !action.extensions.length || selections.has(action)) continue;

    actions.push(action);
    total += action.extensions.length;
    for (const key of action.extensions) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  if (total) {
    return {
      actions,
      counts,
      total,
    };
  }
}

/**
 * 按录制时的扩展名和选择顺序为各步骤分配文件，全部匹配后再保存
 */
export function supplyFiles({ actions, counts, total }: MissingFiles, files: FileList) {
  if (total !== files.length) return false;

  // 优先满足有明确扩展名的步骤，剩余文件按选择顺序用于类型未知的步骤
  const remaining = new Map(counts);
  const groups = Map.groupBy(files, (file) => {
    const key = extension(file);
    const count = remaining.get(key);
    if (!count) return '';

    remaining.set(key, count - 1);
    return key;
  });

  const lists: FileList[] = [];

  for (const { extensions } of actions) {
    const transfer = new DataTransfer();

    for (const key of extensions) {
      const file = groups.get(key)?.shift();
      if (!file) return false;

      transfer.items.add(file);
    }

    lists.push(transfer.files);
  }

  actions.forEach((action, index) => selections.set(action, lists[index]));
  return true;
}

export function playbackAction(action: RecordedAction): SyncAction {
  if (action.type !== 'files') return action;

  // 开始复现前已补齐非空选择，空列表用于还原清空操作
  const files = action.extensions.length ? selections.get(action)! : new DataTransfer().files;

  return {
    files,
    target: action.target,
    type: 'files',
  };
}
