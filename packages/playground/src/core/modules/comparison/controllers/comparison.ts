import { isVisualEvent } from '@playground/common/protocol';

import { InteractionController } from './interaction';
import { VisualController } from './visual';

import type { MessageBridge } from '@playground/common/bridge';
import type { Recording } from '@playground/common/record';
import type { InteractionState, PreviewFailure } from './interaction';
import type { VisualState } from './visual';

export interface ComparisonState extends InteractionState {
  visualDiff: VisualState['enabled'];
  visualResult: VisualState['result'];
  visualStatus: VisualState['status'];
}

/**
 * 协调交互同步与视觉比较，并在交互进行时暂停采样
 */
export class ComparisonController {
  private readonly interaction: InteractionController;
  private readonly visual: VisualController;

  constructor(previewIds: number[], state: ComparisonState, update: (patch: Partial<ComparisonState>) => void) {
    const { visualDiff, visualResult, visualStatus, ...interaction } = state;

    this.visual = new VisualController(
      {
        enabled: visualDiff,
        result: visualResult,
        status: visualStatus,
      },
      () => this.interaction.busy,
      next => update({
        visualDiff: next.enabled,
        visualResult: next.result,
        visualStatus: next.status,
      }),
      (id, message) => this.interaction.send(id, message),
    );
    this.interaction = new InteractionController(
      previewIds,
      interaction,
      (action) => {
        // 空白鼠标事件仍会同步，示例实际变更时由预览发出采样通知
        if ((action.type === 'mouse' || action.type === 'click') && action.target === 'background') {
          return;
        }

        if (!['hover', 'focus', 'selection', 'scroll'].includes(action.type)) this.visual.edited();
      },
      (...args) => this.visual.setConnections(...args),
      update,
    );
  }

  addPreview(id: number) {
    this.interaction.addPreview(id);
  }

  attach(id: number, bridge: MessageBridge) {
    const detach = this.interaction.attach(id, bridge);
    const unsubscribe = bridge.subscribe((message) => {
      if (!isVisualEvent(message)) return;

      this.visual.receive(id, message);
    });

    return () => {
      unsubscribe();
      detach();
    };
  }

  clearRecording() {
    this.interaction.clearRecording();
  }

  compare() {
    return this.visual.compare();
  }

  dispose() {
    this.visual.dispose();
    this.interaction.dispose();
  }

  hoverDifference(index: number) {
    this.visual.hover(index);
  }

  playRecording() {
    this.interaction.startRecording(true);
  }

  previewFailed(id: number, reason: PreviewFailure) {
    this.interaction.previewFailed(id, reason);
  }

  previewLoading(id: number) {
    this.interaction.previewLoading(id);
  }

  removePreview(id: number) {
    return this.interaction.removePreview(id);
  }

  replayCurrent(recording: Recording) {
    return this.interaction.replayCurrent(recording);
  }

  restart() {
    this.interaction.restart();
  }

  selectDifference(index: number) {
    this.visual.select(index);
  }

  setEnabled(enabled: boolean) {
    this.interaction.setEnabled(enabled);
  }

  setPrimary(id: number) {
    this.interaction.setPrimary(id);
  }

  setVisualDiff(enabled: boolean) {
    this.visual.setEnabled(enabled);
  }

  startCapture(id: number) {
    this.interaction.startCapture(id);
  }

  startRecording() {
    this.interaction.startRecording();
  }

  stopCapture() {
    return this.interaction.stopCapture();
  }

  stopRecording() {
    this.interaction.stopRecording();
  }
}
