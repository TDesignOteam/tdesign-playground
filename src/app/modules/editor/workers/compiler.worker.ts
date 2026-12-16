import { createSourceFile, DiagnosticCategory, flattenDiagnosticMessageText, forEachChild, isCallExpression, isIdentifier, isStringLiteralLike, JsxEmit, ModuleKind, ScriptKind, ScriptTarget, transpileModule } from 'typescript';

import type { Node } from 'typescript';
import type { CompileRequest, CompileResult } from '../types';

declare const self: DedicatedWorkerGlobalScope;

function transpile(source: string, filename: string) {
  const { outputText, diagnostics = [] } = transpileModule(source, {
    // Vue 单文件脚本以 TypeScript 文件名交给编译器，以启用类型检查
    fileName: filename === 'Demo.vue' ? 'Demo.vue.ts' : filename,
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
    throw new Error(errors.map(({ file, start, messageText }) => {
      const position = file?.getLineAndCharacterOfPosition(start ?? 0);
      const prefix = position ? `${filename}:${position.line + 1}:${position.character + 1}  ` : '';
      return prefix + flattenDiagnosticMessageText(messageText, '\n');
    }).join('\n'));
  }
  return outputText;
}

function findDependencies(script: string) {
  // 从转译产物提取依赖，避免纯类型导入、注释和字符串触发资源下载
  const dependencies = new Set<string>();
  const javascript = createSourceFile('Demo.js', script, ScriptTarget.ES2022, false, ScriptKind.JS);

  function visit(node: Node) {
    if (isCallExpression(node) && isIdentifier(node.expression) && node.expression.text === 'require'
      && node.arguments.length === 1 && isStringLiteralLike(node.arguments[0])) {
      dependencies.add(node.arguments[0].text);
    }

    forEachChild(node, visit);
  }

  visit(javascript);
  return [...dependencies];
}

function postResult(result: CompileResult) {
  self.postMessage(result);
}

self.onmessage = async ({ data }: MessageEvent<CompileRequest>) => {
  const { id, source, framework } = data;

  try {
    if (framework === 'react') {
      const javascript = transpile(source, 'Demo.tsx');
      postResult({ ...data, javascript, dependencies: findDependencies(javascript) });
      return;
    }

    const { compileVue } = await import('./compileVue');
    const { css, script, render } = compileVue(source, framework);
    const code = transpile(script, 'Demo.vue');
    // Vue 2 的 with 渲染函数必须在 TypeScript 生成的严格模式之外。
    const javascript = render ? `(function(){\n${code}\n})();\n${render}` : code;
    postResult({ ...data, css, javascript, dependencies: findDependencies(javascript) });
  } catch (error) {
    postResult({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
