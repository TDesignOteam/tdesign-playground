import { Readable } from 'node:stream';
import { spec } from 'node:test/reporters';
import { stripVTControlCharacters } from 'node:util';

import type { TestEvent } from 'node:test/reporters';

/**
 * 按文件展示测试进度并保留一次运行的总统计
 */
export default async function* reporter(source: AsyncIterable<TestEvent>) {
  let hasGroup = false;
  let skipWarningHint = false;

  for await (const chunk of Readable.from(source).compose(new spec())) {
    for (const line of chunk.toString().split(/(?<=\n)/u)) {
      const text = stripVTControlCharacters(line);

      if (skipWarningHint) {
        skipWarningHint = false;
        if (/^\(Use .*--trace-warnings.* to show where the warning was created\)\s*$/u.test(text)) {
          continue;
        }
      }

      // 本地 Node.js 会为 MockTimers 输出实验性提示，仅收起该提示及紧随的说明
      if (/^\(node:\d+\) ExperimentalWarning: The MockTimers API\b/u.test(text)) {
        skipWarningHint = true;
        continue;
      }

      // 文件分组使用根级 suite，省略其通过行，保留组内用例和失败详情
      if (/^✔ /u.test(text)) continue;
      if (/^ℹ (?:suites \d+|(?:cancelled|skipped|todo) 0)\s*$/u.test(text)) continue;

      if (/^▶ /u.test(text)) {
        if (hasGroup) yield '\n';
        hasGroup = true;
      }

      if (/^ℹ tests /u.test(text)) yield '\n';
      yield line;
    }
  }
}
