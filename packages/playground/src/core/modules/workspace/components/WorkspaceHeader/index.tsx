import { AddIcon, BookOpenIcon, CodeIcon, FullscreenExitIcon, MoonIcon, PlayIcon, RefreshIcon, SunnyIcon } from 'tdesign-icons-react';
import { Button, Tooltip } from 'tdesign-react';

import { resolvedPanels, sharePanels } from '@playground/core/store/record';
import { useWorkspaceHeader } from '@playground/core/store/workspace';

import { MAX_PANELS } from '../../constants';
import { Navigation } from './Navigation';
import { ShareButton } from './ShareButton';

import type { FC } from 'react';
import type { ThemeMode } from '@playground/common/theme';
import type { PanelConfig } from '../../types';

import './index.less';

interface Props {
  blocked: boolean;
  compiling: boolean;
  draft: string;
  pendingShare: boolean;
  recordingIssue?: string;
  sourceMaximized: boolean;
  sourceVisible: boolean;
  themeMode: ThemeMode;
  useLoadedVersions: boolean;
  versions?: PanelConfig[];
  onAddPreview: () => void;
  onRun: () => void;
  onToggleSource: () => void;
  onToggleTheme: () => void;
}

export const WorkspaceHeader: FC<Props> = ({ blocked, compiling, draft, pendingShare, recordingIssue, sourceMaximized, sourceVisible, themeMode, useLoadedVersions, versions, onAddPreview, onRun, onToggleSource, onToggleTheme }) => {
  const sourceAction = sourceVisible ? '隐藏源码' : '显示源码';

  const {
    environment,
    loaded,
    panels: { length: panelCount },
    phase,
    primaryId,
    recordableIds,
    recording,
    review,
    syncEnabled,
    visualDiff,
  } = useWorkspaceHeader();
  const panelLimitReached = panelCount >= MAX_PANELS;

  const settings = {
    framework: environment.framework,
    primaryId,
    review,
    source: draft,
    syncEnabled,
    theme: themeMode,
    visualDiff,
  };

  const panels = useLoadedVersions && versions ? resolvedPanels(versions, loaded, recordableIds, environment) : versions;
  const current = panels && {
    ...settings,
    panels,
  };

  const selected = versions && panels?.some((panel, index) => panel !== versions[index])
    ? {
        ...settings,
        panels: versions,
      }
    : undefined;

  const snapshot = panels && recording && !recordingIssue
    ? {
        ...settings,
        panels: sharePanels(panels, loaded, recording),
        recording,
      }
    : current;

  return (
    <header className="workspace-header">
      <Navigation
        blocked={blocked}
        snapshot={snapshot}
      />
      <div className="workspace-header__tools">
        <Button
          disabled={Boolean(phase)}
          icon={themeMode === 'dark' ? <SunnyIcon /> : <MoonIcon />}
          shape="circle"
          title={themeMode === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
          variant="text"
          onClick={onToggleTheme}
        />
        <Button
          className="workspace-header__guide"
          href={`${import.meta.env.BASE_URL}guide/#${review ? 'replay' : 'start'}`}
          icon={<BookOpenIcon />}
          rel="noopener noreferrer"
          target="_blank"
          title="使用说明"
          variant="text"
        >
          使用说明
        </Button>
      </div>
      <div className="workspace-header__actions">
        <div className="workspace-header__editor-actions">
          <Button
            disabled={Boolean(phase) && phase !== 'recording'}
            icon={sourceMaximized ? <FullscreenExitIcon /> : <CodeIcon />}
            variant="outline"
            onClick={onToggleSource}
          >
            {sourceMaximized ? '还原布局' : sourceAction}
          </Button>
          <Tooltip content={panelLimitReached ? `最多添加 ${MAX_PANELS} 个面板` : null}>
            <Button
              disabled={Boolean(phase) || panelLimitReached}
              icon={<AddIcon />}
              tag="button"
              variant="outline"
              onClick={onAddPreview}
            >
              添加面板
            </Button>
          </Tooltip>
        </div>
        <div className="workspace-header__run-actions">
          <ShareButton
            current={current}
            environment={environment}
            recordingIssue={recordingIssue}
            selected={selected}
            snapshot={phase ? undefined : snapshot}
          />
          <Button
            disabled={Boolean(phase)}
            icon={pendingShare ? <PlayIcon /> : <RefreshIcon />}
            loading={compiling}
            theme="primary"
            onClick={onRun}
          >
            {pendingShare ? '运行示例' : '重新运行'}
          </Button>
        </div>
      </div>
    </header>
  );
};
