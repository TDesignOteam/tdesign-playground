import { useCallback, useEffect, useRef } from 'react';

import type { CompiledExample } from '@playground/common/config';
import type { CompilationState, CompileRequest, CompileResult } from '../compiler';

export function useCompiler(
  example: CompiledExample,
  update: (patch: Partial<CompilationState>) => void,
) {
  const compiler = useRef<Worker | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const requestId = useRef(0);

  const compile = useCallback((source: string, refreshId = 0) => {
    const id = ++requestId.current;
    clearTimeout(deadline.current);

    if (source === example.source) {
      update({
        artifact: {
          ...example,
          id,
          refreshId,
        },
        compiling: false,
        error: '',
      });
      return id;
    }

    update({
      compiling: true,
      error: '',
    });

    let worker = compiler.current;
    const fail = (error: string) => {
      if (compiler.current !== worker || id !== requestId.current) return;

      clearTimeout(deadline.current);
      worker?.terminate();
      compiler.current = null;
      update({
        compiling: false,
        error: error || '无法加载示例编译器，请重试。',
      });
    };

    try {
      if (!worker) {
        worker = new Worker(new URL('../compiler/worker.ts', import.meta.url), { type: 'module' });
        compiler.current = worker;
        worker.onmessage = ({ data }: MessageEvent<CompileResult>) => {
          // 忽略已终止的编译器，以及被更新请求取代的结果
          if (compiler.current !== worker || data.id !== requestId.current) return;

          clearTimeout(deadline.current);
          if ('error' in data) {
            update({
              compiling: false,
              error: data.error,
            });
          } else {
            update({
              artifact: data,
              compiling: false,
            });
          }
        };
      }

      worker.onerror = event => fail(event.message);
      deadline.current = setTimeout(() => fail('编译超时，请精简源码后重试。'), 30_000);
      const request: CompileRequest = {
        framework: example.framework,
        id,
        refreshId,
        source,
      };

      worker.postMessage(request);
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
    return id;
  }, [example, update]);

  useEffect(() => () => {
    clearTimeout(deadline.current);
    compiler.current?.terminate();
    compiler.current = null;
  }, []);

  return compile;
}
