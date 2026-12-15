import { isVisualEvent } from '@common/protocol';

import { InteractionController } from './interaction';
import { VisualController } from './visual';

import type { MessageBridge } from '@common/bridge';
import type { InteractionState } from './interaction';
import type { VisualState } from './visual';

export interface ComparisonState extends InteractionState {
  visualDiff: boolean;
  visualResult: VisualState['result'];
}

/**
 * 协调交互同步与视觉比较，并在交互进行时暂停采样
 */
export class ComparisonController {
  private readonly interaction: InteractionController;
  private readonly visual: VisualController;

  constructor(previewIds: number[], state: ComparisonState, update: (patch: Partial<ComparisonState>) => void) {
    this.visual = new VisualController(
      { enabled: state.visualDiff, result: null },
      () => this.interaction.busy,
      next => update({ visualDiff: next.enabled, visualResult: next.result }),
      (id, message) => this.interaction.send(id, message),
    );
    this.interaction = new InteractionController(
      previewIds,
      {
        enabled: state.enabled,
        failedIds: state.failedIds,
        primaryId: state.primaryId,
        reproducible: state.reproducible,
        revision: state.revision,
        pausedIds: state.pausedIds,
        waiting: state.waiting,
      },
      // 滚动会改变布局，通知视觉比较丢弃尚未确认的差异
      action => this.visual.interactionStarted(action.type === 'scroll'),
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
      if (isVisualEvent(message)) this.visual.receive(id, message.id, message.snapshot);
    });

    return () => {
      unsubscribe();
      detach();
    };
  }

  dispose() {
    this.visual.dispose();
    this.interaction.dispose();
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
    this.interaction.reproduce(target);
  }

  restart() {
    this.interaction.restart();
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
}
