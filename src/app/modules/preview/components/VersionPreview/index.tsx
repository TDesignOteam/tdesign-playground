import classNames from 'classnames';
import { Alert } from 'tdesign-react';

import { libraryPackage } from '@common/framework';

import { PreviewLoading } from '../PreviewLoading';
import { usePreview } from './usePreview';

import type { FC } from 'react';
import type { PreviewOptions } from './usePreview';

import './index.less';

interface Props extends Pick<PreviewOptions, 'previewId' | 'refreshPkg' | 'version'> {
  locked: boolean;
  panelNumber?: string;
  waiting: boolean;
}

export const VersionPreview: FC<Props> = ({ locked, panelNumber, waiting, ...preview }) => {
  const { builtin, themeMode, assets, compiling, error, frame, framework, hasCompiled, label, status, runPreview } = usePreview({
    ...preview,
    blocked: waiting || locked,
  });

  const title = panelNumber ? `预览 ${panelNumber}` : '预览';

  if (builtin && !compiling && !error) {
    return (
      <div className="version-preview">
        <iframe
          className="border-none flex-1 h-0 w-full block"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts"
          src={`${import.meta.env.BASE_URL}example-${framework}.html#${themeMode}`}
          title={`${title} · ${libraryPackage(framework)} ${label}`}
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
      {assets && <div className="version-preview__notice">代码沙盒 · 敏感框点击填入或清空模拟值，请勿输入真实信息</div>}
      {assets && status !== 'error' && status !== 'timeout' && (
        <iframe
          ref={frame}
          className="border-none flex-1 h-0 w-full block"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts"
          src={`${import.meta.env.BASE_URL}preview.html`}
          title={`${title} · ${libraryPackage(framework)} ${label}`}
          onLoad={runPreview}
        />
      )}
      {loadingText && <PreviewLoading text={loadingText} />}
      {!hasCompiled && !compiling && <p className="p-td-5 flex-1 grid place-items-center text-td-secondary">运行后将在此显示预览</p>}
      {error && (
        <Alert
          className="flex-none max-h-[40%] overflow-auto"
          message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{error}</pre>}
          theme="error"
        />
      )}
      {status === 'timeout' && (
        <Alert
          className="flex-none max-h-[40%] overflow-auto"
          message="预览未响应，请点击右上角的 “重新运行” 按钮"
          theme="warning"
        />
      )}
    </div>
  );
};
