import { useLayoutEffect, useRef, useState } from 'react';
import classNames from 'classnames';

import { useWorkspaceSync } from '../../../../store/workspace';
import { DifferenceControls } from './DifferenceControls';
import { MarkerControls } from './MarkerControls';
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

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/**
 * 读取对比工具栏当前可用的动效时长
 */
function comparisonMotionDuration(toolbar: HTMLElement | null) {
  if (!toolbar || matchMedia(REDUCED_MOTION).matches) return 0;
  return Number.parseFloat(getComputedStyle(toolbar).getPropertyValue('--workspace-motion-duration')) || 240;
}

export const ComparisonToolbar: FC<Props> = ({ recordingIssue, onEqualize, onRevealAll, onRevealPanel, ...recording }) => {
  const { panels, phase } = useWorkspaceSync();
  const hasMultiplePanels = panels.length > 1;

  const [comparisonVisible, setComparisonVisible] = useState(hasMultiplePanels);
  const [comparisonCollapsed, setComparisonCollapsed] = useState(!hasMultiplePanels);

  const toolbar = useRef<HTMLDivElement>(null);

  // 单面板时先收起同步和差异控件，动画结束后再卸载
  useLayoutEffect(() => {
    if (hasMultiplePanels) {
      setComparisonVisible(true);
      const frame = requestAnimationFrame(() => setComparisonCollapsed(false));
      return () => cancelAnimationFrame(frame);
    }

    setComparisonCollapsed(true);
    const duration = comparisonMotionDuration(toolbar.current);

    if (!duration) {
      setComparisonVisible(false);
      return;
    }

    const timer = window.setTimeout(() => setComparisonVisible(false), duration);
    return () => window.clearTimeout(timer);
  }, [hasMultiplePanels]);

  return (
    <div
      ref={toolbar}
      className={classNames('comparison-toolbar', { 'comparison-toolbar--collapsed': comparisonCollapsed })}
    >
      <div className="comparison-toolbar__bar">
        <RecordingControls
          {...recording}
          recordingIssue={recordingIssue}
          onRevealAll={onRevealAll}
          onRevealPanel={onRevealPanel}
        />
        {comparisonVisible && (
          <>
            <div className="comparison-toolbar__settings">
              <SyncControls onRevealPanel={onRevealPanel} />
              <MarkerControls />
            </div>
            <DifferenceControls
              onEqualize={onEqualize}
              onRevealAll={onRevealAll}
            />
          </>
        )}
      </div>
      {!phase && recordingIssue && (
        <div
          className="text-td-warning mt-td-3"
          role="status"
        >
          {recordingIssue}
          ，请重新录制
        </div>
      )}
    </div>
  );
};
