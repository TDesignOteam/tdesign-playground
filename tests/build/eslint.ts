import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { ESLint, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import longIfCurly from '../../scripts/eslint/long-if-curly';
import moduleImports from '../../scripts/eslint/module-imports';
import objectFunctionSpacing from '../../scripts/eslint/object-function-spacing';

describe('eslint', () => {
  test('跨模块使用源码别名，同模块保留相对路径', () => {
    const filename = 'packages/playground/src/core/modules/share/example.ts';
    const errors = [{ messageId: 'path' }];
    const tester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

    tester.run('module-imports', moduleImports, {
      valid: [
        {
          filename,
          code: 'import \'./local\';',
        },
        {
          filename,
          code: 'import type { Recording } from \'@playground/common/record\';',
        },
        {
          filename: 'packages/playground/src/index.ts',
          code: 'export { createPlayground } from \'./core\';',
        },
      ],
      invalid: [
        {
          filename,
          code: 'import type { Recording } from \'../../../common/record\';',
          output: 'import type { Recording } from \'@playground/common/record\';',
          errors,
        },
        {
          filename,
          code: 'export * from \'../preview/utils\';',
          output: 'export * from \'@playground/core/modules/preview/utils\';',
          errors,
        },
        {
          filename,
          code: 'import(\'@playground/core/modules/share/framework\');',
          output: 'import(\'./framework\');',
          errors,
        },
      ],
    });
  });

  test('超长单行 if', () => {
    const tester = new RuleTester();
    const statement = 'if (ready) proceed();';
    const unicode = 'if (ready) act("😀");';
    const errors = [{ messageId: 'missingCurlyAfterCondition' }];
    const argument = 'x'.repeat(100 - 'if (ready) proceed("");'.length);

    tester.run('long-if-curly', longIfCurly, {
      valid: [
        statement,
        'if (ready) proceed("' + argument + '");',
        {
          code: statement,
          options: [{ maxLength: statement.length }],
        },
        {
          code: statement + ' // 尾部说明不计入长度',
          options: [{ maxLength: statement.length }],
        },
        {
          code: unicode,
          options: [{ maxLength: [...unicode].length }],
        },
        {
          code: 'if (ready) { proceed(); }',
          options: [{ maxLength: 1 }],
        },
        {
          code: 'if (ready)\n  proceed();',
          options: [{ maxLength: 1 }],
        },
        {
          code: 'if (ready) proceed(); else stop();',
          options: [{ maxLength: 1 }],
        },
      ],
      invalid: [
        {
          code: 'if (ready) proceed("' + argument + 'x");',
          output: 'if (ready) {\nproceed("' + argument + 'x");\n}',
          errors,
        },
        {
          code: statement,
          options: [{ maxLength: statement.length - 1 }],
          output: 'if (ready) {\nproceed();\n}',
          errors,
        },
        {
          code: '  ' + statement,
          options: [{ maxLength: statement.length }],
          output: '  if (ready) {\nproceed();\n}',
          errors,
        },
        {
          code: unicode,
          options: [{ maxLength: [...unicode].length - 1 }],
          output: 'if (ready) {\nact("😀");\n}',
          errors,
        },
        {
          code: 'if (ready) /* 保留 */ proceed(); // 保留',
          options: [{ maxLength: 20 }],
          output: 'if (ready) /* 保留 */ {\nproceed();\n} // 保留',
          errors,
        },
        {
          code: 'if (outer) if (inner) first(); else second();',
          options: [{ maxLength: 30 }],
          output: 'if (outer) {\nif (inner) first(); else second();\n}',
          errors,
        },
        {
          code: 'if (ready) proceed(' + 'argument, '.repeat(12) + 'last);',
          output: 'if (ready) {\nproceed(' + 'argument, '.repeat(12) + 'last);\n}',
          errors,
        },
      ],
    });
  });

  test('连续 switch 标签共用语句块，且所有分支语句位于块内', async () => {
    const eslint = new ESLint();

    for (const [branches, expected] of [
      ['case 1: case 2: { break; } default: { break; }', 0],
      ['case 1: break; default: break;', 2],
      ['case 1: { run(); } break;', 1],
    ] as const) {
      const [result] = await eslint.lintText(`switch (value) { ${branches} }`, { filePath: import.meta.filename });
      assert.equal(result.fatalErrorCount, 0);
      assert.equal(result.messages.filter(message => message.ruleId === 'no-restricted-syntax').length, expected, branches);
    }
  });

  test('对象函数成员间距', () => {
    const tester = new RuleTester();
    const error = { messageId: 'expectedBlankLine' };

    tester.run('object-function-spacing', objectFunctionSpacing, {
      valid: [
        '({ first: () => 1, second() { return 2; } })',
        '({ first: () => 1,\n\nsecond: () => 2 })',
        '({ values: [\n1, 2\n], count: 2 })',
        '({ run() {\ndone();\n},\n\nnext: true })',
        '({ run() {\ndone();\n}, // 尾注\n\n/** 后一成员 */\nnext: true })',
        'const { first, second = () => {\ndone();\n} } = value;',
        {
          code: '({ read: <T>(value: T) => {\nreturn value;\n},\n\ncount: 1 })',
          languageOptions: { parser: tseslint.parser },
        },
      ],
      invalid: [
        {
          code: '({ count: 0,\nread() {\nreturn 1;\n},\nreset: () => {} })',
          output: '({ count: 0,\n\nread() {\nreturn 1;\n},\n\nreset: () => {} })',
          errors: [error, error],
        },
        {
          code: '({ run() {\ndone();\n}, next: true })',
          output: '({ run() {\ndone();\n},\n\nnext: true })',
          errors: [error],
        },
        {
          code: '({ run() {\ndone();\n},\n\n\nnext: true })',
          output: '({ run() {\ndone();\n},\n\nnext: true })',
          errors: [error],
        },
        {
          code: '({ run() {\ndone();\n}, // 尾注\n/** 后一成员 */\nnext: true })',
          output: '({ run() {\ndone();\n}, // 尾注\n\n/** 后一成员 */\nnext: true })',
          errors: [error],
        },
        {
          code: '({ run() {\ndone();\n},\n...rest })',
          output: '({ run() {\ndone();\n},\n\n...rest })',
          errors: [error],
        },
        {
          code: '({ run() {\r\ndone();\r\n},\r\nnext: true })',
          output: '({ run() {\r\ndone();\r\n},\r\n\r\nnext: true })',
          errors: [error],
        },
        {
          code: '({ read: <T>(value: T) => {\nreturn value;\n},\ncount: 1 })',
          output: '({ read: <T>(value: T) => {\nreturn value;\n},\n\ncount: 1 })',
          languageOptions: { parser: tseslint.parser },
          errors: [error],
        },
      ],
    });
  });
});
