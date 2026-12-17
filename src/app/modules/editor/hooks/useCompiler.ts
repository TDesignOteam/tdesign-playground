import { useCallback, useEffect, useRef } from 'react';

import type { Framework } from '@common/framework';
import type { CompilationState, CompileRequest, CompileResult } from '../types';

export function useCompiler(
  framework: Framework,
  update: (patch: Partial<CompilationState>) => void,
) {
  const compiler = useRef<Worker | null>(null);
  const requestId = useRef(0);

  const compile = useCallback((source: string, refreshId = 0) => {
    update({ compiling: true, error: '' });
    if (!compiler.current) {
      const worker = new Worker(new URL('../workers/compiler.worker.ts', import.meta.url), { type: 'module' });
      compiler.current = worker;
      worker.onmessage = ({ data }: MessageEvent<CompileResult>) => {
        // 忽略已终止的编译器，以及被更新请求取代的结果
        if (compiler.current !== worker || data.id !== requestId.current) return;

        if ('error' in data) {
          update({ compiling: false, error: data.error });
        } else {
          update({ compiling: false, artifact: data });
        }
      };

      worker.onerror = (event) => {
        if (compiler.current !== worker) return;

        update({ compiling: false, error: event.message || '无法加载示例编译器。请刷新页面重试。' });
      };
    }

    const request: CompileRequest = { id: ++requestId.current, framework, source, refreshId };
    compiler.current.postMessage(request);
  }, [framework, update]);

  useEffect(() => () => {
    compiler.current?.terminate();
    compiler.current = null;
  }, []);

  return compile;
}
