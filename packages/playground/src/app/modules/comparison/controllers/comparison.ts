import { isVisualEvent } from '@common/protocol';

import { InteractionController } from './interaction';
import { VisualController } from './visual';

import type { MessageBridge } from '@common/bridge';
import type { InteractionState } from './interaction';
import type { VisualState } from './visual';

export interface ComparisonState extends InteractionState {
  visualDiff: boolean;
  visualResult: VisualState['result'];
  visualStatus: string;
}

/**
 * 协调交互同步与视觉比较，并在交互进行时暂停采样
 */
export class ComparisonController {
  private readonly interaction: InteractionController;
  private readonly visual: VisualController;

  constructor(previewIds: number[], state: ComparisonState, update: (patch: Partial<ComparisonState>) => void) {
    this.visual = new VisualController(
      { enabled: state.visualDiff, result: null, status: state.visualStatus },
      () => this.interaction.busy,
      next => update({ visualDiff: next.enabled, visualResult: next.result, visualStatus: next.status }),
      (id, message) => this.interaction.send(id, message),
    );
    this.interaction = new InteractionController(
      previewIds,
      {
        recording: state.recording,
        enabled: state.enabled,
        failedIds: state.failedIds,
        primaryId: state.primaryId,
        reproducible: state.reproducible,
        revision: state.revision,
        pausedIds: state.pausedIds,
        waiting: state.waiting,
      },
      (action) => {
        if (action.type !== 'hover' && action.type !== 'selection' && action.type !== 'scroll') this.visual.compare();
      },
      (ids, readyIds, primaryId) => this.visual.setConnections(ids, readyIds, primaryId),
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
      if (message.type === 'visual-dirty' && this.interaction.syncing) return;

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
    this.visual.compare();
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

  previewFailed(id: number) {
    this.interaction.previewFailed(id);
  }

  previewLoading(id: number) {
    this.interaction.previewLoading(id);
  }

  removePreview(id: number) {
    return this.interaction.removePreview(id);
  }

  reproduce(target: number) {
    this.interaction.reproduce(target, () => this.visual.begin(target));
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

  startRecording() {
    this.interaction.startRecording();
  }

  stopRecording() {
    this.interaction.stopRecording();
  }
}
