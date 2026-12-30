import { transform } from 'sucrase';

import type { ModuleScripts } from '../../../../../common/protocol';

declare const self: DedicatedWorkerGlobalScope;

// 仅转换模块语法，第三方代码与示例一样只在预览 iframe 内执行
self.onmessage = ({ data }: MessageEvent<ModuleScripts>) => {
  for (const [name, script] of Object.entries(data)) {
    data[name] = transform(script, {
      disableESTransforms: true,
      transforms: ['imports'],
    }).code;
  }

  self.postMessage(data);
};
