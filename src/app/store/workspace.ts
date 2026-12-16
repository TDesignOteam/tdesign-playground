import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/shallow';
import { createStore } from 'zustand/vanilla';

import { ComparisonController, WAITING_FOR_PANELS } from '@app/modules/comparison/controllers';
import { resolveVersion } from '@app/modules/preview/utils';
import { BUILTIN } from '@common/builtin';

import type { StoreApi } from 'zustand/vanilla';
import type { ComparisonState } from '@app/modules/comparison';
import type { CompilationState } from '@app/modules/editor';
import type { VersionCatalog } from '@app/modules/preview';
import type { Framework } from '@common/framework';
import type { ThemeMode } from '@common/theme';

interface WorkspacePanel {
  id: number;
  version?: string;
}

export interface ReviewContext {
  base: string;
  baseSha: string;
  headSha: string;
  number: number;
  repo: string;
  title: string;
}

export interface WorkspaceSettings {
  panels: WorkspacePanel[];
  primaryId: number;
  review?: ReviewContext;
  source: string;
  syncEnabled: boolean;
  visualDiff: boolean;
}

interface Options {
  blocked: boolean;
  comparison?: Partial<Pick<ComparisonState, 'enabled' | 'primaryId' | 'visualDiff'>>;
  framework: Framework;
  panels?: WorkspacePanel[];
  review?: ReviewContext;
  themeMode: ThemeMode;
}

type CatalogState = { catalog: VersionCatalog | null; error: string | null };

interface WorkspaceState {
  blocked: boolean;
  catalogRequested: boolean;
  catalogState: CatalogState;
  comparison: ComparisonState;
  compilation: CompilationState;
  controls: ComparisonController;
  framework: Framework;
  packages: string[];
  panels: WorkspacePanel[];
  review?: ReviewContext;
  themeMode: ThemeMode;
  addPkg: (source: string) => void;
  addPreview: () => number;
  removePreview: (id: number) => void;
  requestCatalog: () => void;
  setCatalog: (state: CatalogState) => void;
  updateCompilation: (patch: Partial<CompilationState>) => void;
  updateVersion: (id: number, version: string) => void;
}

export const WorkspaceContext = createContext<StoreApi<WorkspaceState> | null>(null);

export function createWorkspaceStore({ review, blocked, comparison, framework, panels = [1, 2].map(id => ({ id, version: BUILTIN[framework] })), themeMode }: Options) {
  // 已有面板编号可能不连续，后续编号从当前最大值继续
  let nextId = Math.max(...panels.map(panel => panel.id)) + 1;
  const initialComparison: ComparisonState = {
    enabled: false,
    reproducible: false,
    primaryId: panels[0].id,
    failedIds: [],
    revision: 0,
    pausedIds: [],
    waiting: comparison?.enabled ?? false,
    visualDiff: true,
    visualResult: null,
    visualStatus: WAITING_FOR_PANELS,
    ...comparison,
  };

  return createStore<WorkspaceState>()((set, get) => {
    const controls = new ComparisonController(panels.map(panel => panel.id), initialComparison, patch => (
      set(state => ({ comparison: { ...state.comparison, ...patch } }))
    ));

    return {
      catalogState: { catalog: null, error: null },
      comparison: initialComparison,
      catalogRequested: false,
      requestCatalog: () => set({ catalogRequested: true }),
      blocked,
      compilation: { compiling: false, error: '', artifact: null },
      controls,
      framework,
      review,
      packages: [],
      panels,
      themeMode,

      addPkg(source) {
        // 同一测试包只保留一份，新加入的排在前面
        set(state => state.packages.includes(source) ? state : { packages: [source, ...state.packages] });
      },

      addPreview() {
        const id = nextId++;
        set(state => ({ panels: [...state.panels, { id, version: state.catalogState.catalog?.latest ?? BUILTIN[framework] }] }));
        controls.addPreview(id);
        return id;
      },

      updateVersion(id, version) {
        set(state => ({ panels: state.panels.map(panel => panel.id === id ? { id, version } : panel) }));
        // 多面板同步开启时，版本变化需要重新建立同步
        if (isPanelSyncEnabled(get())) controls.restart();
      },

      removePreview(id) {
        if (controls.removePreview(id)) set(state => ({ panels: state.panels.filter(panel => panel.id !== id) }));
      },

      setCatalog: catalogState => set({ catalogState }),
      updateCompilation(patch) {
        // 新产物将重新挂载所有预览，先重置旧通道和暂停记录
        if (patch.artifact && get().compilation.artifact) controls.restart();
        set(state => ({ compilation: { ...state.compilation, ...patch } }));
      },
    };
  });
}

