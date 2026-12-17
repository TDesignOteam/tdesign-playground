import { isSyncEvent } from '@common/protocol';
import { Recorder } from '@common/recording';

import type { MessageBridge } from '@common/bridge';
import type { SyncAction, SyncCommand } from '@common/protocol';
import type { Step } from '@common/recording';

export interface InteractionState {
  enabled: boolean;
  failedIds: number[];
  pausedIds: number[];
  phase?: 'arming' | 'recording' | 'loading' | 'playing';
  primaryId: number;
  recording?: Step[];
  recordingError?: string;
  reproducible: boolean;
  revision: number;
  waiting: boolean;
}

interface PreviewLink {
  bridge: MessageBridge;
  ready: boolean;
  reproducible: boolean;
}

/**
 * 按序把主面板操作回放到跟随面板
 */
export class InteractionController {
  private readonly links = new Map<number, PreviewLink>();
  private readonly pending: SyncAction[] = [];
  private readonly previews: Set<number>;

  private actionTimer?: ReturnType<typeof setTimeout>;
  private active?: { action: SyncAction; awaiting: Set<number>; id: number };
  private cursor = 0;
  private lastActionId = 0;
  private playbackTimer?: ReturnType<typeof setTimeout>;
  private recorder?: Recorder;

  constructor(
    previewIds: number[],
    private state: InteractionState,
    private readonly notifyAction: (action: SyncAction) => void,
    private readonly notifyConnectionsChange: (ids: number[], readyIds: number[], primaryId: number) => void,
    private readonly notifyStateChange: (state: InteractionState) => void,
  ) {
    this.previews = new Set(previewIds);
  }

  get busy() {
    // 等待预览或处理同步操作时暂停视觉采样
    return this.state.phase === 'playing' || this.state.waiting || Boolean(this.active || this.pending.length);
  }

  get syncing() {
    return this.canSync;
  }

  private get canSync() {
    const { enabled, primaryId, pausedIds, waiting } = this.state;

    return enabled && !waiting && !pausedIds.includes(primaryId) && this.links.get(primaryId)?.ready === true
      && this.followers.length > 0;
  }

  private get followers() {
    return [...this.previews].filter(id => id !== this.state.primaryId && this.links.get(id)?.ready && !this.state.pausedIds.includes(id));
  }

  addPreview(previewId: number) {
    this.stopRecording('面板已变更，操作已中止');
    if (this.previews.has(previewId)) return;

    this.previews.add(previewId);
    if (this.state.enabled) {
      this.restart();
    } else {
      this.refreshConnections();
    }
  }

  attach(previewId: number, bridge: MessageBridge) {
    // 已移除的面板不再接入同步通道
    if (!this.previews.has(previewId)) {
      bridge.close();
      return () => {};
    }

    this.links.get(previewId)?.bridge.close();
    const link = { bridge, ready: false, reproducible: false };
    this.links.set(previewId, link);
    this.refreshConnections();

    bridge.subscribe((data) => {
      if (this.links.get(previewId) !== link || !isSyncEvent(data)) return;

      switch (data.type) {
        case 'ready':
          if (this.state.failedIds.includes(previewId)) return;

          link.ready = true;
          link.reproducible = data.reproducible;
          this.refreshConnections();
          return;
        case 'action':
          if (this.recorder && previewId === this.state.primaryId) {
            if (!this.recorder.append(data.action, performance.now())) this.stopRecording('超出录制限制，请分段录制');
            return;
          }

          this.enqueueAction(previewId, data.action);
          return;
        case 'sync-error':
          if (this.recorder && previewId === this.state.primaryId) return this.stopRecording('无法记录该操作，请重试');
          if (previewId !== this.state.primaryId || !this.canSync) return;

          this.fail(previewId, data.error, 'capture', data.event);
          return;
        case 'result':
          this.receiveResult(previewId, data.id, data.error);
          return;
      }
    });

    return () => {
      bridge.close();
      if (this.links.get(previewId) !== link) return;

      this.links.delete(previewId);
      this.refreshConnections();
    };
  }

  clearRecording() {
    this.update({ recording: undefined, recordingError: undefined });
  }

  dispose() {
    clearTimeout(this.playbackTimer);
    this.clearPending();
    for (const { bridge } of this.links.values()) {
      bridge.close();
    }

    this.links.clear();
  }

