import { HelpCircleIcon } from 'tdesign-icons-react';
import { Switch } from 'tdesign-react';

import { TooltipIcon } from '@playground/core/components';
import { previewNumber } from '@playground/core/modules/preview';
import { useWorkspaceSync } from '@playground/core/store/workspace';

import { SyncErrorDialog } from '../SyncErrorDialog';

import type { FC } from 'react';

interface Props {
  onRevealPanel: (previewId: number) => void;
}

export const SyncControls: FC<Props> = ({ onRevealPanel }) => {
  const { controls, enabled, panels, pausedIds, phase, primaryId } = useWorkspaceSync();

  const name = (id: number) => previewNumber(panels.findIndex(panel => panel.id === id) + 1);

  return (
    <>
      <div className="comparison-toolbar__setting-group">
        <label
          className="comparison-toolbar__setting"
          title={enabled ? undefined : '开启同步会重置预览'}
        >
          同步操作
          <Switch
            disabled={Boolean(phase)}
            size="small"
            value={enabled}
            onChange={(value) => {
              if (value) onRevealPanel(primaryId);
              controls.setEnabled(Boolean(value));
            }}
          />
        </label>
        <TooltipIcon
          className="comparison-toolbar__help"
          icon={<HelpCircleIcon />}
          tooltip="其它面板跟随主面板操作"
        />
      </div>
      {pausedIds.length > 0 && (
        <SyncErrorDialog
          labels={pausedIds.map(name).join('、')}
          onContinue={() => controls.setEnabled(false)}
          onRestart={() => controls.restart()}
        />
      )}
    </>
  );
};
