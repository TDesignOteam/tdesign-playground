import { useState } from 'react';
import { FileRestoreIcon, FullscreenExitIcon, FullscreenIcon, RollbackIcon } from 'tdesign-icons-react';
import { Switch, Tag } from 'tdesign-react';

import { RUNTIMES } from '../../../../../common';
import { TooltipIcon } from '../../../../components';
import { SourceEditor } from '../SourceEditor';

import type { FC, MutableRefObject } from 'react';
import type { EditorView } from 'codemirror';
import type { Environment } from '../../../../../common';

import './index.less';

interface Props {
  canReset: boolean;
  canRollback: boolean;
  compiling: boolean;
  edited: boolean;
  editor: MutableRefObject<EditorView | null>;
  environment: Environment;
  initialSource: string;
  maximized: boolean;
  onChange: (source: string) => void;
  onReset: () => void;
  onRollback: () => void;
  onRun: () => void;
  onToggleMaximize: () => void;
}

export const EditorPanel: FC<Props> = ({
  canReset,
  canRollback,
  compiling,
  edited,
  editor,
  environment,
  initialSource,
  maximized,
  onChange,
  onReset,
  onRollback,
  onRun,
  onToggleMaximize,
}) => {
  const { framework } = environment;
  const runtime = RUNTIMES[framework];
  const isReact = framework === 'react';

  const [wrap, setWrap] = useState(true);

  return (
    <div className="editor-panel">
      <div className="editor-panel__bar editor-panel__bar--header">
        <span>{isReact ? 'Demo.tsx' : 'Demo.vue'}</span>
        {edited && <Tag size="small" theme="warning" variant="light">改动未运行</Tag>}
        <TooltipIcon
          className="editor-panel__rollback"
          disabled={compiling || !canRollback}
          icon={<RollbackIcon />}
          tooltip="回退上一版"
          onClick={onRollback}
        />
        <TooltipIcon
          disabled={compiling || !canReset}
          icon={<FileRestoreIcon />}
          tooltip="还原默认示例"
          onClick={onReset}
        />
        <TooltipIcon
          icon={maximized ? <FullscreenExitIcon /> : <FullscreenIcon />}
          tooltip={maximized ? '还原布局 (ESC)' : '放大源码'}
          onClick={onToggleMaximize}
        />
      </div>
      <SourceEditor editor={editor} framework={framework} initialSource={initialSource} wrap={wrap} onChange={onChange} onRun={onRun} />
      <div className="editor-panel__bar editor-panel__bar--footer">
        <span>{`${isReact ? 'React' : 'Vue'} ${runtime.version}`}</span>
        <label className="inline-flex gap-td-3 items-center">
          自动换行
          <Switch size="small" value={wrap} onChange={value => setWrap(Boolean(value))} />
        </label>
        <span className="editor-panel__shortcut">
          <kbd className="editor-panel__shortcut-key">⌘</kbd>
          {' '}
          +
          {' '}
          <kbd className="editor-panel__shortcut-key">Enter</kbd>
          {' '}
          运行
        </span>
      </div>
    </div>
  );
};