  previewFailed(previewId: number) {
    if (!this.previews.has(previewId) || this.state.failedIds.includes(previewId)) return;

    const link = this.links.get(previewId);
    if (link) link.ready = false;
    this.refreshConnections([...this.state.failedIds, previewId]);
  }

  previewLoading(previewId: number) {
    const { failedIds } = this.state;
    if (!failedIds.includes(previewId)) return;

    this.refreshConnections(failedIds.filter(id => id !== previewId));
  }

  removePreview(previewId: number) {
    this.stopRecording('面板已变更，操作已中止');
    if (this.previews.size <= 1 || !this.previews.has(previewId)) return false;

    this.links.get(previewId)?.bridge.close();
    this.links.delete(previewId);
    this.previews.delete(previewId);
    const previousPrimaryId = this.state.primaryId;
    const primaryId = this.previews.has(previousPrimaryId) ? previousPrimaryId : [...this.previews][0];
    const pausedIds = this.state.pausedIds.filter(id => id !== previewId);
    const failedIds = this.state.failedIds.filter(id => id !== previewId);
    this.update({ primaryId, pausedIds, failedIds });
    // 主面板变更且仍有暂停记录时，重新建立同步
    if (this.state.enabled && primaryId !== previousPrimaryId && pausedIds.length) {
      this.restart();
    } else {
      this.refreshConnections();
    }
    return true;
  }

  reproduce(target: number, begin: () => number) {
    if (!this.state.reproducible || (target !== 0 && !this.previews.has(target))) return;

    // 关闭事件镜像后再分别触发示例，避免一步被重复执行
    this.setEnabled(false);
    const command: SyncCommand = { type: 'reproduce', id: begin() };

    for (const id of this.previews) {
      if (target === 0 || target === id) this.send(id, command);
    }
  }

  restart() {
    this.stopRecording('预览已重置，操作已中止');
    // 关闭现有通道并递增修订号，使预览按新修订重新挂载
    for (const { bridge } of this.links.values()) {
      bridge.close();
    }

    this.links.clear();
    this.update({ revision: this.state.revision + 1, failedIds: [], pausedIds: [] });
    this.refreshConnections();
  }

  send(previewId: number, message: unknown) {
    this.links.get(previewId)?.bridge.send(message);
  }

  setEnabled(enabled: boolean) {
    if (enabled === this.state.enabled) return;

    this.update({ enabled, pausedIds: [] });
    if (enabled) {
      this.restart();
    } else {
      this.refreshConnections();
    }
  }

  setPrimary(previewId: number) {
    if (!this.previews.has(previewId) || previewId === this.state.primaryId) return;

    const { enabled, pausedIds } = this.state;
    this.update({ primaryId: previewId, pausedIds: enabled ? pausedIds : [] });
    if (enabled && pausedIds.length) {
      this.restart();
    } else {
      this.refreshConnections();
    }
  }

  startRecording(play = false) {
    if (this.state.phase || (play && !this.state.recording?.length)) return;

    this.setEnabled(false);
    this.cursor = 0;
    this.restart();
    this.update({ phase: play ? 'loading' : 'arming', recordingError: undefined });
    this.playbackTimer = setTimeout(() => this.stopRecording('预览加载超时，请重试'), 15000);
  }

  stopRecording(error?: string) {
    if (!this.state.phase) return;

    clearTimeout(this.playbackTimer);
    const steps = this.recorder?.finish();
    this.recorder = undefined;
    const recording = steps?.length && !error ? steps : this.state.recording;
    this.update({ recording, phase: undefined, recordingError: error ?? (steps && !steps.length ? '未录到操作' : undefined) });
    this.refreshConnections();
  }

  private advance() {
    if (!this.state.enabled || this.active) return;

    const followers = this.followers;

    if (!followers.length) {
      this.configureSync();
      return;
    }

    const action = this.pending.shift();
    if (!action) return;

    this.notifyAction(action);
    this.dispatch(action, followers);
  }

  private clearPending() {
    clearTimeout(this.actionTimer);
    this.active = undefined;
    this.pending.length = 0;
  }

  private completeAction() {
    clearTimeout(this.actionTimer);
    this.active = undefined;
    if (this.state.phase === 'playing') return this.playNext();

    this.advance();
  }

  private configureSync() {
    this.clearPending();
    const enabled = this.canSync;

    for (const [previewId, link] of this.links) {
      const playback = this.state.phase === 'playing';
      const capturing = this.state.phase === 'recording' && previewId === this.state.primaryId;
      const command: SyncCommand = {
        type: 'sync',
        enabled: capturing || playback || (enabled && link.ready && !this.state.pausedIds.includes(previewId)),
        primary: !playback && previewId === this.state.primaryId,
        playback,
      };

      this.send(previewId, command);
    }
  }

