import scheduler from 'scheduler/package.json' with { type: 'json' };

import { COMPOSITION_API_VERSION, isVue27, RUNTIMES } from './framework';

import type { Framework } from './framework';

export interface RuntimeFile {
  file: string;
  name: string;
  packageName: string;
  version: string;
}

export interface ReactRuntimeVersions {
  objectAssign?: string;
  scheduler: string;
}

export function vueRuntimeFiles(framework: Exclude<Framework, 'react'>, version: string): RuntimeFile[] {
  if (framework === 'vue') {
    return [
      {
        file: 'dist/vue.runtime.min.js',
        name: 'vue',
        packageName: 'vue',
        version,
      },
      ...(isVue27(version)
        ? []
        : [{
            file: 'dist/vue-composition-api.prod.js',
            name: '@vue/composition-api',
            packageName: '@vue/composition-api',
            version: COMPOSITION_API_VERSION,
          }]),
    ];
  }
  return [{
    file: 'dist/vue.runtime.global.prod.js',
    name: 'vue',
    packageName: 'vue',
    version,
  }];
}

export function reactRuntimeFiles(version: string, { objectAssign, scheduler: schedulerVersion }: ReactRuntimeVersions): RuntimeFile[] {
  const major = Number(version.split('.')[0]);
  // React 19 及之后的包只提供未压缩后缀的 production 产物
  const production = major >= 19 ? 'production.js' : 'production.min.js';

  return [
    {
      file: `cjs/react.${production}`,
      name: 'react',
      packageName: 'react',
      version,
    },
    {
      file: `cjs/react-jsx-runtime.${production}`,
      name: 'react/jsx-runtime',
      packageName: 'react',
      version,
    },
    {
      file: `cjs/scheduler.${production}`,
      name: 'scheduler',
      packageName: 'scheduler',
      version: schedulerVersion,
    },
    ...(objectAssign
      ? [{
          file: 'index.js',
          name: 'object-assign',
          packageName: 'object-assign',
          version: objectAssign,
        }]
      : []),
    {
      file: `cjs/react-dom.${production}`,
      name: 'react-dom',
      packageName: 'react-dom',
      version,
    },
    ...(major >= 19
      ? [{
          file: `cjs/react-dom-client.${production}`,
          name: 'react-dom/client',
          packageName: 'react-dom',
          version,
        }]
      : []),
  ];
}

/**
 * 默认版本的运行时文件，构建时复制到同源目录
 */
export function localRuntimeFiles(framework: Framework): RuntimeFile[] {
  // 默认 React 版本不低于 18，不需要 object-assign
  if (framework === 'react') {
    return reactRuntimeFiles(RUNTIMES.react.version, { scheduler: scheduler.version });
  }
  return vueRuntimeFiles(framework, RUNTIMES[framework].version);
}
