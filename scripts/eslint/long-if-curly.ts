import type { Rule } from 'eslint';

/**
 * 为超过长度阈值的单行 if 补充花括号
 */
export default {
  meta: {
    type: 'suggestion',
    docs: { description: '超过长度阈值的单行 if 必须使用花括号' },
    defaultOptions: [{ maxLength: 100 }],
    fixable: 'code',
    messages: { missingCurlyAfterCondition: 'Expected { after \'if\' condition.' },
    schema: [{
      type: 'object',
      properties: { maxLength: {
        type: 'integer',
        minimum: 1,
      } },
      additionalProperties: false,
    }],
  },

  create(context) {
    const { sourceCode } = context;
    const { maxLength = 100 } = context.options[0] ?? {};

    return {
      IfStatement(node) {
        if (node.alternate || node.consequent.type === 'BlockStatement') return;

        const { start, end } = node.loc!;
        if (start.line !== end.line) return;

        const line = sourceCode.lines[end.line - 1].slice(0, end.column);
        if ([...line].length <= maxLength) return;

        context.report({
          node,
          loc: node.consequent.loc!,
          messageId: 'missingCurlyAfterCondition',

          fix(fixer) {
            return fixer.replaceText(node.consequent, `{\n${sourceCode.getText(node.consequent)}\n}`);
          },
        });
      },
    };
  },
} satisfies Rule.RuleModule;
