import { AddIcon, BookOpenIcon, CodeIcon, FullscreenExitIcon, JumpIcon, MoonIcon, PlayIcon, RefreshIcon, SunnyIcon } from 'tdesign-icons-react';
import { Button, Link, Tooltip } from 'tdesign-react';

import { openGuide } from '@app/components';
import { MAX_PANELS } from '@app/modules/share';
import { useProject } from '@app/project';
import { resolvedPanels, sharePanels } from '@app/store/recording';
import { useWorkspaceHeader } from '@app/store/workspace';

import { FrameworkSelect } from './FrameworkSelect';
import { ShareButton } from './ShareButton';

import type { FC } from 'react';
import type { PanelConfig } from '@app/modules/workspace/types';
import type { ThemeMode } from '@common/theme';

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

export const WorkspaceHeader: FC<Props> = ({
  blocked,
  compiling,
  draft,
  pendingShare,
  recordingIssue,
  sourceMaximized,
  sourceVisible,
  themeMode,
  useLoadedVersions,
  versions,
  onAddPreview,
  onRun,
  onToggleSource,
  onToggleTheme,
}) => {
  const { name, logo: projectLogo } = useProject();
  const projectTitle = name + ' Playground';
  const { environment, primaryId, phase, recording, loaded, recordableIds, review, syncEnabled, visualDiff } = useWorkspaceHeader();

  const sourceAction = sourceVisible ? '隐藏源码' : '显示源码';
  const settings = { framework: environment.framework, review, source: draft, primaryId, syncEnabled, visualDiff, theme: themeMode };
  const panels = useLoadedVersions && versions ? resolvedPanels(versions, loaded, recordableIds, environment) : versions;
  const current = panels && { ...settings, panels };
  const selected = versions && panels?.some((panel, index) => panel !== versions[index]) ? { ...settings, panels: versions } : undefined;
  const snapshot = panels && recording && !recordingIssue
    ? { ...settings, recording, panels: sharePanels(panels, loaded, recording) }
    : current;

  return (
    <header className="workspace-header">
      <div className="workspace-header__context">
        <div className="workspace-header__brand">
          <img className="flex-none block" alt={name} height={28} src={projectLogo} width={28} />
          <h1 className="text-td-title-xl font-semibold text-td-primary">
            {projectTitle}
          </h1>
        </div>
        <div className="workspace-header__framework-field">
          <FrameworkSelect blocked={blocked} snapshot={snapshot} />
          {review && (
            <Tooltip
              content={(
                <div>
                  <div>{review.repo}</div>
                  <div>{review.title}</div>
                  <div>{`${review.base} · ${review.baseSha.slice(0, 7)} → PR · ${review.headSha.slice(0, 7)}`}</div>
                </div>
              )}
              placement="bottom"
            >
              <Link
                className="workspace-header__review-link"
                hover="color"
                href={`https://github.com/${review.repo}/pull/${review.number}`}
                suffixIcon={<JumpIcon />}
                target="_blank"
              >
                <span className="truncate">{`PR #${review.number}`}</span>
              </Link>
            </Tooltip>
          )}
        </div>
      </div>
      <div className="workspace-header__actions">
        <Button
          className="workspace-header__guide"
          icon={<BookOpenIcon />}
          title="使用说明"
          variant="text"
          onClick={() => openGuide(review ? 'replay' : 'start')}
        >
          使用说明
        </Button>
        <div className="workspace-header__editor-actions">
          <Button
            disabled={Boolean(phase) && phase !== 'recording'}
            icon={sourceMaximized ? <FullscreenExitIcon /> : <CodeIcon />}
            variant="outline"
            onClick={onToggleSource}
          >
            {sourceMaximized ? '还原布局' : sourceAction}
          </Button>
          <Tooltip content={versions && versions.length >= MAX_PANELS ? `最多分享 ${MAX_PANELS} 个面板` : null}>
            <Button
              disabled={Boolean(phase)}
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
          <Button
            disabled={Boolean(phase)}
            icon={pendingShare ? <PlayIcon /> : <RefreshIcon />}
            loading={compiling}
            theme="primary"
            onClick={onRun}
          >
            {pendingShare ? '运行示例' : '重新运行'}
          </Button>
          <ShareButton
            current={current}
            environment={environment}
            recordingIssue={recordingIssue}
            selected={selected}
            snapshot={phase ? undefined : snapshot}
          />
        </div>
        <div className="workspace-header__theme-action">
          <Button
            disabled={Boolean(phase)}
            icon={themeMode === 'dark' ? <SunnyIcon /> : <MoonIcon />}
            shape="circle"
            title={themeMode === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
            variant="text"
            onClick={onToggleTheme}
          />
        </div>
      </div>
    </header>
  );
};
