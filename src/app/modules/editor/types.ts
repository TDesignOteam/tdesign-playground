import type { Framework } from '@common/framework';

export interface CompileRequest {
  framework: Framework;
  id: number;
  refreshId: number;
  source: string;
}

export interface CompiledDemo extends CompileRequest {
  css?: string;
  dependencies: string[];
  javascript: string;
}

export type CompileResult = CompiledDemo | { error: string; id: number };

export interface CompilationState {
  artifact: CompiledDemo | null;
  compiling: boolean;
  error: string;
}
