import { isShareSnapshot } from './modules/share';

import type { Environment } from '../common/config';
import type { createWorkspaceStore } from './store/workspace';

type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;

function takeReload(prefix: string): unknown {
  const key = prefix + '-hmr';

  try {
    const saved = sessionStorage.getItem(key);
    if (!saved) return;

    sessionStorage.removeItem(key);
    return JSON.parse(saved);
  } catch {
    // 存储不可用或快照损坏时按默认工作区启动
  }
}

/**
 * 只恢复当前地址和框架对应的一次热更新快照
 */
export function restoreWorkspace(prefix: string, environment: Environment) {
  const hot = import.meta.hot;
  if (!hot) return;

  const data: unknown = hot.data.workspace ?? takeReload(prefix);
  delete hot.data.workspace;
  if (!data || typeof data !== 'object' || !('url' in data) || data.url !== location.href) return;
  if (!('snapshot' in data) || !isShareSnapshot(data.snapshot, environment)) return;
  if (!('draft' in data) || typeof data.draft !== 'string') return;

  if (!('packages' in data) || !Array.isArray(data.packages) || !data.packages.every(item => typeof item === 'string')) {
    return;
  }
  return {
    draft: data.draft,
    packages: data.packages,
    snapshot: data.snapshot,
  };
}

/**
 * 模块更新时在内存中保留工作区，仅在整页热更新前写入会话存储
 */
export function preserveWorkspace(prefix: string, store: WorkspaceStore, example: string) {
  const hot = import.meta.hot;
  if (!hot) return;

  function capture() {
    const { comparison, compilation, draft, environment, initialSource, packages, panels, themeMode } = store.getState();
    // 未运行的草稿只恢复到编辑器，预览沿用最近一次成功编译的源码
    const source = compilation.artifact?.source ?? initialSource ?? example;

    return {
      draft: draft ?? source,
      packages,
      snapshot: {
        framework: environment.framework,
        panels,
        primaryId: comparison.primaryId,
        source,
        syncEnabled: comparison.enabled,
        theme: themeMode,
        visualDiff: comparison.visualDiff,
      },
      url: location.href,
    };
  }

  const beforeUpdate = () => {
    hot.data.workspace = capture();
  };

  function beforeReload({ path }: { path?: string }) {
    // 说明页等独立 HTML 的更新不会刷新工作区
    if (path?.endsWith('.html') && path !== '/index.html') return;

    try {
      sessionStorage.setItem(prefix + '-hmr', JSON.stringify(capture()));
    } catch {
      // 禁用存储或超出配额时不阻止开发服务刷新
    }
  }

  hot.on('vite:beforeUpdate', beforeUpdate);
  hot.on('vite:beforeFullReload', beforeReload);
  return () => {
    hot.off('vite:beforeUpdate', beforeUpdate);
    hot.off('vite:beforeFullReload', beforeReload);
    delete hot.data.workspace;
  };
}
