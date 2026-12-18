import { createRoot } from 'react-dom/client';

import { parseShare, shareHash } from '@app/modules/share';

import { App } from './App';
import { resolveEnvironment } from './navigation';
import { ProjectContext } from './project';

import type { Framework } from '@common/framework';
import type { PlaygroundConfig } from '@common/project';

/**
 * 按项目配置挂载工作区，返回卸载函数
 */
export function createPlayground(container: HTMLElement, project: PlaygroundConfig) {
  const { environments } = project;
  if (!environments.length) throw new Error('请至少配置一个运行环境。');
  for (const env of environments) {
    if (!Object.hasOwn(project.examples, env.exampleFile)) throw new Error('缺少示例文件 ' + env.exampleFile);
  }

  const root = createRoot(container);
  const imports = new Map<Framework, string[]>();
  const preferenceKey = project.storagePrefix + '-framework';
  let activeKey: string | undefined;
  let preference: string | null = null;

  try {
    preference = localStorage.getItem(preferenceKey);
  } catch {
    // 禁用存储时使用项目默认环境。
  }

  async function openWorkspace() {
    const url = new URL(location.href);
    const hash = shareHash(url.hash);
    const requested = url.searchParams.get('framework');
    const environment = resolveEnvironment(environments, requested, Boolean(hash), preference);
    const key = (environment?.framework ?? 'invalid') + ':' + hash;
    if (key === activeKey) return;

    activeKey = key;
    const result = await parseShare(hash, environment);
    if (key !== activeKey) return;

    if (url.searchParams.has('pr')) {
      const review = result.snapshot?.review;

      if (review) {
        url.searchParams.set('pr', String(review.number));
      } else {
        url.searchParams.delete('pr');
      }

      history.replaceState(history.state, '', url);
    }

    const current = environment ?? environments[0];

    function switchFramework(framework: Framework, packages: string[]) {
      if (!hash) imports.set(current.framework, packages);
      preference = framework;
      try {
        localStorage.setItem(preferenceKey, framework);
      } catch {
        // 仅保留本次会话的选择。
      }

      const next = new URL(location.href);
      next.searchParams.set('framework', framework);
      next.searchParams.delete('pr');
      next.hash = '';
      history.replaceState(history.state, '', next);
      openWorkspace();
    }

    root.render(
      <ProjectContext.Provider value={{ ...project, switchFramework }}>
        <App key={key} environment={current} packages={hash ? undefined : imports.get(current.framework)} {...result} />
      </ProjectContext.Provider>,
    );
  }

  openWorkspace();
  addEventListener('hashchange', openWorkspace);
  addEventListener('popstate', openWorkspace);

  return () => {
    activeKey = undefined;
    removeEventListener('hashchange', openWorkspace);
    removeEventListener('popstate', openWorkspace);
    root.unmount();
  };
}
