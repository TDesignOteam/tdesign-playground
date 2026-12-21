import classNames from 'classnames';
import { Alert, Button } from 'tdesign-react';

import { PreviewLoading } from '../PreviewLoading';
import { usePreview } from './usePreview';

import type { FC } from 'react';
import type { PreviewOptions } from './usePreview';

import './index.less';

interface Props extends Pick<PreviewOptions, 'previewId' | 'version'> {
  locked: boolean;
  panelNumber?: string;
  waiting: boolean;
  onRetry: () => void;
}

export const VersionPreview: FC<Props> = ({ onRetry, locked, panelNumber, waiting, ...preview }) => {
  const { catalogError, builtin, themeMode, assets, compiling, error, frame, environment, hasCompiled, label, status, runPreview } = usePreview({
    ...preview,
    blocked: waiting || locked,
  });

  const title = panelNumber ? `预览 ${panelNumber}` : '预览';

  if (preview.version === 'latest') {
    return (
      <div className="version-preview">
        {catalogError
          ? (
              <Alert
                message={(
                  <>
                    无法解析 latest：
                    {catalogError}
                    <Button size="small" variant="text" onClick={onRetry}>重试</Button>
                  </>
                )}
                theme="error"
              />
            )
          : <PreviewLoading text="正在解析最新版本" />}
      </div>
    );
  }

  if (builtin && !compiling && !error) {
    return (
      <div className="version-preview">
        <iframe
          className="border-none flex-1 h-0 w-full block"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts"
          src={`${import.meta.env.BASE_URL}example-${environment.framework}.html#${themeMode}`}
          title={`${title} · ${environment.packageName} ${label}`}
        />
      </div>
    );
  }

  let loadingText: string | undefined;

  if (!hasCompiled) {
    if (compiling) loadingText = '正在编译示例';
  } else if (status === 'loading') {
    loadingText = assets ? '正在渲染' : `正在加载 ${label}`;
  } else if (status === 'ready' && waiting) {
    loadingText = '等待其它面板就绪';
  }
  return (
    <div
      className={classNames(
        'version-preview',
        { 'version-preview--locked': locked && !waiting && status === 'ready' },
      )}
    >
      {assets && status !== 'error' && status !== 'timeout' && (
        <iframe
          ref={frame}
          className="border-none flex-1 h-0 w-full block"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts"
          src={`${import.meta.env.BASE_URL}preview.html`}
          title={`${title} · ${environment.packageName} ${label}`}
          onLoad={runPreview}
        />
      )}
      {loadingText && <PreviewLoading text={loadingText} />}
      {!hasCompiled && !compiling && <p className="p-td-5 flex-1 grid place-items-center text-td-secondary">运行后将在此显示预览</p>}
      {error && (
        <Alert
          className="flex-none max-h-[40%] overflow-auto"
          closeBtn
          message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{error}</pre>}
          theme="error"
        />
      )}
      {status === 'timeout' && (
        <Alert
          className="flex-none max-h-[40%] overflow-auto"
          closeBtn
          message="预览未响应，请点击右上角的 “重新运行” 按钮"
          theme="warning"
        />
      )}
    </div>
  );
};
