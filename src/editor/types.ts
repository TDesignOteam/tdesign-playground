import type { Framework } from '../common/framework';

export interface CompileRequest {
  framework: Framework;
  id: number;
  source: string;
}

export interface CompiledDemo extends CompileRequest {
  css?: string;
  dependencies: string[];
  javascript: string;
}

export type CompileResult = CompiledDemo | { error: string; id: number };

export type RunTrigger = 'automatic' | 'manual';

export interface CompilationState {
  compiling: boolean;
  error: string;
  run: (CompiledDemo & { trigger: RunTrigger }) | null;
}
