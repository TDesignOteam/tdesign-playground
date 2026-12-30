import { isSyncEvent } from '@playground/common/protocol';
import { MAX_DURATION, missingFiles, Recorder, recordingRequiresPanel, replayTargets } from '@playground/common/record';

import { Playback } from './playback';
import { SyncQueue } from './syncQueue';

import type { MessageBridge } from '@playground/common/bridge';
import type { SyncAction, SyncCommand, VisualCommand } from '@playground/common/protocol';
import type { Recording } from '@playground/common/record';
import type { FailurePhase } from './syncQueue';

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
  revisions: Partial<Record<number, number>>;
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
  private readonly previews: Set<number>;
  private readonly queue: SyncQueue;

  private deadline?: ReturnType<typeof setTimeout>;
  private playback?: Playback;
  private recorder?: Recorder;
  private targets: number[] = [];

  constructor(
    previewIds: number[],
    private state: InteractionState,
    notifyAction: (action: SyncAction) => void,
    private readonly notifyConnectionsChange: (ids: number[], readyIds: number[], primaryId: number) => void,
    private readonly notifyStateChange: (state: InteractionState) => void,
  ) {
    this.previews = new Set(previewIds);
    this.queue = new SyncQueue(
      () => this.followers,
      (targets, command) => {
        // 回放操作由合成事件触发，与同步操作共用画面变更通知
        notifyAction(command.action);
        for (const id of targets) {
          this.send(id, command);
        }
      },
      (id, error, phase) => {
        if (this.state.phase && phase === 'timeout') return this.stopRecording('同步或复现超时，请检查面板');
        if (this.playback) return this.stopRecording(`第 ${this.playback.stepNumber} 步复现失败，请检查示例`);
        if (this.recorder) return this.stopRecording('面板同步失败，请重新录制');

        this.fail(id, error, phase);
      },
      () => {
        if (this.playback) return this.playback.next();
        if (this.state.phase === 'finishing') return this.stopRecording();

        if (this.state.enabled && !this.canSync) this.configureSync();
      },
      targets => targets.forEach(id => this.send(id, 'ping')),
    );
  }

  get busy() {
    // 等待预览或处理同步操作时暂停视觉采样
    return this.state.waiting || this.queue.busy;
  }

  private get canSync() {
    return this.followers.length > 0;
  }

  private get followers() {
    const { enabled, pausedIds, primaryId, waiting } = this.state;

    if (!enabled || waiting || pausedIds.includes(primaryId) || !this.links.get(primaryId)?.ready) {
      return [];
    }
    return [...this.previews].filter(id => id !== primaryId && this.links.get(id)?.ready && !pausedIds.includes(id));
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
    const link = {
      bridge,
      ready: false,
    };

    this.links.set(previewId, link);
    this.refreshConnections();

    bridge.subscribe((data) => {
      if (this.links.get(previewId) !== link) return;

      if (data === 'pong') {
        this.queue.confirmTimeout(previewId);
        return;
      }

      if (!isSyncEvent(data)) return;

      switch (data.type) {
        case 'ready': {
          if (link.ready || this.state.failedIds.includes(previewId)) return;

          link.ready = true;
          this.refreshConnections();
          return;
        }

        case 'pointer':
        case 'action': {
          if (this.state.phase && this.state.phase !== 'recording') return;
          if (this.state.enabled && previewId !== this.state.primaryId) return;
          if (this.recorder && !this.targets.includes(previewId)) return;

          const panelId = this.state.enabled ? undefined : previewId;

          if (data.type === 'pointer') {
            this.recorder?.move(data.x, data.y, performance.now(), panelId);
            this.showPointer(this.followers, data.x, data.y);
            return;
          }

          let mergeDrag = true;

          if (this.recorder) {
            const count = this.recorder.stepCount;
            const appended = this.recorder.append(data.action, performance.now(), panelId);
            mergeDrag = appended && count === this.recorder.stepCount;
          }

          // 触及录制上限的操作仍需同步到跟随面板
          if (!this.queue.enqueue(data.action, mergeDrag)) {
            this.stopRecording('待同步操作过多，录制已中止');
            return this.fail(previewId, new Error('待同步操作过多'), 'capture');
          }

          if (this.recorder?.limitReached) this.stopRecording();
          return;
        }

        case 'sync-error': {
          if (this.recorder && this.targets.includes(previewId)) {
            return this.stopRecording('无法记录该操作，请重试');
          }

          if (previewId !== this.state.primaryId || !this.canSync) return;

          this.fail(previewId, data.error, 'capture', data.event);
          return;
        }

        case 'result': {
          this.queue.acknowledge(previewId, data.id, data.error);
          return;
        }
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
    this.update({
      recording: undefined,
      recordingError: undefined,
    });
  }

  dispose() {
    clearTimeout(this.deadline);
    this.playback?.stop();
    this.queue.clear();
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
    if (this.previews.size <= 1 || !this.previews.has(previewId)) return false;

    if (this.targets.includes(previewId)) this.stopRecording('面板已变更，操作已中止');

    this.links.get(previewId)?.bridge.close();
    this.links.delete(previewId);
    this.previews.delete(previewId);

    const previousPrimaryId = this.state.primaryId;
    const primaryId = this.previews.has(previousPrimaryId) ? previousPrimaryId : [...this.previews][0];
    const pausedIds = this.state.pausedIds.filter(id => id !== previewId);
    const failedIds = this.state.failedIds.filter(id => id !== previewId);

    let { recording, recordingError } = this.state;

    if (recording && recordingRequiresPanel(recording, previewId)) {
      recording = undefined;
      recordingError = undefined;
    } else if (recording?.primaryId === previewId) {
      // 同步录制沿用剩余面板，独立录制保留首步指定的目标
      recording = {
        ...recording,
        primaryId: recording.steps[0].panelId ?? primaryId,
      };
    }

    this.update({
      failedIds,
      pausedIds,
      primaryId,
      recording,
      recordingError,
    });
    // 主面板变更且仍有暂停记录时，重新建立同步
    if (this.state.enabled && primaryId !== previousPrimaryId && pausedIds.length) {
      this.restart();
    } else if (primaryId === previousPrimaryId && this.canSync) {
      // 同步角色未改变，重发配置会中止其余面板正在执行的操作
      this.updateReadiness(failedIds);
      this.queue.remove(previewId);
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

    this.update({
      failedIds: this.state.failedIds.filter(id => !ids.includes(id)),
      pausedIds: [],
      revisions,
    });
    this.refreshConnections();
  }

  send(previewId: number, message: SyncCommand | VisualCommand | 'ping') {
    this.links.get(previewId)?.bridge.send(message);
  }

  setEnabled(enabled: boolean) {
    if (this.state.phase || enabled === this.state.enabled) return;

    this.update({
      enabled,
      pausedIds: [],
    });
    if (enabled) {
      this.restart();
    } else {
      this.refreshConnections();
    }
  }

  setPrimary(previewId: number) {
    if (this.state.phase || !this.previews.has(previewId) || previewId === this.state.primaryId) {
      return;
    }

    const { enabled, pausedIds } = this.state;

    this.update({
      pausedIds: enabled ? pausedIds : [],
      primaryId: previewId,
    });
    if (enabled && pausedIds.length) {
      this.restart();
    } else {
      this.refreshConnections();
    }
  }

  /**
   * 重启目标面板，待全部就绪后开始录制或回放
   */
  startRecording(play = false, current?: Recording | 'capture') {
    if (this.state.phase) return;

    if (current && current !== 'capture') this.update({ recording: current });
    const { recording } = this.state;
    if (play && !recording) return;

    if (play && recording) {
      if (missingFiles(recording)) return;

      this.targets = replayTargets(recording, this.previews);
      const enabled = recording.enabled;
      const primaryId = enabled && this.previews.has(recording.primaryId) ? recording.primaryId : this.state.primaryId;

      this.update({
        enabled,
        primaryId,
      });
    } else {
      // 录制开始后不再接纳迟到的面板，避免用户操作未被记录
      this.targets = this.state.recordableIds;
      if (!this.targets.length || (this.state.enabled && this.targets.length !== this.previews.size)) {
        return;
      }
    }

    if (!current) this.restart(this.targets);
    this.update({
      phase: play ? 'loading' : 'arming',
      recordingError: undefined,
    });
    // 编译和资源加载各自报告失败，整体超时仅兜底未响应的预览
    this.deadline = setTimeout(() => this.stopRecording('预览加载超时，请重试'), 120_000);
    if (current) this.refreshConnections();
  }

  stopRecording(error?: string) {
    if (!this.state.phase) return;

    clearTimeout(this.deadline);
    // 最后一次同步尚未确认时，保留录制器直到队列排空
    if (!error && this.recorder && this.queue.busy) {
      this.update({ phase: 'finishing' });
      return;
    }

    this.playback?.stop();
    this.playback = undefined;
    const limited = this.recorder?.limitReached;
    const steps = this.recorder?.finish();
    const trail = this.recorder?.trail;
    this.recorder = undefined;
    const { enabled, primaryId } = this.state;
    const recording = steps?.length && !error
      ? {
          enabled,
          primaryId: steps[0].panelId ?? primaryId,
          steps,
          ...(trail?.length && { trail }),
        }
      : this.state.recording;

    let recordingError = error;

    if (!error && limited) {
      recordingError = steps?.length ? `到达录制时间上限，已保存前 ${steps.length} 步完整操作` : '到达录制时间上限，未录到完整操作';
    } else if (!error && steps && !steps.length) {
      recordingError = '未录到操作';
    }

    this.update({
      phase: undefined,
      recording,
      recordingError,
    });
    this.refreshConnections();
  }

  private configureSync(playbackCompleted = false) {
    this.queue.clear();
    const syncEnabled = this.canSync;
    const targets = this.targets;

    for (const [previewId, link] of this.links) {
      const targeted = targets.includes(previewId);
      const playing = this.state.phase === 'playing' && targeted;
      const capturing = this.state.phase === 'recording' && targeted && (!this.state.enabled || previewId === this.state.primaryId);
      const command: SyncCommand = {
        enabled: capturing || playing || (syncEnabled && link.ready && !this.state.pausedIds.includes(previewId)),
        playback: playing ? 'playing' : 'idle',
        primary: capturing || (!playing && previewId === this.state.primaryId),
        type: 'sync',
      };
      if (playbackCompleted && targeted) command.playback = 'completed';
      this.send(previewId, command);
    }
  }

  private fail(previewId: number, error: Error, phase: 'capture' | FailurePhase, event?: string) {
    const active = phase === 'capture' ? undefined : this.queue.current;
    const action = active?.action;
    const panelOrder = [...this.previews];

    console.error(`[Playground] 操作同步失败`, error, {
      action: action?.type,
      actionId: active?.id,
      event: action && 'event' in action ? action.event : event,
      failedPanel: panelOrder.indexOf(previewId) + 1,
      phase,
      primaryPanel: panelOrder.indexOf(this.state.primaryId) + 1,
      target: action && 'target' in action ? action.target : undefined,
    });

    const pausedIds = [...this.state.pausedIds, previewId];

    if (previewId === this.state.primaryId) {
      this.update({ pausedIds });
      this.refreshConnections();
      return;
    }

    this.send(previewId, {
      enabled: false,
      playback: 'idle',
      primary: false,
      type: 'sync',
    });
    this.update({ pausedIds });
  }

  private refreshConnections(failedIds = this.state.failedIds, playbackCompleted = false) {
    this.updateReadiness(failedIds);
    const { phase } = this.state;
    const targets = this.targets;
    const ready = targets.every(id => this.links.get(id)?.ready);

    if (phase && targets.some(id => failedIds.includes(id))) {
      return this.stopRecording('预览加载失败，操作已中止');
    }

    if (phase === 'playing' || phase === 'recording' || phase === 'finishing') {
      if (ready) return;
      return this.stopRecording('预览已变更，操作已中止');
    }

    if (phase && ready) {
      clearTimeout(this.deadline);
      if (phase === 'arming') {
        this.recorder = new Recorder(performance.now());
        // 到时按正常结束流程保存，等待已经发出的同步操作确认
        this.deadline = setTimeout(() => {
          this.recorder?.markLimitReached();
          this.stopRecording();
        }, MAX_DURATION);
        this.update({ phase: 'recording' });
      } else {
        this.update({ phase: 'playing' });
      }
    }

    this.configureSync(playbackCompleted);
    if (this.state.phase === 'playing' && this.state.recording) {
      this.playback = new Playback(
        this.state.recording,
        targets,
        (action, ids) => this.queue.dispatch(action, ids),
        (ids, x, y) => this.showPointer(ids, x, y),
        () => {
          this.playback = undefined;
          this.update({ phase: undefined });
          this.refreshConnections(this.state.failedIds, true);
        },
      );
      this.playback.start();
    }
  }

  private showPointer(ids: number[], x: number, y: number) {
    for (const id of ids) {
      this.send(id, {
        type: 'pointer',
        x,
        y,
      });
    }
  }

  private update(patch: Partial<InteractionState>) {
    this.state = {
      ...this.state,
      ...patch,
    };
    this.notifyStateChange(this.state);
  }

  private updateReadiness(failedIds: number[]) {
    // 已失败的预览退出就绪检查，主面板失败时也解除其它面板的等待
    const waiting = this.state.enabled && !failedIds.includes(this.state.primaryId)
      && [...this.previews].some(id => !failedIds.includes(id) && !this.links.get(id)?.ready);

    const phase = this.state.phase;
    const readyIds = [...this.previews].filter(id => this.links.get(id)?.ready);
    this.notifyConnectionsChange([...this.previews], readyIds, this.state.primaryId);
    this.update({
      failedIds,
      recordableIds: phase === 'recording' || phase === 'arming' ? this.targets : readyIds,
      waiting,
    });
  }
}
