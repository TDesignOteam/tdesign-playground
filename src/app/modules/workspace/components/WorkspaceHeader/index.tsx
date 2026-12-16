import { AddIcon, CodeIcon, InfoCircleIcon, MoonIcon, PlayIcon, SunnyIcon } from 'tdesign-icons-react';
import { Button, Tag, Tooltip } from 'tdesign-react';

import { useWorkspaceHeader } from '@app/store/workspace';
import tdesignLogo from '@assets/images/tdesign.svg?no-inline';
import { libraryPackage, RUNTIMES } from '@common/framework';

import { ShareButton } from './ShareButton';

import type { FC } from 'react';
import type { SharePanel } from '@app/modules/share';
import type { ThemeMode } from '@common/theme';

import './index.less';

interface Props {
  compiling: boolean;
  draft: string;
  pendingShare: boolean;
  sourceVisible: boolean;
  themeMode: ThemeMode;
  versions?: SharePanel[];
  onAddPreview: () => void;
  onRun: () => void;
  onShowNotice?: () => void;
  onToggleSource: () => void;
  onToggleTheme: () => void;
}

export const WorkspaceHeader: FC<Props> = ({
  compiling,
  draft,
  pendingShare,
  sourceVisible,
  themeMode,
  versions,
  onAddPreview,
  onShowNotice,
  onRun,
  onToggleSource,
  onToggleTheme,
}) => {
  const { framework, primaryId, review, syncEnabled, visualDiff } = useWorkspaceHeader();

  const snapshot = versions && { review, source: draft, primaryId, syncEnabled, visualDiff, panels: versions, theme: themeMode };

  return (
    <header className="workspace-header">
      <div className="workspace-header__context">
        <a className="workspace-header__brand" aria-label="TDesign Playground" href={import.meta.env.BASE_URL} title="返回框架选择">
          <img className="flex-none block" alt="" height={28} src={tdesignLogo} width={28} />
          <h1 className="text-td-title-xl font-semibold text-td-primary max-[620px]:text-td-title-lg">
            TDesign Playground
          </h1>
        </a>
        <div className="workspace-header__framework-field">
          <Tooltip content={libraryPackage(framework)}>
            <Tag variant="light">{RUNTIMES[framework].label}</Tag>
          </Tooltip>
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
          {onShowNotice && (
            <Tooltip content="查看运行前安全提示">
              <Button aria-label="查看运行前安全提示" icon={<InfoCircleIcon />} shape="circle" size="small" theme="warning" variant="text" onClick={onShowNotice} />
            </Tooltip>
          )}
        </div>
      </div>
      <div className="workspace-header__actions">
        <span className="workspace-header__utility-actions">
          <span className="workspace-header__theme-action">
            <Button
              icon={themeMode === 'dark' ? <SunnyIcon /> : <MoonIcon />}
              shape="circle"
              variant="text"
              onClick={onToggleTheme}
            />
          </span>
          <ShareButton
            framework={framework}
            snapshot={snapshot}
          />
        </span>
        <span className="workspace-header__divided-action workspace-header__divided-action--editor">
          <Button
            icon={<CodeIcon />}
            variant="outline"
            onClick={onToggleSource}
          >
            {sourceVisible ? '隐藏源码' : '显示源码'}
          </Button>
          <Button
            icon={<AddIcon />}
            tag="button"
            variant="outline"
            onClick={onAddPreview}
          >
            添加面板
          </Button>
        </span>
        <span className="workspace-header__divided-action">
          <Button className="min-w-[88px] max-[620px]:w-full" icon={<PlayIcon size="24" />} loading={compiling} onClick={onRun}>
            {pendingShare ? '运行示例' : '重新运行'}
          </Button>
        </span>
      </div>
    </header>
  );
};
