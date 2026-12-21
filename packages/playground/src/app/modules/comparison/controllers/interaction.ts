import { isSyncEvent } from '@common/protocol';
import { MAX_DURATION, MAX_STEPS, Recorder, replayTargets } from '@common/recording';

import type { MessageBridge } from '@common/bridge';
import type { SyncAction, SyncCommand } from '@common/protocol';
import type { Recording } from '@common/recording';

export interface InteractionState {
  enabled: boolean;
  failedIds: number[];
  pausedIds: number[];
  phase?: 'arming' | 'recording' | 'finishing' | 'loading' | 'playing';
  primaryId: number;
  // 空闲时为就绪面板，录制期间固定为开始时的参与面板
  recordableIds: number[];
  recording?: Recording;
  recordingError?: string;
  revisions: Record<number, number>;
  waiting: boolean;
}

interface PreviewLink {
  bridge: MessageBridge;
  ready: boolean;
}

/**
 * 协调面板同步、操作录制与回放，按面板确认顺序推进操作队列
 */
export class InteractionController {
  private readonly links = new Map<number, PreviewLink>();
  private readonly pending: SyncAction[] = [];
  private readonly previews: Set<number>;

  private actionTimer?: ReturnType<typeof setTimeout>;
  private active?: { action: SyncAction; awaiting: Set<number>; id: number };
  private cursor = 0;
  private lastActionId = 0;
  private playbackDue = 0;
  private playbackTimer?: ReturnType<typeof setTimeout>;
  private pointerTimer?: ReturnType<typeof setTimeout>;
  private recorder?: Recorder;
  private targets: number[] = [];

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
    return this.state.waiting || Boolean(this.active || this.pending.length);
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
    const link = { bridge, ready: false };
    this.links.set(previewId, link);
    this.refreshConnections();

