import { isVisualEvent } from '../../common/protocol';
import { InteractionController } from './interaction';
import { VisualController } from './visual';

import type { MessageBridge } from '../../common/bridge';
import type { InteractionState } from './interaction';
import type { VisualState } from './visual';

export interface ComparisonState extends InteractionState {
  visualDiff: boolean;
  visualResult: VisualState['result'];
}

export function createComparison(
  previewIds: number[],
  state: ComparisonState,
  update: (patch: Partial<ComparisonState>) => void,
) {
  const visual = new VisualController(
    { enabled: state.visualDiff, result: null },
    () => interaction.busy,
    next => update({ visualDiff: next.enabled, visualResult: next.result }),
    (id, message) => interaction.send(id, message),
  );
  const interaction = new InteractionController(
    previewIds,
    { enabled: state.enabled, primaryId: state.primaryId, error: state.error, paused: state.paused, revision: state.revision, waiting: state.waiting },
    action => visual.interactionStarted(action.type === 'scroll'),
    (ids, readyIds, primaryId) => visual.setConnections(ids, readyIds, primaryId),
    update,
  );
  return {
    addPreview: (id: number) => interaction.addPreview(id),
    removePreview: (id: number) => interaction.removePreview(id),
    setEnabled: (enabled: boolean) => interaction.setEnabled(enabled),
    restart: () => interaction.restart(),
    setPrimary: (id: number) => interaction.setPrimary(id),
    setVisualDiff: (enabled: boolean) => visual.setEnabled(enabled),
    previewFailed: (id: number) => interaction.previewFailed(id),
    attach(id: number, bridge: MessageBridge) {
      const detach = interaction.attach(id, bridge);
      const unsubscribe = bridge.subscribe((message) => {
        if (isVisualEvent(message)) visual.receive(id, message.id, message.snapshot);
      });
      return () => {
        unsubscribe();
        detach();
      };
    },
    dispose() {
      visual.dispose();
      interaction.dispose();
    },
  };
}
