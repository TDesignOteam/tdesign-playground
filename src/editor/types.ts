export interface CompileRequest {
  id: number;
  source: string;
}

export interface CompiledDemo extends CompileRequest {
  dependencies: string[];
  javascript: string;
}

export type CompileResult = CompiledDemo | { error: string; id: number };
