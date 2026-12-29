import { useState } from 'react';
import { FileRestoreIcon, FullscreenExitIcon, FullscreenIcon, RollbackIcon, TextformatLongerIcon, TextformatWrapIcon } from 'tdesign-icons-react';
import { Button, Tag } from 'tdesign-react';

import { TooltipIcon } from '../../../../components';
import { SourceEditor } from '../SourceEditor';

import type { FC, MutableRefObject } from 'react';
import type { EditorView } from 'codemirror';
import type { Environment } from '../../../../../common/config';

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

export const EditorPanel: FC<Props> = ({ canReset, canRollback, compiling, edited, editor, environment, initialSource, maximized, onChange, onReset, onRollback, onRun, onToggleMaximize }) => {
  const { framework } = environment;
  const isReact = framework === 'react';

  const [wrap, setWrap] = useState(true);

  return (
    <div className="editor-panel">
      <div className="editor-panel__bar editor-panel__bar--header">
        <span>{isReact ? 'Demo.tsx' : 'Demo.vue'}</span>
        {edited && (
          <Tag
            size="small"
            theme="warning"
            variant="light"
          >
            改动未运行
          </Tag>
        )}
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
      <SourceEditor
        editor={editor}
        framework={framework}
        initialSource={initialSource}
        wrap={wrap}
        onChange={onChange}
        onRun={onRun}
      />
      <div className="editor-panel__bar editor-panel__bar--footer">
        <Button
          className="editor-panel__shortcut"
          disabled={compiling}
          size="small"
          type="button"
          variant="text"
          onClick={onRun}
        >
          <kbd className="editor-panel__shortcut-key">⌘</kbd>
          +
          <kbd className="editor-panel__shortcut-key">Enter</kbd>
          运行
        </Button>
        <TooltipIcon
          className={wrap ? 'editor-panel__wrap editor-panel__wrap--active' : 'editor-panel__wrap'}
          icon={wrap ? <TextformatWrapIcon /> : <TextformatLongerIcon />}
          tooltip={wrap ? '关闭自动换行' : '开启自动换行'}
          onClick={() => setWrap(!wrap)}
        />
      </div>
    </div>
  );
};
