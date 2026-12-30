import manifest from '../package.json' with { type: 'json' };

import type { Environment, ProjectConfig } from '@tdesign/playground/common';

const dependency = /^\/((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*@[~^]?\d+\.\d+\.\d+)\?target=es2022$/;
const entry = {
  script: 'dist/tdesign.min.js',
  style: 'dist/tdesign.min.css',
};

function environment(framework: Environment['framework'], version: string, example: string, minRuntime: string, maxRuntime?: string): Environment {
  const packageName = 'tdesign-' + framework;
  const repository = 'Tencent/' + packageName;
  const icons = {
    file: 'dist/index.min.js',
    name: 'tdesign-icons-' + framework,
  };
  const chat = framework !== 'vue' ? '@tdesign-' + framework + '/chat' : undefined;

  return {
    entry,
    exampleFile: './examples/' + example,
    framework,
    icons,
    importScope: '@' + packageName,
    maxRuntime,
    minRelease: '1.0.0',
    minRuntime,
    optional: [...(chat ? [chat] : []), '@tdesign/*'],
    packageName,
    repository,
    runtimeVariants: framework === 'vue'
      ? [{
          maxRuntime: '3.0.0',
          minRuntime: '2.7.14',
          suffix: '-naruto',
          version: '2.7.16',
        }]
      : undefined,
    version,

    bundleImport(path) {
      return dependency.exec(path)?.[1];
    },

    extension(name, repo) {
      if (repo && !/^(Tencent|TDesignOteam)\/tdesign-[a-z0-9-]+$/.test(repo)) return;

      if (name === icons.name) {
        return {
          repo: 'Tencent/tdesign-icons',
          title: 'Icons',
        };
      }

      if (name === chat) {
        const assets = framework === 'vue-next'
          ? {
              libraryImport: 'es/config-provider/hooks',
              style: 'es/style/index.css',
            }
          : {};

        return {
          repo: repository,
          title: 'Chat',
          ...assets,
        };
      }

      if (!/^@tdesign\/[a-z0-9][a-z0-9_-]*$/.test(name)) return;

      const title = name.slice('@tdesign/'.length);

      if (/^web-components(?:-chat)?$/.test(title)) {
        return {
          repo: 'TDesignOteam/tdesign-web-components',
          title,
        };
      }
      return {
        repo,
        title,
        verifyRepository: true,
      };
    },
  };
}

export const project = {
  environments: [
    // 模板编译产物依赖的运行时导出从 Vue 3.2 提供
    environment('vue-next', manifest.devDependencies['tdesign-vue-next'], 'VueNext.vue', '3.2.0'),
    // tdesign-vue 的正式版依赖 Vue ~2.6.10 和独立的 Composition API 插件
    environment('vue', manifest.devDependencies['tdesign-vue'], 'Vue.vue', '2.6.10', '2.7.0'),
    // 自动 JSX 转换引用的 react/jsx-runtime 从 React 16.14 提供
    environment('react', manifest.dependencies['tdesign-react'], 'React.tsx', '16.14.0'),
  ],
  name: 'TDesign',
  storagePrefix: 'tdesign-playground',
} satisfies ProjectConfig;
