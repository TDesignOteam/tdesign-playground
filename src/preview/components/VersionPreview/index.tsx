import { Alert, Loading } from 'tdesign-react';

import { libraryPackage } from '../../../common/framework';
import { usePreview } from '../../hooks';

import type { FC } from 'react';
import type { PreviewOptions } from '../../hooks';

interface Props extends PreviewOptions {
  panelNumber: string;
}

export const VersionPreview: FC<Props> = (props) => {
  const { frame, assets, status, error, label, loadPreview } = usePreview(props);
  const { blocked, framework, panelNumber, run } = props;
  return (
    <div className="flex flex-1 flex-col min-h-0 relative bg-td-container">
      {assets && (
        <iframe
          ref={frame}
          className="border-none flex-1 h-0 w-full block"
          sandbox="allow-scripts"
          src={`${import.meta.env.BASE_URL}preview.html`}
          title={`预览面板 ${panelNumber} · ${libraryPackage(framework)} ${label}`}
          onLoad={loadPreview}
        />
      )}
      {run && status === 'loading' && (
        <div className="grid inset-0 place-items-center absolute z-1 bg-td-container">
          <Loading size="32px" text={assets ? '正在渲染预览' : `正在加载 ${label}`} />
        </div>
      )}
      {status === 'ready' && blocked && (
        <div className="grid inset-0 place-items-center absolute z-1 bg-td-container">
          <Loading size="32px" text="等待其他面板就绪" />
        </div>
      )}
      {!run && <p className="p-td-5 text-td-secondary">等待运行示例</p>}
      {error && <Alert className="flex-none max-h-[40%] overflow-auto" message={<pre className="text-td-body-sm whitespace-pre-wrap wrap-anywhere">{error}</pre>} theme="error" />}
      {status === 'timeout' && (
        <Alert
          className="flex-none max-h-[40%] overflow-auto"
          message="预览未响应，可点击重新加载图标"
          theme="warning"
        />
      )}
    </div>
  );
};
