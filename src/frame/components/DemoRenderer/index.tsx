import { useEffect } from 'react';
import { ErrorBoundary } from 'react-error-boundary';

import type { ComponentType, FC } from 'react';

interface Props {
  Demo: ComponentType;
  onError: (error: string) => void;
  onReady: () => void;
}

const MountedDemo: FC<Pick<Props, 'Demo' | 'onReady'>> = ({ Demo, onReady }) => {
  useEffect(onReady, [onReady]);
  return <Demo />;
};

export const DemoRenderer: FC<Props> = ({ Demo, onReady, onError }) => {
  return (
    <ErrorBoundary
      fallback={<p className="m-0 [color:var(--td-error-color,#9b2a42)]">预览发生运行错误</p>}
      onError={error => onError(String(error))}
    >
      <MountedDemo Demo={Demo} onReady={onReady} />
    </ErrorBoundary>
  );
};
