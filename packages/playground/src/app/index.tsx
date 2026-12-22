import { createRoot } from 'react-dom/client';
import { ErrorCircleIcon } from 'tdesign-icons-react';
import { Button } from 'tdesign-react';

import { parseShare } from '@app/modules/share';

import { App } from './App';
import { resolveEnvironment } from './navigation';
import { ProjectContext } from './project';

import type { Framework } from '@common/framework';
import type { PlaygroundConfig } from '@common/project';

import './index.less';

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
    // 禁用存储时使用项目默认环境
  }

  async function openWorkspace() {
    const url = new URL(location.href);
    const hash = url.hash.startsWith('#share') ? url.hash : '';
    const requestedFramework = url.searchParams.get('framework');
    const key = hash || url.search;
    if (key === activeKey) return;

    activeKey = key;

    function showError(message: string) {
      root.render(
        <main className="workspace-error">
          <section className="workspace-error__card">
            <span className="workspace-error__icon"><ErrorCircleIcon /></span>
            <div className="gap-td-2 grid">
              <h1 className="text-td-title-xl font-semibold text-td-primary">无法打开工作区</h1>
              <p className="text-td-body-lg text-td-secondary">{message}</p>
            </div>
            <Button href={url.pathname} size="large">打开默认工作区</Button>
          </section>
        </main>,
      );
    }

    if (!hash && requestedFramework?.includes('?')) {
      const message = '链接的参数分隔符有误。多个参数请用「&」分隔';
      const hasPr = requestedFramework.includes('?pr=') || url.searchParams.has('pr');
      return showError(hasPr ? message + '。打开 PR 示例需要完整的分享链接' : message);
    }

    if (!hash && url.searchParams.has('pr')) return showError('仅凭 PR 编号无法加载示例，请使用完整分享链接。');

    const result = hash ? await parseShare(hash, environments) : undefined;
    if (key !== activeKey) return;
    if (result && 'error' in result) return showError(result.error);

    const environment = result?.environment ?? resolveEnvironment(environments, requestedFramework, preference);
    if (!environment) return showError('当前项目不支持所选框架。');

    const switchFramework = (framework: Framework, packages: string[]) => {
      if (!hash) imports.set(environment.framework, packages);
      preference = framework;
      try {
        localStorage.setItem(preferenceKey, framework);
      } catch {
        // 仅保留本次会话的选择
      }

      const next = new URL(location.href);
      next.searchParams.set('framework', framework);
      next.searchParams.delete('pr');
      next.hash = '';
      history.replaceState(history.state, '', next);
      openWorkspace();
    };

    const hasOtherImports = [...imports].some(([framework, packages]) => framework !== environment.framework && packages.length > 0);

    root.render(
      <ProjectContext.Provider value={{ ...project, switchFramework, hasOtherImports }}>
        <App key={key} environment={environment} packages={hash ? undefined : imports.get(environment.framework)} snapshot={result?.snapshot} warning={result?.warning} />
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
