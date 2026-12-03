import { createSourceFile, DiagnosticCategory, flattenDiagnosticMessageText, forEachChild, isCallExpression, isIdentifier, isStringLiteralLike, JsxEmit, ModuleKind, ScriptKind, ScriptTarget, transpileModule } from 'typescript';

import type { Node } from 'typescript';
import type { CompileRequest, CompileResult } from '../types';

declare const self: DedicatedWorkerGlobalScope;

function postResult(result: CompileResult) {
  self.postMessage(result);
}

self.onmessage = ({ data }: MessageEvent<CompileRequest>) => {
  const { id, source } = data;

  try {
    const { outputText, diagnostics = [] } = transpileModule(source, {
      fileName: 'Demo.tsx',
      reportDiagnostics: true,
      compilerOptions: {
        jsx: JsxEmit.ReactJSX,
        module: ModuleKind.CommonJS,
        target: ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    });
    const errors = diagnostics.filter(diagnostic => diagnostic.category === DiagnosticCategory.Error);

    if (errors.length) {
      postResult({
        id,
        error: errors.map(({ file, start, messageText }) => {
          const position = file?.getLineAndCharacterOfPosition(start ?? 0);
          const prefix = position ? `Demo.tsx:${position.line + 1}:${position.character + 1}  ` : '';
          return prefix + flattenDiagnosticMessageText(messageText, '\n');
        }).join('\n'),
      });
      return;
    }

    // 从转译产物提取依赖，避免纯类型导入、注释和字符串触发资源下载
    const dependencies = new Set<string>();
    const javascript = createSourceFile('Demo.js', outputText, ScriptTarget.ES2022, false, ScriptKind.JS);
    function visit(node: Node) {
      if (isCallExpression(node) && isIdentifier(node.expression) && node.expression.text === 'require'
        && node.arguments.length === 1 && isStringLiteralLike(node.arguments[0])) {
        dependencies.add(node.arguments[0].text);
      }
      forEachChild(node, visit);
    }
    visit(javascript);
    postResult({ id, source, javascript: outputText, dependencies: [...dependencies] });
  } catch (error) {
    postResult({ id, error: String(error) });
  }
};