  private dispatch(action: SyncAction, followers: number[]) {
    const id = ++this.lastActionId;
    this.active = { id, action, awaiting: new Set(followers) };
    // 跟随面板超时未回报时暂停该面板，并继续后续操作
    this.actionTimer = setTimeout(() => {
      if (this.state.phase === 'playing') return this.stopRecording('复现超时，请检查面板');

      for (const previewId of this.active?.awaiting ?? []) {
        this.fail(previewId, new Error('跟随面板在 7 秒内未返回操作结果'), 'timeout');
      }

      this.completeAction();
    }, 7000);
    for (const previewId of followers) {
      this.send(previewId, { type: 'apply', id, action });
    }
  }

  private enqueueAction(previewId: number, action: SyncAction) {
    if (previewId !== this.state.primaryId || !this.canSync) return;

    const lastIndex = this.pending.length - 1;

    // 连续拖动只保留最新位置，避免队列堆积
    if (action.type === 'drag' && this.pending[lastIndex]?.type === 'drag') {
      this.pending[lastIndex] = action;
    } else {
      this.pending.push(action);
    }

    this.advance();
  }

  private fail(previewId: number, error: Error, phase: 'capture' | 'replay' | 'timeout', event?: string) {
    const active = phase === 'capture' ? undefined : this.active;
    const action = active?.action;
    const panelOrder = [...this.previews];

    console.error(`[Playground] 操作同步失败`, error, {
      phase,
      primaryPanel: panelOrder.indexOf(this.state.primaryId) + 1,
      failedPanel: panelOrder.indexOf(previewId) + 1,
      actionId: active?.id,
      action: action?.type,
      event: action && 'event' in action ? action.event : event,
      target: action && 'target' in action ? action.target : undefined,
    });

    const pausedIds = [...this.state.pausedIds, previewId];

    if (previewId === this.state.primaryId) {
      this.update({ pausedIds });
      this.refreshConnections();
      return;
    }

    this.send(previewId, { type: 'sync', enabled: false, primary: false });
    this.update({ pausedIds });
  }

  private playNext() {
    const step = this.state.recording?.[this.cursor++];

    if (!step) {
      this.playbackTimer = setTimeout(() => this.stopRecording(), 480);
      return;
    }

    this.playbackTimer = setTimeout(() => {
      this.dispatch(step.action, [...this.previews]);
    }, step.delay);
  }

  private receiveResult(previewId: number, id: number, error?: Error) {
    if (this.active?.id !== id) return;
    if (!this.active.awaiting.delete(previewId)) return;
    if (error && this.state.phase === 'playing') return this.stopRecording(`第 ${this.cursor} 步复现失败，请检查示例`);

    if (error) this.fail(previewId, error, 'replay');
    if (this.active.awaiting.size === 0) this.completeAction();
  }

  private refreshConnections(failedIds = this.state.failedIds) {
    // 已失败的预览退出就绪检查，主面板失败时也解除其它面板的等待
    const waiting = this.state.enabled && !failedIds.includes(this.state.primaryId)
      && [...this.previews].some(id => !failedIds.includes(id) && !this.links.get(id)?.ready);

    const reproducible = [...this.previews].every((id) => {
      const link = this.links.get(id);
      return link?.ready && link.reproducible;
    });

    const phase = this.state.phase;
    this.update({ failedIds, waiting, reproducible });
    if (phase === 'playing' || phase === 'recording' || (phase && failedIds.length)) {
      return this.stopRecording('预览已变更，操作已中止');
    }

    if (phase && [...this.previews].every(id => this.links.get(id)?.ready)) {
      clearTimeout(this.playbackTimer);
      if (phase === 'arming') this.recorder = new Recorder();
      this.update({ phase: phase === 'arming' ? 'recording' : 'playing' });
    }

    this.configureSync();
    if (this.state.phase === 'playing') this.playNext();
    this.notifyConnectionsChange([...this.previews], [...this.links].filter(([, link]) => link.ready).map(([id]) => id), this.state.primaryId);
  }

  private update(patch: Partial<InteractionState>) {
    this.state = { ...this.state, ...patch };
    this.notifyStateChange(this.state);
  }
}
