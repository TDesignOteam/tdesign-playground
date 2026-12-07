import { useEffect, useRef, useState } from 'react';
import { MessagePlugin } from 'tdesign-react';

import { isVisualEvent } from '../../common/protocol';
import { InteractionController, VisualController } from '../controllers';

import type { MessageBridge } from '../../common/bridge';
import type { InteractionState, VisualState } from '../controllers';

export interface ComparisonState extends InteractionState {
  visualDiff: boolean;
  visualResult: VisualState['result'];
}

export function useComparison(previewIds: number[], initial: Partial<ComparisonState> = {}) {
  const [state, setState] = useState<ComparisonState>(() => ({
    enabled: true,
    primaryId: previewIds[0],
    error: '',
    revision: 0,
    waiting: initial.enabled ?? true,
    visualDiff: true,
    visualResult: null,
    ...initial,
  }));
  const [controls] = useState(() => {
    const visual = new VisualController(
      { enabled: state.visualDiff, result: null },
      () => interaction.busy,
      next => setState(current => ({ ...current, visualDiff: next.enabled, visualResult: next.result })),
      (id, message) => interaction.send(id, message),
    );
    const interaction = new InteractionController(
      previewIds,
      { enabled: state.enabled, primaryId: state.primaryId, error: state.error, revision: state.revision, waiting: state.waiting },
      action => visual.interactionStarted(action.type === 'scroll'),
      (ids, readyIds, primaryId) => visual.setConnections(ids, readyIds, primaryId),
      next => setState(current => ({ ...current, ...next })),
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
  });
  const errorMessage = useRef<ReturnType<typeof MessagePlugin.error>>();

  useEffect(() => {
    if (state.revision === 0) return;
    MessagePlugin.info('已重置所有预览，开始新的同步对比');
  }, [state.revision]);

  useEffect(() => {
    errorMessage.current?.then(message => message.close());
    if (!state.error) {
      errorMessage.current = undefined;
      return;
    }
    errorMessage.current = MessagePlugin.error({ closeBtn: true, content: state.error, duration: 0 });
  }, [state.error]);

  useEffect(() => () => {
    controls.dispose();
    errorMessage.current?.then(message => message.close());
  }, [controls]);

  return { state, controls };
}
