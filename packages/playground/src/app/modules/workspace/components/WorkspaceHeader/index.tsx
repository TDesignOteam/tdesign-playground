import { AddIcon, BookOpenIcon, CodeIcon, InfoCircleIcon, MoonIcon, PlayIcon, SunnyIcon } from 'tdesign-icons-react';
import { Button, Tooltip } from 'tdesign-react';

import { openGuide } from '@app/components';
import { MAX_PANELS } from '@app/modules/share';
import { useProject } from '@app/project';
import { useWorkspaceHeader } from '@app/store/workspace';

import { FrameworkSelect } from './FrameworkSelect';
import { ShareButton } from './ShareButton';

import type { FC } from 'react';
import type { SharePanel } from '@app/modules/share';
import type { ThemeMode } from '@common/theme';

import './index.less';

interface Props {
  blocked: boolean;
  compiling: boolean;
  draft: string;
  pendingShare: boolean;
  recordingIssue?: string;
  showSafetyHelp: boolean;
  sourceMaximized: boolean;
  sourceVisible: boolean;
  themeMode: ThemeMode;
  versions?: SharePanel[];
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
  versions,
  onAddPreview,
  showSafetyHelp,
  onRun,
  onToggleSource,
  onToggleTheme,
}) => {
  const { name, logo: projectLogo } = useProject();
  const projectTitle = name + ' Playground';
  const { environment, primaryId, phase, recording, recorded, review, syncEnabled, visualDiff } = useWorkspaceHeader();

  const sourceAction = sourceVisible ? '隐藏源码' : '显示源码';
  const current = versions && { review, source: draft, primaryId, syncEnabled, visualDiff, panels: versions, theme: themeMode };
  const snapshot = current && recording && recorded && !recordingIssue
    ? { ...current, recording, panels: current.panels.map(panel => recorded.panels.find(({ selected }) => selected.id === panel.id)?.pinned ?? panel) }
    : current;

  return (
    <header className="workspace-header">
      <div className="workspace-header__context">
        <div className="workspace-header__brand">
          <img className="flex-none block" alt={name} height={28} src={projectLogo} width={28} />
          <h1 className="text-td-title-xl font-semibold text-td-primary max-[620px]:text-td-title-lg">
            {projectTitle}
          </h1>
        </div>
        <div className="workspace-header__framework-field">
          <FrameworkSelect blocked={blocked} snapshot={snapshot} />
          {review && (
            <>
              <span aria-hidden="true">/</span>
              <Tooltip content={(
                <div>
                  <div>{review.repo}</div>
                  <div>{review.title}</div>
                  <div>{`${review.base} · ${review.baseSha.slice(0, 7)} → PR · ${review.headSha.slice(0, 7)}`}</div>
                </div>
              )}
              >
                <a href={`https://github.com/${review.repo}/pull/${review.number}`} rel="noreferrer" target="_blank">
                  PR #
                  {review.number}
                  {' '}
                  ↗
                </a>
              </Tooltip>
            </>
          )}
          {showSafetyHelp && (
            <Tooltip content="查看安全提示">
              <Button aria-label="查看安全提示" icon={<InfoCircleIcon />} shape="circle" size="small" theme="warning" variant="text" onClick={() => openGuide('safety')} />
            </Tooltip>
          )}
        </div>
      </div>
      <div className="workspace-header__actions">
        <span className="workspace-header__utility-actions">
          <span className="workspace-header__theme-action">
            <Button
              disabled={Boolean(phase)}
              icon={themeMode === 'dark' ? <SunnyIcon /> : <MoonIcon />}
              shape="circle"
              variant="text"
              onClick={onToggleTheme}
            />
          </span>
          <span className="workspace-header__guide">
            <Button icon={<BookOpenIcon />} theme="default" variant="text" onClick={() => openGuide(review ? 'replay' : 'start')}>使用说明</Button>
          </span>
          <ShareButton
            current={current}
            environment={environment}
            recordingIssue={recordingIssue}
            snapshot={phase ? undefined : snapshot}
          />
        </span>
        <span className="workspace-header__divided-action workspace-header__divided-action--editor">
          <Button
            disabled={Boolean(phase)}
            icon={<CodeIcon />}
            variant="outline"
            onClick={onToggleSource}
          >
            {sourceMaximized ? '还原布局' : sourceAction}
          </Button>
          <Tooltip content={versions && versions.length >= MAX_PANELS ? `每条链接最多分享 ${MAX_PANELS} 个面板，继续添加仅供本地使用。` : null}>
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
        </span>
        <span className="workspace-header__divided-action">
          <Button className="min-w-[88px] max-[620px]:w-full" disabled={Boolean(phase)} icon={<PlayIcon size="24" />} loading={compiling} onClick={onRun}>
            {pendingShare ? '运行示例' : '重新运行'}
          </Button>
        </span>
      </div>
    </header>
  );
};
