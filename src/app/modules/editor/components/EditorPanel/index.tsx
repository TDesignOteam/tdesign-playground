import classNames from 'classnames';
import { InfoCircleIcon, RollbackIcon } from 'tdesign-icons-react';
import { Tag } from 'tdesign-react';

import { iconsPackage, libraryPackage, RUNTIMES } from '../../../../../common/framework';
import { TooltipIcon } from '../../../../components';
import { SourceEditor } from '../SourceEditor';

import type { FC, MutableRefObject } from 'react';
import type { EditorView } from 'codemirror';
import type { Framework } from '../../../../../common/framework';

import './index.less';

interface Props {
  canReset: boolean;
  compiling: boolean;
  edited: boolean;
  editor: MutableRefObject<EditorView | null>;
  framework: Framework;
  initialSource: string;
  onChange: (source: string) => void;
  onReset: () => void;
  onRun: () => void;
}

const SOURCE_HINTS = {
  react: '支持 TSX、style 属性和 JSX 内的 <style>。',
  vue: '支持 <script> 和 <style>。',
  'vue-next': '支持 <script>、<script setup> 和 <style>。',
};

const BAR_CLASS = classNames(
  'px-td-5 flex gap-td-4 items-center',
  'text-td-body-sm font-mono bg-td-secondary',
);
const SHORTCUT_KEY_CLASS = 'px-td-2 border border-solid border-td-stroke rounded-td-sm';

export const EditorPanel: FC<Props> = ({ editor, framework, initialSource, compiling, edited, canReset, onChange, onRun, onReset }) => {
  const runtime = RUNTIMES[framework];
  const isReact = framework === 'react';
  const dependencies = [runtime.package, libraryPackage(framework), iconsPackage(framework)];
  if (isReact) dependencies.push('react-dom');
  if (framework === 'vue') dependencies.push('@vue/composition-api');

  return (
    <div className="editor-panel">
      <div className={classNames(
        BAR_CLASS,
        'font-semibold min-h-td-comp-xl text-td-primary',
        'border-b border-b-solid border-td-stroke',
      )}
      >
        <div className="inline-flex gap-td-2 items-center">
          <span>{isReact ? 'Demo.tsx' : 'Demo.vue'}</span>
          <TooltipIcon
            icon={<InfoCircleIcon />}
            tooltip={(
              <div className={classNames(
                'flex flex-col gap-td-4 max-w-[320px]',
                'text-td-body-sm font-normal font-sans',
              )}
              >
                <p>{SOURCE_HINTS[framework]}</p>
                <p>可导入的依赖：</p>
                <ul className="ps-td-5 list-disc">
                  {dependencies.map(dependency => <li key={dependency}><code>{dependency}</code></li>)}
                </ul>
                <p>组件库样式自动加载。</p>
              </div>
            )}
          />
        </div>
        {edited && <Tag size="small" theme="warning" variant="light">有未运行的修改</Tag>}
        <TooltipIcon
          className="editor-panel__reset"
          disabled={compiling || !canReset}
          icon={<RollbackIcon />}
          tooltip="还原示例"
          onClick={onReset}
        />
      </div>
      <SourceEditor editor={editor} framework={framework} initialSource={initialSource} onChange={onChange} onRun={onRun} />
      <div className={classNames(
        BAR_CLASS,
        'min-h-td-comp-m whitespace-nowrap justify-between text-td-secondary',
        'border-t border-t-solid border-td-stroke',
      )}
      >
        <span>{`${isReact ? 'React' : 'Vue'} ${runtime.version}`}</span>
        <span>
          <kbd className={SHORTCUT_KEY_CLASS}>⌘</kbd>
          {' '}
          +
          {' '}
          <kbd className={SHORTCUT_KEY_CLASS}>Enter</kbd>
          {' '}
          运行
        </span>
      </div>
    </div>
  );
};