    bridge.subscribe((data) => {
      if (this.links.get(previewId) !== link || !isSyncEvent(data)) return;

      switch (data.type) {
        case 'ready':
          if (link.ready || this.state.failedIds.includes(previewId)) return;

          link.ready = true;
          this.refreshConnections();
          return;
        case 'pointer':
        case 'action': {
          if (this.state.phase && this.state.phase !== 'recording') return;
          if (this.state.enabled && previewId !== this.state.primaryId) return;
          if (this.recorder && !this.targets.includes(previewId)) return;

          const panelId = this.state.enabled ? undefined : previewId;

          if (data.type === 'pointer') {
            this.recorder?.move(data.x, data.y, performance.now(), panelId);
            if (this.canSync) this.showPointer(this.followers, data.x, data.y);
            return;
          }

          if (this.recorder && !this.recorder.append(data.action, performance.now(), panelId)) {
            return this.stopRecording('超出录制限制，请分段录制');
          }

          this.enqueueAction(previewId, data.action);
          return;
        }

        case 'sync-error':
          if (this.recorder && this.targets.includes(previewId)) return this.stopRecording('无法记录该操作，请重试');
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
    clearTimeout(this.pointerTimer);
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
    const recording = this.state.recording;

    this.update({
      primaryId,
      pausedIds,
      failedIds,
      enabled: this.state.enabled && this.previews.size > 1,
      // 只迁移同步来源，临时只剩一个面板时仍保留广播语义
      recording: recording?.enabled && recording.primaryId === previewId
        ? { ...recording, primaryId }
        : recording,
    });
    // 主面板变更且仍有暂停记录时，重新建立同步
    if (this.state.enabled && primaryId !== previousPrimaryId && pausedIds.length) {
      this.restart();
    } else {
      this.refreshConnections();
    }
    return true;
  }

  restart(ids = [...this.previews]) {
    this.stopRecording('预览已重置，操作已中止');
    const revisions = { ...this.state.revisions };

    for (const id of ids) {
      this.links.get(id)?.bridge.close();
      this.links.delete(id);
      revisions[id] = (revisions[id] ?? 0) + 1;
    }

    this.update({ revisions, failedIds: this.state.failedIds.filter(id => !ids.includes(id)), pausedIds: [] });
    this.refreshConnections();
  }

  send(previewId: number, message: unknown) {
    this.links.get(previewId)?.bridge.send(message);
  }

  setEnabled(enabled: boolean) {
    if (this.state.phase || enabled === this.state.enabled) return;

    this.update({ enabled, pausedIds: [] });
    if (enabled) {
      this.restart();
    } else {
      this.refreshConnections();
    }
  }

  setPrimary(previewId: number) {
    if (this.state.phase || !this.previews.has(previewId) || previewId === this.state.primaryId) return;

    const { enabled, pausedIds } = this.state;
    this.update({ primaryId: previewId, pausedIds: enabled ? pausedIds : [] });
    if (enabled && pausedIds.length) {
      this.restart();
    } else {
      this.refreshConnections();
    }
  }

  /**
   * 重启目标面板，待全部就绪后开始录制或回放
   */
  startRecording(play = false) {
    const { recording } = this.state;
    if (this.state.phase || (play && !recording)) return;

    if (play && recording) {
      this.targets = replayTargets(recording, this.previews);
      if (this.targets.some(id => !this.previews.has(id))) {
        return this.update({ recordingError: '录制面板已删除，请重新录制' });
      }

      const enabled = recording.enabled && this.previews.size > 1;
      const primaryId = enabled && this.previews.has(recording.primaryId) ? recording.primaryId : this.state.primaryId;
      this.update({ enabled, primaryId });
    } else {
      // 录制开始后不再接纳迟到的面板，避免用户操作未被记录
      this.targets = this.state.recordableIds;
      if (!this.targets.length || (this.state.enabled && this.targets.length !== this.previews.size)) return;
    }

    this.cursor = 0;
    this.restart(this.targets);
    this.update({ phase: play ? 'loading' : 'arming', recordingError: undefined });
    // 编译和资源加载各自报告失败，整体超时仅兜底未响应的预览
    this.playbackTimer = setTimeout(() => this.stopRecording('预览加载超时，请重试'), 120_000);
  }

  stopRecording(error?: string) {
    if (!this.state.phase) return;

    // 最后一次同步尚未确认时，保留录制器直到队列排空
    if (!error && this.recorder && this.active) {
      this.update({ phase: 'finishing' });
      return;
    }

    clearTimeout(this.playbackTimer);
    clearTimeout(this.pointerTimer);
    this.pointerTimer = undefined;
    const steps = this.recorder?.finish();
    const trail = this.recorder?.trail;
    this.recorder = undefined;
    const { enabled, primaryId } = this.state;
    const recording = steps?.length && !error
      ? { enabled, primaryId: steps[0].panelId ?? primaryId, steps, ...(trail?.length && { trail }) }
      : this.state.recording;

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
    if (this.state.phase === 'finishing' && !this.pending.length) return this.stopRecording();

    this.advance();
  }

  private configureSync(playbackCompleted = false) {
    this.clearPending();
    const syncEnabled = this.canSync;
    const targets = this.targets;

    for (const [previewId, link] of this.links) {
      const targeted = targets.includes(previewId);
      const playing = this.state.phase === 'playing' && targeted;
      const capturing = this.state.phase === 'recording' && targeted && (!this.state.enabled || previewId === this.state.primaryId);
      const command: SyncCommand = {
        type: 'sync',
        enabled: capturing || playing || (syncEnabled && link.ready && !this.state.pausedIds.includes(previewId)),
        primary: capturing || (!playing && previewId === this.state.primaryId),
        playback: playing ? 'playing' : 'idle',
      };
      if (playbackCompleted && targeted) command.playback = 'completed';
      this.send(previewId, command);
    }
  }

  private dispatch(action: SyncAction, followers: number[]) {
    // 回放派发的合成事件不会触发沙盒的可信输入监听，与同步操作共用失效通知。
    this.notifyAction(action);
    const id = ++this.lastActionId;
    this.active = { id, action, awaiting: new Set(followers) };
    // 跟随面板超时未回报时暂停该面板，并继续后续操作
    this.actionTimer = setTimeout(() => {
      if (this.state.phase) return this.stopRecording('同步或复现超时，请检查面板');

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
    if (!this.recorder && action.type === 'drag' && this.pending[lastIndex]?.type === 'drag') {
      this.pending[lastIndex] = action;
    } else {
      // 跟随面板未及时确认时暂停同步，避免积压或丢弃操作后继续回放
      if (this.pending.length >= MAX_STEPS) {
        this.stopRecording('待同步操作过多，录制已中止');
        return this.fail(previewId, new Error('待同步操作过多'), 'capture');
      }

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

    this.send(previewId, { type: 'sync', enabled: false, primary: false, playback: 'idle' });
    this.update({ pausedIds });
  }

  private playNext() {
    const recording = this.state.recording;
    if (!recording) return;

    const step = recording.steps[this.cursor];

    if (!step) {
      if (this.pointerTimer !== undefined) return;

      this.playbackTimer = setTimeout(() => {
        this.update({ phase: undefined });
        this.refreshConnections(this.state.failedIds, true);
      }, 480);
      return;
    }

    // 以上一步的计划时间为基准，避免把每次面板确认的耗时累加到录制间隔
    this.playbackDue += step.delay;
    this.playbackTimer = setTimeout(() => {
      this.cursor++;
      const targets = recording.enabled ? this.targets : [step.panelId ?? recording.primaryId];
      this.dispatch(step.action, targets);
    }, Math.max(0, Math.ceil(this.playbackDue - performance.now())));
  }

  // 蓝点共享操作的起始时钟，但不等待面板确认。最后一段移动结束后才收起提示。
  private playPointer(recording: Recording, start: number) {
    const { trail } = recording;
    if (!trail?.length) return;

    let index = 0;
    let due = start + trail[0][0];
    const move = () => {
      const now = performance.now();

      // 后台标签页恢复时直接显示最新位置，避免集中补发过期点。
      while (index + 1 < trail.length && due + trail[index + 1][0] <= now) {
        due += trail[++index][0];
      }

      const [, x, y, panelId] = trail[index++];
      this.showPointer(recording.enabled ? this.targets : [panelId ?? recording.primaryId], x, y);
      if (index === trail.length) {
        this.pointerTimer = undefined;
        if (!this.active && this.cursor === recording.steps.length) this.playNext();
        return;
      }

      due += trail[index][0];
      this.pointerTimer = setTimeout(move, Math.max(0, Math.ceil(due - now)));
    };

    this.pointerTimer = setTimeout(move, Math.max(0, Math.ceil(due - performance.now())));
  }

  private receiveResult(previewId: number, id: number, error?: Error) {
    if (this.active?.id !== id) return;
    if (!this.active.awaiting.delete(previewId)) return;
    if (error && this.state.phase === 'playing') return this.stopRecording(`第 ${this.cursor} 步复现失败，请检查示例`);
    if (error && this.recorder) return this.stopRecording('面板同步失败，请重新录制');

    if (error) this.fail(previewId, error, 'replay');
    if (this.active.awaiting.size === 0) this.completeAction();
  }

  private refreshConnections(failedIds = this.state.failedIds, playbackCompleted = false) {
    // 已失败的预览退出就绪检查，主面板失败时也解除其它面板的等待
    const waiting = this.state.enabled && !failedIds.includes(this.state.primaryId)
      && [...this.previews].some(id => !failedIds.includes(id) && !this.links.get(id)?.ready);

    const targets = this.targets;
    const phase = this.state.phase;

    const readyIds = [...this.links].filter(([, link]) => link.ready).map(([id]) => id);
    this.notifyConnectionsChange([...this.previews], readyIds, this.state.primaryId);
    this.update({ failedIds, waiting, recordableIds: phase === 'recording' || phase === 'arming' ? targets : readyIds });
    const ready = targets.every(id => this.links.get(id)?.ready);
    if (phase && targets.some(id => failedIds.includes(id))) return this.stopRecording('预览加载失败，操作已中止');

    if (phase === 'playing' || phase === 'recording' || phase === 'finishing') {
      if (ready) return;
      return this.stopRecording('预览已变更，操作已中止');
    }

    if (phase && ready) {
      clearTimeout(this.playbackTimer);
      if (phase === 'arming') {
        this.recorder = new Recorder(performance.now());
        // 到时按正常结束流程保存，等待已经发出的同步操作确认
        this.playbackTimer = setTimeout(() => this.stopRecording(), MAX_DURATION);
      } else {
        this.playbackDue = performance.now();
      }

      this.update({ phase: phase === 'arming' ? 'recording' : 'playing' });
    }

    this.configureSync(playbackCompleted);
    if (this.state.phase === 'playing' && this.state.recording) {
      // 同一时刻先派发悬停操作，让蓝点使用当前元素的坐标系。
      const start = this.playbackDue;
      this.playNext();
      this.playPointer(this.state.recording, start);
    }
  }

  private showPointer(ids: number[], x: number, y: number) {
    for (const id of ids) {
      this.send(id, { type: 'pointer', x, y });
    }
  }

  private update(patch: Partial<InteractionState>) {
    this.state = { ...this.state, ...patch };
    this.notifyStateChange(this.state);
  }
}
