import { useEffect, useRef, useState } from 'react';

import type { Framework } from '../../common/framework';
import type { CompiledDemo, CompileRequest, CompileResult } from '../types';

type RunTrigger = 'automatic' | 'manual';
type Run = CompiledDemo & { trigger: RunTrigger };

export function useCompiler(framework: Framework, initialSource: string, blocked: boolean) {
  const compiler = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const requestTrigger = useRef<RunTrigger>('automatic');
  const [run, setRun] = useState<Run | null>(null);
  const [compiling, setCompiling] = useState(!blocked);
  const [error, setError] = useState('');

  function compile(source: string, trigger: RunTrigger) {
    if (!compiler.current) return;
    setCompiling(true);
    setError('');
    requestTrigger.current = trigger;
    const request: CompileRequest = { id: ++requestId.current, framework, source };
    compiler.current.postMessage(request);
  }

  useEffect(() => {
    const worker = new Worker(new URL('../workers/compiler.worker.ts', import.meta.url), { type: 'module' });
    compiler.current = worker;
    worker.onmessage = ({ data }: MessageEvent<CompileResult>) => {
      if (data.id !== requestId.current) return;
      setCompiling(false);
      if ('error' in data) setError(data.error);
      else setRun({ ...data, trigger: requestTrigger.current });
    };
    worker.onerror = (event) => {
      setCompiling(false);
      setError(event.message || '无法加载示例编译器。请刷新页面重试。');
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
  }, [initialSource, blocked, framework]);

  return { run, compiling, error, compile };
}
