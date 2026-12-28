import { createSourceFile, DiagnosticCategory, flattenDiagnosticMessageText, forEachChild, isCallExpression, isIdentifier, isStringLiteralLike, JsxEmit, ModuleKind, ScriptKind, ScriptTarget, transpileModule } from 'typescript';

import { guardLoops } from './guard';

import type { Node } from 'typescript';
import type { CompiledExample } from '../../../../common/config';
import type { Framework } from '../../../../common/framework';

export type { CompilationState, CompileRequest, CompileResult } from './types';

function transpile(source: string, filename: string) {
  const { diagnostics = [], outputText } = transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      jsx: JsxEmit.ReactJSX,
      module: ModuleKind.CommonJS,
      target: ScriptTarget.ES2022,
    },
    // Vue 单文件脚本以 TypeScript 文件名交给编译器，以解析类型语法
    fileName: filename === 'Demo.vue' ? 'Demo.vue.ts' : filename,
    reportDiagnostics: true,
    transformers: { before: [guardLoops] },
  });
  const errors = diagnostics.filter(diagnostic => diagnostic.category === DiagnosticCategory.Error);

  if (errors.length) {
    throw new Error(errors.map(({ file, messageText, start }) => {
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

/**
 * 构建和在线编辑共用同一份转译与依赖分析逻辑
 */
export async function compileExample(source: string, framework: Framework): Promise<CompiledExample> {
  if (framework === 'react') {
    const javascript = transpile(source, 'Demo.tsx');

    return {
      dependencies: findDependencies(javascript),
      framework,
      javascript,
      source,
    };
  }

  const { compileVue, compileVue27 } = await import('./vue');

  function compile(result: ReturnType<typeof compileVue>) {
    const { css, render, script } = result;
    const code = transpile(script, 'Demo.vue');
    // Vue 2 的 with 渲染函数必须在 TypeScript 生成的严格模式之外
    const javascript = render ? `(function(){\n${code}\n})();\n${render}` : code;

    return {
      css,
      dependencies: findDependencies(javascript),
      javascript,
    };
  }

  if (framework !== 'vue') {
    return {
      ...compile(compileVue(source, framework)),
      framework,
      source,
    };
  }

  let vue26;
  let vue26Error;
  let vue27;
  let vue27Error;

  try {
    vue26 = compile(compileVue(source, framework));
  } catch (error) {
    vue26Error = error instanceof Error ? error.message : String(error);
  }

  try {
    vue27 = compile(compileVue27(source));
  } catch (error) {
    vue27Error = error instanceof Error ? error.message : String(error);
  }

  const result = vue26 ?? vue27;
  if (!result) throw new Error(vue27Error ?? vue26Error);
  return {
    ...result,
    framework,
    source,
    vue26Error,
    vue27,
    vue27Error,
  };
}
