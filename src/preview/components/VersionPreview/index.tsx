import classNames from 'classnames';
import { Alert } from 'tdesign-react';
import { useShallow } from 'zustand/shallow';

import { libraryPackage } from '../../../common/framework';
import { usePreview } from '../../hooks';
import { usePreviewWorkspace } from '../../workspace';
import { PreviewLoading } from '../PreviewLoading';

import type { FC } from 'react';
import type { PreviewOptions } from '../../hooks';

interface Props extends Pick<PreviewOptions, 'previewId' | 'refreshPrPackage' | 'version'> {
  locked: boolean;
  panelNumber?: string;
  waiting: boolean;
}

export const VersionPreview: FC<Props> = (props) => {
  const { locked, panelNumber, waiting } = props;
  const { addPrPackage, compiling, connection, framework, run, themeMode } = usePreviewWorkspace(useShallow(state => ({
    addPrPackage: state.addPrPackage,
    compiling: state.compilation.compiling,
    connection: state.controls,
    framework: state.framework,
    run: state.compilation.run,
    themeMode: state.themeMode,
  })));
  const { frame, assets, status, error, label, loadPreview } = usePreview({
    ...props,
    blocked: waiting || locked,
    connection,
    framework,
    run,
    themeMode,
    onPrPackageLoaded: addPrPackage,
  });
  const title = panelNumber ? `预览 ${panelNumber}` : '预览';
  let loadingText: string | undefined;
  if (!run) {
    if (compiling) loadingText = '正在编译示例';
  } else if (status === 'loading') {
    loadingText = assets ? '正在渲染预览' : `正在加载 ${label}`;
  } else if (status === 'ready' && waiting) {
    loadingText = '等待其他面板就绪';
  }

  return (
    <div
      className={classNames(
        'flex flex-1 flex-col min-h-0 relative bg-td-container',
        { 'cursor-not-allowed': locked && !waiting && status === 'ready' },
      )}
    >
      {assets && (
        <iframe
          ref={frame}
          className="border-none flex-1 h-0 w-full block"
          sandbox="allow-scripts"
          src={`${import.meta.env.BASE_URL}preview.html`}
          title={`${title} · ${libraryPackage(framework)} ${label}`}
          onLoad={loadPreview}
        />
      )}
      {loadingText && <PreviewLoading text={loadingText} />}
      {!run && !compiling && <p className="p-td-5 flex-1 grid place-items-center text-td-secondary">点击「运行」预览示例</p>}
      {error && <Alert className="flex-none max-h-[40%] overflow-auto" message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{error}</pre>} theme="error" />}
      {status === 'timeout' && (
        <Alert
          className="flex-none max-h-[40%] overflow-auto"
          message="预览未响应，请点击右上角的运行按钮重试"
          theme="warning"
        />
      )}
    </div>
  );
};
