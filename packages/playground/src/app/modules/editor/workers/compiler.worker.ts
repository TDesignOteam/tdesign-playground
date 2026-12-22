import { compileExample } from './compile';

import type { CompileRequest, CompileResult } from '../types';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = async ({ data }: MessageEvent<CompileRequest>) => {
  const { id, refreshId, source, framework } = data;

  try {
    const example = await compileExample(source, framework);
    self.postMessage({ ...example, id, refreshId } satisfies CompileResult);
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) } satisfies CompileResult);
  }
};
