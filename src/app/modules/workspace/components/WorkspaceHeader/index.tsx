import { AddIcon, CodeIcon, MoonIcon, PlayIcon, SunnyIcon } from 'tdesign-icons-react';
import { Button, Select } from 'tdesign-react';

import { useWorkspaceHeader } from '@app/store/workspace';
import tdesignLogo from '@assets/images/tdesign.svg?no-inline';
import { isFramework, libraryPackage, RUNTIMES } from '@common/framework';

import { ShareButton } from './ShareButton';

import type { FC } from 'react';
import type { SharePanel } from '@app/modules/share';
import type { WorkspaceSettings } from '@app/store/workspace';
import type { Framework } from '@common/framework';
import type { ThemeMode } from '@common/theme';

import './index.less';

interface Props {
  compiling: boolean;
  draft: string;
  sourceVisible: boolean;
  themeMode: ThemeMode;
  versions?: SharePanel[];
  onAddPreview: () => void;
  onFrameworkChange: (framework: Framework, settings: WorkspaceSettings) => void;
  onRun: () => void;
  onToggleSource: () => void;
  onToggleTheme: () => void;
}

const FRAMEWORK_OPTIONS = (Object.keys(RUNTIMES) as Framework[]).map(value => ({ value, label: libraryPackage(value) }));

export const WorkspaceHeader: FC<Props> = ({
  compiling,
  draft,
  sourceVisible,
  themeMode,
  versions,
  onAddPreview,
  onFrameworkChange,
  onRun,
  onToggleSource,
  onToggleTheme,
}) => {
  const { catalogReady, framework, panels, primaryId, review, syncEnabled, visualDiff } = useWorkspaceHeader();

  const settings = { review, source: draft, primaryId, syncEnabled, visualDiff };
  const snapshot = versions && { ...settings, panels: versions, theme: themeMode };

  const updateFramework = (value: unknown) => {
    if (isFramework(value)) onFrameworkChange(value, { ...settings, panels: versions ?? panels });
  };

  return (
    <>
      <header className="workspace-header">
        <div className="workspace-header__context">
          <div className="workspace-header__brand">
            <img className="flex-none block" alt="" height={28} src={tdesignLogo} width={28} />
            <h1 className="text-td-title-xl font-semibold text-td-primary max-[620px]:text-td-title-lg">
              TDesign Playground
            </h1>
          </div>
          <div className="workspace-header__framework-field">
            <Select
              className="workspace-header__framework-select"
              autoWidth
              inputProps={{ borderless: true, inputClass: 'workspace-header__framework-input' }}
              options={FRAMEWORK_OPTIONS}
              popupProps={{
                overlayInnerClassName: 'workspace-header__framework-options',
                overlayInnerStyle: trigger => ({ width: trigger.getBoundingClientRect().width }),
              }}
              value={framework}
              onChange={updateFramework}
            />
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
              disabled={!catalogReady}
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
              重新运行
            </Button>
          </span>
        </div>
      </header>
      {review && (
        <div className="workspace-header__review">
          <a href={`https://github.com/${review.repo}/pull/${review.number}`} rel="noreferrer" target="_blank">
            {review.repo}
            {' '}
            #
            {review.number}
            {' '}
            ↗
          </a>
          <span className="truncate" title={review.title}>{review.title}</span>
          <a href={`https://github.com/${review.repo}/compare/${review.baseSha}...${review.headSha}`} rel="noreferrer" target="_blank">
            查看代码差异 ↗
          </a>
        </div>
      )}
    </>
  );
};
