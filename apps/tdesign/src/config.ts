import manifest from '../package.json' with { type: 'json' };

import type { Environment } from '@playground/web';

const entry = { script: 'dist/tdesign.min.js', style: 'dist/tdesign.min.css', global: 'TDesign' };

function environment(framework: Environment['framework'], version: string, example: string): Environment {
  const packageName = 'tdesign-' + framework;
  const repository = 'Tencent/' + packageName;
  const icons = { name: 'tdesign-icons-' + framework, file: 'dist/index.min.js' };
  const chat = framework !== 'vue' ? '@tdesign-' + framework + '/chat' : undefined;

  return {
    framework,
    packageName,
    repository,
    version,
    exampleFile: './assets/examples/' + example,
    entry,
    icons,
    minRelease: '1.0.0',
    optional: [...(chat ? [chat] : []), '@tdesign/*'],
    extension(name, repo) {
      if (repo && !/^(Tencent|TDesignOteam)\/tdesign-[a-z0-9-]+$/.test(repo)) return;
      if (name === icons.name) return { title: 'Icons', repo: 'Tencent/tdesign-icons' };

      if (name === chat) {
        const assets = framework === 'vue-next' ? { style: 'es/style/index.css', libraryImport: 'es/config-provider/hooks' } : {};
        return { title: 'Chat', repo: repository, ...assets };
      }

      if (!/^@tdesign\/[a-z0-9][a-z0-9_-]*$/.test(name)) return;

      const title = name.slice('@tdesign/'.length);
      if (/^web-components(?:-chat)?$/.test(title)) return { title, repo: 'TDesignOteam/tdesign-web-components' };
      return { title, repo, verifyRepository: true };
    },
    bundleImport(path) {
      return /^\/omi@\^?7\.\d+\.\d+\?target=es2022$/.test(path) ? path.slice(1).split('?')[0].replace('^', '') : undefined;
    },
  };
}

export const project = {
  name: 'TDesign',
  storagePrefix: 'tdesign-playground',
  environments: [
    environment('vue-next', manifest.devDependencies['tdesign-vue-next'], 'VueNext.vue'),
    environment('vue', manifest.devDependencies['tdesign-vue'], 'Vue.vue'),
    environment('react', manifest.dependencies['tdesign-react'], 'React.tsx'),
  ],
};
