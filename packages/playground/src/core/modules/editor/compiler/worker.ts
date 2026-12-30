import { compileExample } from './index';

import type { CompileRequest, CompileResult } from './types';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = async ({ data }: MessageEvent<CompileRequest>) => {
  const { framework, id, refreshId, source } = data;

  try {
    const example = await compileExample(source, framework);

    self.postMessage({
      ...example,
      id,
      refreshId,
    } satisfies CompileResult);
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
      id,
    } satisfies CompileResult);
  }
};