function isPanelSyncEnabled({ comparison, panels }: WorkspaceState) {
  return panels.length > 1 && comparison.enabled;
}

/**
 * 按选择器订阅当前工作区，并在浅比较不变时跳过渲染
 */
function useWorkspaceStore<Result>(selector: (state: WorkspaceState) => Result) {
  const store = useContext(WorkspaceContext);
  if (!store) throw new Error('工作区尚未初始化。');
  return useStore(store, useShallow(selector));
}

export function useWorkspaceHeader() {
  return useWorkspaceStore(({ comparison, framework, review }) => ({
    review,
    framework,
    primaryId: comparison.primaryId,
    syncEnabled: comparison.enabled,
    visualDiff: comparison.visualDiff,
  }));
}

export function useWorkspaceCompilation() {
  return useWorkspaceStore(({ compilation, updateCompilation }) => ({ ...compilation, updateCompilation }));
}

export function useWorkspaceCatalog() {
  return useWorkspaceStore(({ framework, setCatalog, catalogRequested }) => ({ framework, setCatalog, catalogRequested }));
}

export function useWorkspacePanelList() {
  return useWorkspaceStore(({ addPreview, catalogState, panels, removePreview }) => ({
    error: catalogState.error,
    latest: catalogState.catalog?.latest,
    panels,
    addPreview,
    removePreview,
  }));
}

export function useWorkspaceComparison() {
  return useWorkspaceStore(({ comparison, controls, panels }) => ({
    controls,
    result: comparison.visualResult,
    visualStatus: comparison.visualStatus,
    enabled: comparison.enabled,
    failedIds: comparison.failedIds,
    panels,
    primaryId: comparison.primaryId,
    pausedIds: comparison.pausedIds,
    reproducible: comparison.reproducible,
    visualDiff: comparison.visualDiff,
    waiting: comparison.waiting,
  }));
}

export function useWorkspaceVersions() {
  return useWorkspaceStore(({ catalogState, framework, packages, panels, review, requestCatalog }) => ({
    requestCatalog,
    review,
    catalog: catalogState.catalog,
    framework,
    packages,
    panels,
  }));
}

export function useWorkspacePreview() {
  return useWorkspaceStore(({ compilation, controls, framework, themeMode, addPkg, blocked, panels }) => ({
    builtin: !blocked && !compilation.artifact && panels.length === 1 && panels[0].version === BUILTIN[framework],
    compiling: compilation.compiling,
    controls,
    framework,
    artifact: compilation.artifact,
    themeMode,
    addPkg,
  }));
}

export function useWorkspacePanel(previewId: number) {
  return useWorkspaceStore((state) => {
    const { catalogState, comparison, compilation, controls, panels, updateVersion } = state;
    const panel = panels.find(({ id }) => id === previewId);
    const isPrimary = comparison.primaryId === previewId;
    const syncEnabled = isPanelSyncEnabled(state);
    const primaryFailed = comparison.failedIds.includes(comparison.primaryId);

    return {
      controls,
      isPrimary,
      locked: syncEnabled && !isPrimary && !primaryFailed && !comparison.pausedIds.includes(previewId) && !comparison.pausedIds.includes(comparison.primaryId),
      removeDisabled: panels.length < 2,
      revision: comparison.revision,
      artifactId: compilation.artifact?.id,
      syncEnabled,
      syncPaused: comparison.pausedIds.includes(previewId),
      version: resolveVersion(panel?.version, catalogState.catalog?.latest),
      waiting: syncEnabled && comparison.waiting,
      updateVersion,
    };
  });
}
