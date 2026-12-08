import classNames from 'classnames';
import { AddIcon, CodeIcon, MoonIcon, PlayIcon, SunnyIcon } from 'tdesign-icons-react';
import { Button, Select } from 'tdesign-react';

import tdesignLogo from '../../../assets/tdesign-logo.svg?no-inline';
import { isFramework, libraryPackage, RUNTIMES } from '../../../common/framework';
import { ShareButton } from '../ShareButton';

import styles from './index.module.css';

import type { FC } from 'react';
import type { Framework } from '../../../common/framework';
import type { ThemeMode } from '../../../common/theme';
import type { ShareSnapshot } from '../../types';

interface Props {
  addDisabled: boolean;
  canRerun: boolean;
  compiling: boolean;
  framework: Framework;
  shareDisabled: boolean;
  snapshot: ShareSnapshot;
  sourceVisible: boolean;
  themeMode: ThemeMode;
  onAddPreview: () => void;
  onFrameworkChange: (framework: Framework) => void;
  onRun: () => void;
  onToggleSource: () => void;
  onToggleTheme: () => void;
}

const FRAMEWORK_OPTIONS = (Object.keys(RUNTIMES) as Framework[]).map(value => ({ value, label: libraryPackage(value) }));

export const WorkspaceHeader: FC<Props> = ({ addDisabled, canRerun, themeMode, sourceVisible, compiling, framework, shareDisabled, snapshot, onFrameworkChange, onToggleTheme, onToggleSource, onAddPreview, onRun }) => {
  let runLabel = canRerun ? '重新运行' : '运行';
  if (compiling) runLabel = '正在编译';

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
            onChange={(value) => { if (isFramework(value)) onFrameworkChange(value); }}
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
            disabled={shareDisabled}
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
            disabled={addDisabled}
            icon={<AddIcon />}
            tag="button"
            variant="outline"
            onClick={onAddPreview}
          >
            添加面板
          </Button>
        </span>
        <span className={styles.dividedAction}>
          <Button className={styles.runButton} icon={<PlayIcon />} loading={compiling} onClick={onRun}>
            {runLabel}
          </Button>
        </span>
      </div>
    </header>
  );
};
