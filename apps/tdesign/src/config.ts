import manifest from '../package.json' with { type: 'json' };

import type { Environment } from '@playground/common';

const dependency = /^\/((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*@[~^]?\d+\.\d+\.\d+)\?target=es2022$/;
const entry = { script: 'dist/tdesign.min.js', style: 'dist/tdesign.min.css' };

function environment(framework: Environment['framework'], version: string, example: string): Environment {
  const packageName = 'tdesign-' + framework;
  const repository = 'Tencent/' + packageName;
  const icons = { file: 'dist/index.min.js', name: 'tdesign-icons-' + framework };
  const chat = framework !== 'vue' ? '@tdesign-' + framework + '/chat' : undefined;

  return {
    entry,
    exampleFile: './assets/examples/' + example,
    framework,
    icons,
    minRelease: '1.0.0',
    optional: [...(chat ? [chat] : []), '@tdesign/*'],
    packageName,
    repository,
    version,

    bundleImport(path) {
      return dependency.exec(path)?.[1];
    },

    extension(name, repo) {
      if (repo && !/^(Tencent|TDesignOteam)\/tdesign-[a-z0-9-]+$/.test(repo)) return;
      if (name === icons.name) return { repo: 'Tencent/tdesign-icons', title: 'Icons' };

      if (name === chat) {
        const assets = framework === 'vue-next' ? { libraryImport: 'es/config-provider/hooks', style: 'es/style/index.css' } : {};
        return { repo: repository, title: 'Chat', ...assets };
      }

      if (!/^@tdesign\/[a-z0-9][a-z0-9_-]*$/.test(name)) return;

      const title = name.slice('@tdesign/'.length);

      if (/^web-components(?:-chat)?$/.test(title)) {
        return { repo: 'TDesignOteam/tdesign-web-components', title };
      }
      return { repo, title, verifyRepository: true };
    },
  };
}

export const project = {
  environments: [
    environment('vue-next', manifest.devDependencies['tdesign-vue-next'], 'VueNext.vue'),
    environment('vue', manifest.devDependencies['tdesign-vue'], 'Vue.vue'),
    environment('react', manifest.dependencies['tdesign-react'], 'React.tsx'),
  ],
  name: 'TDesign',
  storagePrefix: 'tdesign-playground',
};
