import classNames from 'classnames';
import { AddIcon, CodeIcon, MoonIcon, PlayIcon, SunnyIcon } from 'tdesign-icons-react';
import { Button, Select } from 'tdesign-react';

import tdesignLogo from '../../../../../assets/images/tdesign.svg?no-inline';
import { isFramework, libraryPackage, RUNTIMES } from '../../../../../common/framework';
import { useWorkspaceHeader } from '../../../../store/workspace';
import { ShareButton } from './ShareButton';

import styles from './index.module.css';

import type { FC } from 'react';
import type { Framework } from '../../../../../common/framework';
import type { ThemeMode } from '../../../../../common/theme';
import type { WorkspaceSettings } from '../../../../store/workspace';
import type { SharePanel } from '../../../share';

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
  const { catalogReady, framework, panels, primaryId, syncEnabled, visualDiff } = useWorkspaceHeader();

  const settings = { source: draft, primaryId, syncEnabled, visualDiff };
  const snapshot = versions && { ...settings, panels: versions, theme: themeMode };

  const updateFramework = (value: unknown) => {
    if (isFramework(value)) onFrameworkChange(value, { ...settings, panels: versions ?? panels });
  };

  return (
    <header className={styles.header}>
      <div className={styles.headerContext}>
        <div className={styles.brand}>
          <img className="flex-none block" alt="" height={28} src={tdesignLogo} width={28} />
          <h1 className="text-td-title-xl font-semibold text-td-primary max-[620px]:text-td-title-lg">
            TDesign Playground
          </h1>
        </div>
        <div className={styles.frameworkField}>
          <Select
            className={styles.frameworkSelect}
            autoWidth
            inputProps={{ borderless: true, inputClass: styles.frameworkInput }}
            options={FRAMEWORK_OPTIONS}
            popupProps={{
              overlayInnerClassName: styles.frameworkOptions,
              overlayInnerStyle: trigger => ({ width: trigger.getBoundingClientRect().width }),
            }}
            value={framework}
            onChange={updateFramework}
          />
        </div>
      </div>
      <div className={styles.headerActions}>
        <span className={styles.utilityActions}>
          <span className={styles.themeAction}>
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
        <span className={classNames(styles.dividedAction, styles.editorActions)}>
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
        <span className={styles.dividedAction}>
          <Button className={styles.runButton} icon={<PlayIcon size="24" />} loading={compiling} onClick={onRun}>
            重新运行
          </Button>
        </span>
      </div>
    </header>
  );
};
