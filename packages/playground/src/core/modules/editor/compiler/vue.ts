import { createSourceFile, isImportDeclaration, isNamedImports, isStringLiteral, ScriptKind, ScriptTarget } from 'typescript';
import { compile, parseComponent } from 'vue-template-compiler/build.js';
import { compile as compile27 } from 'vue27-template-compiler/build.js';
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc';

import type { Framework } from '@playground/common/framework';

interface Block {
  attrs: Record<string, unknown>;
  content: string;
  lang?: string;
  module?: boolean | string;
  scoped?: boolean;
}

const FILENAME = 'Demo.vue';
// 每个 iframe 仅运行一个示例，可固定使用同一作用域标识
const SCOPE_ID = 'data-v-preview';
const COMPONENT = '_sfc_main';

function checkErrors(errors: unknown[]) {
  if (!errors.length) return;

  throw new Error(errors.map(error => error instanceof Error ? error.message : String(error)).join('\n'));
}

function checkBlock(block: Block | undefined, languages: string[]) {
  if (!block) return;
  if ('src' in block.attrs) throw new Error('示例代码需写在 Demo.vue 内。');
  if (block.lang && !languages.includes(block.lang)) {
    throw new Error(`预览暂不支持 lang="${block.lang}"。`);
  }
}

function compileStyles(styles: Block[]) {
  return styles.map((style) => {
    checkBlock(style, ['css']);
    if (style.module) throw new Error('预览暂不支持 CSS Modules。');
    if (!style.content.trim()) return '';

    const { code, errors } = compileStyle({
      filename: FILENAME,
      id: SCOPE_ID,
      scoped: style.scoped,
      source: style.content,
    });

    checkErrors(errors);
    return code;
  }).filter(Boolean).join('\n');
}

function compileVue2(source: string) {
  const descriptor = parseComponent(source, { pad: 'line' });
  if ('errors' in descriptor && Array.isArray(descriptor.errors)) checkErrors(descriptor.errors);
  const { script, styles, template } = descriptor;
  checkBlock(template, ['html']);
  checkBlock(script, ['js', 'ts']);
  if (!template?.content.trim() && !script?.content.trim()) {
    throw new Error('Demo.vue 需要 template 或 script。');
  }

  if (script && 'setup' in script.attrs) throw new Error('script setup 需要 Vue 2.7，请切换当前面板的运行时版本。');

  const renderOptions: string[] = [];

  if (template?.content.trim()) {
    const { errors, render, staticRenderFns } = compile(template.content);
    checkErrors(errors);
    // Vue 2 生成的渲染函数依赖非严格模式，在预览 iframe 内创建
    renderOptions.push(`options.render = function(){${render}};`);
    renderOptions.push(`options.staticRenderFns = [${staticRenderFns.map(fn => `function(){${fn}}`).join(',')}];`);
  }

  if (styles.some(style => style.scoped)) {
    renderOptions.push(`options._scopeId = ${JSON.stringify(SCOPE_ID)};`);
  }

  const compiled = `
    {
      const component = module.exports.default ??= {};
      const options = typeof component === 'function' ? component.options : component;
      ${renderOptions.join('\n  ')}
    }
  `;

  return {
    css: compileStyles(styles),
    render: compiled,
    script: script?.content ?? '',
  };
}

function checkVue27Script(source: string) {
  const file = createSourceFile('Demo.ts', source, ScriptTarget.ES2022, false, ScriptKind.TS);

  for (const statement of file.statements) {
    if (!isImportDeclaration(statement) || !isStringLiteral(statement.moduleSpecifier) || statement.moduleSpecifier.text !== 'vue') {
      continue;
    }

    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !isNamedImports(bindings)) continue;
    for (const binding of bindings.elements) {
      const name = (binding.propertyName ?? binding.name).text;
      if (name === 'withAsyncContext') throw new Error('Vue 2.7 不支持顶层 await。');
      if (['useModel', 'mergeModels', 'createPropsRestProxy'].includes(name)) {
        throw new Error('Vue 2.7 不支持该脚本宏，请使用 Vue 2.7 支持的语法。');
      }
    }
  }
}

export function compileVue27(source: string) {
  const { descriptor, errors } = parse(source, { filename: FILENAME });
  checkErrors(errors);
  const { script, scriptSetup, styles, template } = descriptor;
  checkBlock(template ?? undefined, ['html']);
  checkBlock(script ?? undefined, ['js', 'ts']);
  checkBlock(scriptSetup ?? undefined, ['js', 'ts']);

  if (!template?.content.trim() && !script?.content.trim() && !scriptSetup?.content.trim()) {
    throw new Error('Demo.vue 需要 template 或 script。');
  }

  // 脚本宏复用浏览器 SFC 编译器，模板仍由 Vue 2.7 编译器生成
  const compiled = script || scriptSetup
    ? compileScript(descriptor, {
        genDefaultAs: COMPONENT,
        id: SCOPE_ID,
        propsDestructure: false,
      })
    : undefined;
  if (compiled) checkVue27Script(compiled.content);
  const options = {
    bindings: compiled?.bindings,
    preserveWhitespace: true,
  };
  const result = template?.content.trim() ? compile27(template.content, options) : undefined;
  if (result) checkErrors(result.errors);
  const assignments = result
    ? [
        `options.render = function(){${result.render}};`,
        `options.staticRenderFns = [${result.staticRenderFns.map(fn => `function(){${fn}}`).join(',')}];`,
      ]
    : [];

  if (styles.some(style => style.scoped)) {
    assignments.push(`options._scopeId = ${JSON.stringify(SCOPE_ID)};`);
  }
  return {
    css: compileStyles(styles),
    render: `{ const component = module.exports.default; const options = typeof component === 'function' ? component.options : component; ${assignments.join('\n')} }`,
    script: (compiled?.content ?? `const ${COMPONENT} = {};`) + `\nexport default ${COMPONENT};`,
  };
}

function compileVue3(source: string) {
  const { descriptor, errors } = parse(source, { filename: FILENAME });
  checkErrors(errors);

  const { script, scriptSetup, styles, template } = descriptor;
  checkBlock(template ?? undefined, ['html']);
  checkBlock(script ?? undefined, ['js', 'ts']);
  checkBlock(scriptSetup ?? undefined, ['js', 'ts']);

  const scoped = styles.some(style => style.scoped);
  const parts = [script || scriptSetup
    ? compileScript(descriptor, {
      genDefaultAs: COMPONENT,
      id: SCOPE_ID,
      inlineTemplate: Boolean(scriptSetup),
      templateOptions: { transformAssetUrls: false },
    }).content
    : `const ${COMPONENT} = {};`];

  if (template && !scriptSetup) {
    const { code, errors } = compileTemplate({
      ast: template.ast,
      filename: FILENAME,
      id: SCOPE_ID,
      scoped,
      slotted: descriptor.slotted,
      source: template.content,
      transformAssetUrls: false,
    });

    checkErrors(errors);
    parts.push(code.replace(/^export function render\(/m, 'function _sfc_render('), `${COMPONENT}.render = _sfc_render;`);
  }

  if (scoped) parts.push(`${COMPONENT}.__scopeId = ${JSON.stringify(SCOPE_ID)};`);
  parts.push(`export default ${COMPONENT};`);
  return {
    css: compileStyles(styles),
    render: '',
    script: parts.join('\n'),
  };
}

export function compileVue(source: string, framework: Exclude<Framework, 'react'>) {
  return framework === 'vue' ? compileVue2(source) : compileVue3(source);
}
