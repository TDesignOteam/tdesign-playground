import { useEffect, useRef, useState } from 'react';

import type { CompiledDemo, CompileRequest, CompileResult } from '../types';

export function useCompiler(initialSource: string, blocked: boolean) {
  const compiler = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const [run, setRun] = useState<CompiledDemo | null>(null);
  const [compiling, setCompiling] = useState(!blocked);
  const [error, setError] = useState('');

  function compile(source: string) {
    if (!compiler.current) return;
    setCompiling(true);
    setError('');
    const request: CompileRequest = { id: ++requestId.current, source };
    compiler.current.postMessage(request);
  }

  useEffect(() => {
    const worker = new Worker(new URL('../workers/compiler.worker.ts', import.meta.url), { type: 'module' });
    compiler.current = worker;
    worker.onmessage = ({ data }: MessageEvent<CompileResult>) => {
      if (data.id !== requestId.current) return;
      setCompiling(false);
      if ('error' in data) setError(data.error);
      else setRun(data);
    };
    worker.onerror = (event) => {
      setCompiling(false);
      setError(event.message || '无法加载 TSX 编译器。请刷新页面重试。');
    };
    if (!blocked) {
      const request: CompileRequest = { id: ++requestId.current, source: initialSource };
      worker.postMessage(request);
    }
    return () => {
      compiler.current = null;
      worker.terminate();
    };
  }, [initialSource, blocked]);

  return { run, compiling, error, compile };
}
