import classNames from 'classnames';
import { AddIcon, CodeIcon, MoonIcon, PlayIcon, SunnyIcon } from 'tdesign-icons-react';
import { Button } from 'tdesign-react';

import tdesignLogo from '../../../assets/tdesign-logo.svg?no-inline';
import { ShareButton } from '../ShareButton';

import styles from './index.module.css';

import type { FC } from 'react';
import type { ThemeMode } from '../../../common/theme';
import type { ShareSnapshot } from '../../types';

interface Props {
  addDisabled: boolean;
  compiling: boolean;
  shareDisabled: boolean;
  snapshot: ShareSnapshot;
  sourceVisible: boolean;
  themeMode: ThemeMode;
  onAddPreview: () => void;
  onRun: () => void;
  onToggleSource: () => void;
  onToggleTheme: () => void;
}

export const WorkspaceHeader: FC<Props> = ({ addDisabled, themeMode, sourceVisible, compiling, shareDisabled, snapshot, onToggleTheme, onToggleSource, onAddPreview, onRun }) => {
  return (
    <header className={styles.header}>
      <div className={styles.headerTitle}>
        <img className="flex-none block" alt="" height={28} src={tdesignLogo} width={28} />
        <h1 className="text-td-title-xl font-semibold text-td-primary max-[620px]:text-td-title-lg">
          TDesign React Playground
        </h1>
        <Button
          icon={themeMode === 'dark' ? <SunnyIcon /> : <MoonIcon />}
          shape="circle"
          size="small"
          variant="text"
          onClick={onToggleTheme}
        />
      </div>
      <div className={styles.headerActions}>
        <ShareButton
          disabled={shareDisabled}
          snapshot={snapshot}
        />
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
            {compiling ? '正在编译' : '运行'}
          </Button>
        </span>
      </div>
    </header>
  );
};
