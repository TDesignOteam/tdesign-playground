import { FullscreenExitIcon, FullscreenIcon, InfoCircleIcon, RefreshIcon, RollbackIcon } from 'tdesign-icons-react';
import { Tag } from 'tdesign-react';

import { openGuide, TooltipIcon } from '@app/components';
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

const SOURCE_HINTS = {
  react: '支持 TSX、style 属性和 JSX 内的 <style>。',
  vue: '支持 <script> 和 <style>。',
  'vue-next': '支持 <script>、<script setup> 和 <style>。',
};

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
  const { framework, icons, optional = [], packageName } = environment;
  const runtime = RUNTIMES[framework];
  const isReact = framework === 'react';
  const dependencies = [runtime.package, packageName, ...(icons ? [icons.name] : []), ...optional.map(name => name + '（需先导入并选中）')];
  if (isReact) dependencies.push('react-dom');
  if (framework === 'vue') dependencies.push('@vue/composition-api');

  return (
    <div className="editor-panel">
      <div className="editor-panel__bar editor-panel__bar--header">
        <div className="inline-flex gap-td-2 items-center">
          <span>{isReact ? 'Demo.tsx' : 'Demo.vue'}</span>
          <TooltipIcon
            icon={<InfoCircleIcon />}
            tooltip={(
              <div className="editor-panel__hint">
                <p>{SOURCE_HINTS[framework]}</p>
                <p>可导入的依赖：</p>
                <ul className="ps-td-5 list-disc">
                  {dependencies.map(dependency => <li key={dependency}><code>{dependency}</code></li>)}
                </ul>
                <p>组件库样式自动加载。</p>
              </div>
            )}
            onClick={() => openGuide('start')}
          />
        </div>
        {edited && <Tag size="small" theme="warning" variant="light">未运行</Tag>}
        <TooltipIcon
          className="editor-panel__rollback"
          disabled={compiling || !undoCount}
          icon={<RollbackIcon />}
          tooltip={`回退上一版（可回退 ${undoCount} 次，停笔 1 秒自动保存）`}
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
      <SourceEditor editor={editor} framework={framework} initialSource={initialSource} onChange={onChange} onRun={onRun} />
      <div className="editor-panel__bar editor-panel__bar--footer">
        <span>{`${isReact ? 'React' : 'Vue'} ${runtime.version}`}</span>
        <span>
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
