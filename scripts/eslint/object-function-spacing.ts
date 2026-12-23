import type { Rule } from 'eslint';

/**
 * 识别对象成员中跨行书写的函数定义
 */
function isMultilineFunction(node: Rule.Node) {
  if (node.type !== 'Property') return false;

  const value = node.value;
  if (value.type !== 'ArrowFunctionExpression' && value.type !== 'FunctionExpression') return false;
  return value.loc!.start.line !== value.loc!.end.line;
}

/**
 * 在对象的多行函数成员与相邻成员之间保留一个空行
 */
export default {
  meta: {
    type: 'layout',
    docs: { description: '对象中的多行函数成员前后保留一个空行' },
    fixable: 'whitespace',
    schema: [],
    messages: { expectedBlankLine: '多行函数成员与相邻成员之间应保留一个空行' },
  },

  create(context) {
    const { sourceCode } = context;
    const newline = sourceCode.text.match(/\r?\n/u)?.[0] ?? '\n';

    return {
      ObjectExpression(node) {
        for (let index = 1; index < node.properties.length; index++) {
          const previous = node.properties[index - 1];
          const next = node.properties[index];

          if (!isMultilineFunction(previous as Rule.Node) && !isMultilineFunction(next as Rule.Node)) {
            continue;
          }

          const comma = sourceCode.getTokenAfter(previous)!;
          let end = comma.range[1];
          let endLine = comma.loc.end.line;
          let start = next.range![0];
          let startLine = next.loc!.start.line;

          // 同行注释归属前一成员，独立成行的注释与后一成员保持相邻
          for (const token of sourceCode.getTokensBetween(comma, next, { includeComments: true })) {
            const location = token.loc!;
            const range = token.range!;

            if (location.start.line === endLine) {
              end = range[1];
              endLine = location.end.line;
            } else {
              start = range[0];
              startLine = location.start.line;
              break;
            }
          }

          if (startLine - endLine === 2) continue;

          const indent = sourceCode.lines[startLine - 1].match(/^\s*/u)![0];

          context.report({
            node: next,
            messageId: 'expectedBlankLine',
            fix: fixer => fixer.replaceTextRange([end, start], newline + newline + indent),
          });
        }
      },
    };
  },
} satisfies Rule.RuleModule;
