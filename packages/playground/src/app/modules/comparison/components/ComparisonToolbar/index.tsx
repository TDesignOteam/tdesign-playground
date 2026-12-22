import { useWorkspaceSync } from '@app/store/workspace';

import { DifferenceControls } from './DifferenceControls';
import { RecordingControls } from './RecordingControls';
import { SyncControls } from './SyncControls';

import type { FC } from 'react';

import './index.less';

interface Props {
  edited: boolean;
  recordingIssue?: string;
  targets: number[];
  compileForReplay?: () => void;
  onEqualize: () => void;
  onRevealAll: () => void;
  onRevealPanel: (previewId: number) => void;
}

export const ComparisonToolbar: FC<Props> = ({ onEqualize, onRevealPanel, onRevealAll, recordingIssue, ...recording }) => {
  const { panels, phase } = useWorkspaceSync();
  const hasMultiplePanels = panels.length > 1;

  return (
    <div className="comparison-toolbar">
      <div className="comparison-toolbar__bar">
        {hasMultiplePanels && <SyncControls onRevealPanel={onRevealPanel} />}
        <RecordingControls
          {...recording}
          recordingIssue={recordingIssue}
          onRevealAll={onRevealAll}
          onRevealPanel={onRevealPanel}
        />
        {hasMultiplePanels && <DifferenceControls onEqualize={onEqualize} onRevealAll={onRevealAll} />}
      </div>
      {!phase && recordingIssue && (
        <div className="text-td-warning mt-td-3" role="status">
          {recordingIssue}
          ，请重新录制
        </div>
      )}
    </div>
  );
};
