import { isVisualEvent } from '../../../../common/protocol';
import { InteractionController } from './interaction';
import { VisualController } from './visual';

import type { MessageBridge } from '../../../../common/bridge';
import type { InteractionState } from './interaction';
import type { VisualState } from './visual';

export interface ComparisonState extends InteractionState {
  visualDiff: boolean;
  visualResult: VisualState['result'];
}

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
        error: state.error,
        pauseReasons: state.pauseReasons,
        primaryId: state.primaryId,
        revision: state.revision,
        waiting: state.waiting,
      },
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

  removePreview(id: number) {
    return this.interaction.removePreview(id);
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
