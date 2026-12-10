import { useEffect, useRef } from 'react';

import type { Framework } from '../../common/framework';
import type { CompilationState, CompileRequest, CompileResult, RunTrigger } from '../types';

export function useCompiler(
  framework: Framework,
  initialSource: string,
  blocked: boolean,
  update: (patch: Partial<CompilationState>) => void,
) {
  const compiler = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const requestTrigger = useRef<RunTrigger>('automatic');

  function compile(source: string, trigger: RunTrigger) {
    if (!compiler.current) return;
    update({ compiling: true, error: '' });
    requestTrigger.current = trigger;
    const request: CompileRequest = { id: ++requestId.current, framework, source };
    compiler.current.postMessage(request);
  }

  useEffect(() => {
    const worker = new Worker(new URL('../workers/compiler.worker.ts', import.meta.url), { type: 'module' });
    compiler.current = worker;
    worker.onmessage = ({ data }: MessageEvent<CompileResult>) => {
      if (data.id !== requestId.current) return;
      if ('error' in data) update({ compiling: false, error: data.error });
      else update({ compiling: false, run: { ...data, trigger: requestTrigger.current } });
    };
    worker.onerror = (event) => {
      update({ compiling: false, error: event.message || '无法加载示例编译器。请刷新页面重试。' });
    };
    if (!blocked) {
      requestTrigger.current = 'automatic';
      const request: CompileRequest = { id: ++requestId.current, framework, source: initialSource };
      worker.postMessage(request);
    }
    return () => {
      compiler.current = null;
      worker.terminate();
    };
  }, [initialSource, blocked, framework, update]);

  return compile;
}
