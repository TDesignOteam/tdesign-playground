import { useState } from 'react';
import { FullscreenExitIcon, FullscreenIcon, RefreshIcon, RollbackIcon } from 'tdesign-icons-react';
import { Switch, Tag } from 'tdesign-react';

import { TooltipIcon } from '@app/components';
import { RUNTIMES } from '@common/framework';

import { SourceEditor } from '../SourceEditor';

import type { FC, MutableRefObject } from 'react';
import type { EditorView } from 'codemirror';
import type { Environment } from '@common/project';

import './index.less';

interface Props {
  canReset: boolean;
  compiling: boolean;
  edited: boolean;
  editor: MutableRefObject<EditorView | null>;
  environment: Environment;
  initialSource: string;
  maximized: boolean;
  undoCount: number;
  onChange: (source: string) => void;
  onReset: () => void;
  onRollback: () => void;
  onRun: () => void;
  onToggleMaximize: () => void;
}

export const EditorPanel: FC<Props> = ({
  maximized,
  onToggleMaximize,
  undoCount,
  onRollback,
  editor,
  environment,
  initialSource,
  compiling,
  edited,
  canReset,
  onChange,
  onRun,
  onReset,
}) => {
  const [wrap, setWrap] = useState(true);

  const { framework } = environment;
  const runtime = RUNTIMES[framework];
  const isReact = framework === 'react';

  return (
    <div className="editor-panel">
      <div className="editor-panel__bar editor-panel__bar--header">
        <span>{isReact ? 'Demo.tsx' : 'Demo.vue'}</span>
        {edited && <Tag size="small" theme="warning" variant="light">未运行</Tag>}
        <TooltipIcon
          className="editor-panel__rollback"
          disabled={compiling || !undoCount}
          icon={<RollbackIcon />}
          tooltip={`回退上一版（剩余 ${undoCount} 次）`}
          onClick={onRollback}
        />
        <TooltipIcon
          disabled={compiling || !canReset}
          icon={<RefreshIcon />}
          tooltip="还原示例"
          onClick={onReset}
        />
        <TooltipIcon
          icon={maximized ? <FullscreenExitIcon /> : <FullscreenIcon />}
          tooltip={maximized ? '还原源码布局 (Esc)' : '最大化源码'}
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
