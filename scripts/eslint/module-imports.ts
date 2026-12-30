import { dirname, relative, resolve, sep } from 'node:path';

import type { Rule } from 'eslint';

const root = resolve(import.meta.dirname, '../../packages/playground/src');
const alias = '@playground/';

function sourcePath(file: string) {
  return relative(root, file).split(sep).join('/');
}

function moduleOf(path: string) {
  const [area, section, name] = path.split('/');
  if (section === 'modules') return [area, section, name].join('/');
  if (area === 'core' && ['components', 'store'].includes(section)) return area + '/' + section;
  if (area === 'common' && ['protocol', 'record'].includes(section)) return area + '/' + section;
  return area;
}

export default {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    schema: [],
    messages: { path: '请使用 {{path}}，跨模块使用别名，模块内部使用相对路径。' },
  },

  create(context) {
    const file = context.filename;
    const from = moduleOf(sourcePath(file));

    return {
      ':matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression) > Literal.source'(node: Rule.Node) {
        if (node.type !== 'Literal' || typeof node.value !== 'string') return;

        const value = node.value;
        const local = value.startsWith('.');
        if (!local && !value.startsWith(alias)) return;

        const dir = dirname(file);
        const target = local ? resolve(dir, value) : resolve(root, value.slice(alias.length));
        const path = sourcePath(target);
        // 包入口从 ./core 导出实现。@playground/core 本身指向包入口。
        if (!/^(core|common|iframe)\//.test(path)) return;

        const internal = from === moduleOf(path);
        if (internal === local) return;

        const rel = relative(dir, target).split(sep).join('/');
        const localPath = rel.startsWith('.') ? rel : './' + rel;
        const replacement = internal ? localPath : alias + path;

        context.report({
          node,
          messageId: 'path',
          data: { path: replacement },
          fix: fixer => fixer.replaceText(node, '\'' + replacement + '\''),
        });
      },
    };
  },
} satisfies Rule.RuleModule;
