import classNames from 'classnames';
import { InfoCircleIcon, RollbackIcon } from 'tdesign-icons-react';
import { Button, Tag, Tooltip } from 'tdesign-react';

import { SourceEditor } from '../SourceEditor';

import styles from './index.module.css';

import type { FC, MutableRefObject } from 'react';
import type { EditorView } from 'codemirror';

interface Props {
  canReset: boolean;
  compiling: boolean;
  edited: boolean;
  editor: MutableRefObject<EditorView | null>;
  initialSource: string;
  onChange: (source: string) => void;
  onReset: () => void;
  onRun: () => void;
}

export const EditorPanel: FC<Props> = ({ editor, initialSource, compiling, edited, canReset, onChange, onRun, onReset }) => {
  return (
    <div className={styles.editorCard}>
      <div className={classNames(
        styles.editorBar,
        styles.editorHeader,
        'font-semibold min-h-td-comp-xl text-td-primary',
      )}
      >
        <span className="inline-flex gap-td-2 items-center">
          <span>Demo.tsx</span>
          <Tooltip
            content={(
              <div className="text-td-body-sm font-normal font-sans flex flex-col gap-td-4 max-w-[320px]">
                <p>可直接导入的依赖：</p>
                <ul className="ps-td-5 list-disc">
                  <li>
                    <code>react</code>
                    、
                    <code>react-dom</code>
                  </li>
                  <li><code>tdesign-react</code></li>
                  <li><code>tdesign-icons-react</code></li>
                </ul>
                <p>组件样式将自动加载，代码区域应避免样式导入，例如：</p>
                <code className="block whitespace-pre-wrap wrap-anywhere">import 'tdesign-react/es/style/index.css';</code>
                <p>其它依赖及本地文件暂不支持导入。</p>
              </div>
            )}
            placement="bottom-left"
          >
            <Button icon={<InfoCircleIcon />} shape="square" size="small" variant="text" />
          </Tooltip>
        </span>
        {edited && <Tag size="small" theme="warning" variant="light">有未运行的修改</Tag>}
        <Button
          className="ms-auto flex-none"
          disabled={compiling || !canReset}
          icon={<RollbackIcon />}
          size="small"
          tag="button"
          variant="text"
          onClick={onReset}
        >
          还原示例
        </Button>
      </div>
      <SourceEditor editor={editor} initialSource={initialSource} onChange={onChange} onRun={onRun} />
      <div className={classNames(
        styles.editorBar,
        styles.editorFooter,
        'min-h-td-comp-m whitespace-nowrap justify-between text-td-secondary',
      )}
      >
        <span>React 18.3.1</span>
        <span>
          <kbd>⌘</kbd>
          {' '}
          +
          {' '}
          <kbd>Enter</kbd>
          {' '}
          运行
        </span>
      </div>
    </div>
  );
};
