import { useState } from 'react';
import { FileRestoreIcon, FullscreenExitIcon, FullscreenIcon, RollbackIcon, TextformatLongerIcon, TextformatWrapIcon } from 'tdesign-icons-react';
import { Button, Tag } from 'tdesign-react';

import { TooltipIcon } from '@playground/core/components';

import { SourceEditor } from '../SourceEditor';

import type { ComponentProps, FC } from 'react';
import type { Environment } from '@playground/common/config';

import './index.less';

interface Props extends Pick<ComponentProps<typeof SourceEditor>, 'draft' | 'editor' | 'onChange' | 'onRun'> {
  canReset: boolean;
  canRollback: boolean;
  compiling: boolean;
  edited: boolean;
  environment: Environment;
  maximized: boolean;
  onReset: () => void;
  onRollback: () => void;
  onToggleMaximize: () => void;
}

export const EditorPanel: FC<Props> = ({ canReset, canRollback, compiling, draft, edited, editor, environment, maximized, onChange, onReset, onRollback, onRun, onToggleMaximize }) => {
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
        draft={draft}
        editor={editor}
        framework={framework}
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
          ⌘ + Enter 运行
        </Button>
        <TooltipIcon
          className="editor-panel__wrap"
          icon={wrap ? <TextformatWrapIcon /> : <TextformatLongerIcon />}
          shape="square"
          tooltip={wrap ? '关闭自动换行' : '开启自动换行'}
          onClick={() => setWrap(!wrap)}
        />
      </div>
    </div>
  );
};
