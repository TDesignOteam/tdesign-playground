import type { CompiledExample } from '@common/project';

export interface CompileRequest extends Pick<CompiledExample, 'framework' | 'source'> {
  id: number;
  refreshId: number;
}

export type CompiledDemo = CompileRequest & CompiledExample;

export type CompileResult = CompiledDemo | { error: string; id: number };

export interface CompilationState {
  artifact: CompiledDemo | null;
  compiling: boolean;
  error: string;
}
