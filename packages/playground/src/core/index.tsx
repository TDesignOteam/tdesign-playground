import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { ErrorCircleIcon } from 'tdesign-icons-react';
import { Button } from 'tdesign-react';

import { Automation } from '@playground/core/modules/automation';
import { parseShare } from '@playground/core/modules/share';

import { App } from './App';
import { PlaygroundContext } from './context';
import { resolveEnvironment } from './navigation';

import type { Environment, PlaygroundConfig } from '@playground/common/config';
import type { Framework } from '@playground/common/framework';
import type { ShareSnapshot } from '@playground/core/modules/share';

import './index.less';

/**
 * 按项目配置挂载工作区，返回卸载函数
 */
export function createPlayground(container: HTMLElement, project: PlaygroundConfig) {
  const { environments } = project;
  if (!environments.length) throw new Error('请至少配置一个运行环境');
  for (const env of environments) {
    if (!Object.hasOwn(project.examples, env.exampleFile)) {
      throw new Error('缺少示例文件 ' + env.exampleFile);
    }
  }

  const root = createRoot(container);
  const imports = new Map<Framework, string[]>();
  const preferenceKey = project.storagePrefix + '-framework';

  let activeKey: string | undefined;
  let preference: string | null = null;
  let revision = 0;

  try {
    preference = localStorage.getItem(preferenceKey);
  } catch {
    // 禁用存储时使用项目默认环境
  }

  async function openWorkspace() {
    const url = new URL(location.href);
    const hash = url.hash.startsWith('#share') ? url.hash : '';
    const requestedFramework = url.searchParams.get('framework');

    const key = url.search + hash;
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
            <Button
              href={url.pathname}
              size="large"
            >
              打开默认工作区
            </Button>
          </section>
        </main>,
      );
    }

    if (!hash && requestedFramework?.includes('?')) {
      const message = '链接的参数分隔符有误';
      return showError(message);
    }

    if (!hash && url.searchParams.has('pr')) return showError('仅凭 PR 编号无法加载示例，请使用完整分享链接');

    const result = hash ? await parseShare(hash, environments, requestedFramework) : undefined;
    if (key !== activeKey) return;
    if (result && 'error' in result) return showError(result.error);

    const environment = result?.environment ?? resolveEnvironment(environments, requestedFramework, preference);
    if (!environment) return showError('当前项目不支持所选框架');

    const switchFramework = (framework: Framework, packages: string[]) => {
      if (!hash && !automation) imports.set(environment.framework, packages);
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
      // 自动化加载的示例可能与地址栏中的框架不同
      activeKey = undefined;
      openWorkspace();
    };

    function render(current: Environment, snapshot?: ShareSnapshot, warning?: string) {
      root.render(
        <PlaygroundContext.Provider value={{
          ...project,
          automation,
          switchFramework,
        }}
        >
          <App
            key={++revision}
            environment={current}
            packages={snapshot ? undefined : imports.get(current.framework)}
            snapshot={snapshot}
            warning={warning}
          />
        </PlaygroundContext.Provider>,
      );
    }

    const automation = url.searchParams.get('automation') === '1' && !result?.warning
      ? new Automation(environments, (current, snapshot) => {
          // 确保紧随 load 的调用绑定到新工作区
          flushSync(() => render(current, snapshot));
        })
      : undefined;

    render(environment, result?.snapshot, result?.warning);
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
