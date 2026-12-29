import classNames from 'classnames';
import { StopCircleStrokeFilledIcon } from 'tdesign-icons-react';
import { Alert, Button } from 'tdesign-react';

import { PreviewLoading } from '../PreviewLoading';
import { usePreview } from './usePreview';

import type { FC, ReactNode } from 'react';
import type { PreviewOptions } from './usePreview';

import './index.less';

interface Props extends Pick<PreviewOptions, 'previewId' | 'version'> {
  locked: boolean;
  panelNumber?: string;
  waiting: boolean;
  onRetry: () => void;
}

export const VersionPreview: FC<Props> = ({ locked, panelNumber, waiting, onRetry, ...preview }) => {
  const title = panelNumber ? `预览 ${panelNumber}` : '预览';

  const {
    assets,
    catalogError,
    compiling,
    error,
    frame,
    hasCompiled,
    label,
    packageName,
    stalled,
    status,
    warning,
    dismissWarning,
    runPreview,
    stopPreview,
  } = usePreview({
    ...preview,
    blocked: waiting || locked,
  });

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
                    <Button
                      size="small"
                      variant="text"
                      onClick={onRetry}
                    >
                      重试
                    </Button>
                  </>
                )}
                theme="error"
              />
            )
          : <PreviewLoading text="正在解析最新版本" />}
      </div>
    );
  }

  let loadingText: string | undefined;

  if (!hasCompiled) {
    if (compiling) loadingText = '正在编译示例';
  } else if (status === 'loading') {
    loadingText = assets ? '正在渲染' : `正在加载 ${label}`;
  } else if (status === 'ready' && waiting && !stalled) {
    loadingText = '等待其它面板就绪';
  }

  let message: ReactNode;

  if (error) {
    message = <pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{error}</pre>;
  } else if (stalled) {
    message = (
      <div className="flex flex-wrap gap-td-4 items-center">
        <span>预览暂时无响应，可继续等待或</span>
        <Button
          icon={<StopCircleStrokeFilledIcon />}
          size="small"
          variant="outline"
          onClick={stopPreview}
        >
          停止预览
        </Button>
      </div>
    );
  } else if (status === 'timeout') {
    message = '预览未响应，请点击右上角的 “重新运行” 按钮';
  }
  return (
    <div className={classNames(
      'version-preview',
      { 'version-preview--locked': locked && !waiting && status === 'ready' },
    )}
    >
      {assets && status !== 'error' && status !== 'timeout' && (
        <iframe
          ref={frame}
          className="border-none flex-1 h-0 w-full block"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-forms"
          src={`${import.meta.env.BASE_URL}preview.html`}
          title={`${title} · ${packageName} ${label}`}
          onLoad={runPreview}
        />
      )}
      {loadingText && <PreviewLoading text={loadingText} />}
      {!hasCompiled && !compiling && <p className="p-td-5 flex-1 grid place-items-center text-td-secondary">运行后将在此显示预览</p>}
      {status === 'ready' && !stalled && warning && (
        <Alert
          key={warning}
          className="max-h-[40%] inset-x-0 bottom-0 absolute overflow-auto"
          closeBtn
          message={warning}
          theme="warning"
          onClosed={dismissWarning}
        />
      )}
      {message && (
        <Alert
          className="version-preview__alert flex-none max-h-[40%] overflow-auto"
          closeBtn={!stalled}
          message={message}
          theme={error ? 'error' : 'warning'}
        />
      )}
    </div>
  );
};
