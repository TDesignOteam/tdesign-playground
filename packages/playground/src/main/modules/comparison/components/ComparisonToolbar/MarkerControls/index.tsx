import { HelpCircleIcon } from 'tdesign-icons-react';
import { Switch } from 'tdesign-react';

import { TooltipIcon } from '../../../../../components';
import { useWorkspaceMarkers } from '../../../../../store/workspace';

import type { FC } from 'react';

export const MarkerControls: FC = () => {
  const { controls, visualDiff } = useWorkspaceMarkers();

  return (
    <div className="comparison-toolbar__markers comparison-toolbar__setting-group">
      <label className="comparison-toolbar__setting">
        标记差异
        <Switch
          size="small"
          value={visualDiff}
          onChange={value => controls.setVisualDiff(Boolean(value))}
        />
      </label>
      <TooltipIcon
        className="comparison-toolbar__help"
        icon={<HelpCircleIcon />}
        tooltip="以主面板为基准进行对比"
      />
    </div>
  );
};
