import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/shallow';
import { createStore } from 'zustand/vanilla';

import { ComparisonController } from '@app/modules/comparison/controllers';
import { isPkg } from '@app/modules/preview/utils';
import { extensionSource, resolveExtensions } from '@common/extensions';

import type { StoreApi } from 'zustand/vanilla';
import type { ComparisonState } from '@app/modules/comparison/controllers';
import type { CompilationState } from '@app/modules/editor/types';
import type { VersionCatalog } from '@app/modules/preview/services/catalog';
import type { PanelConfig, ReviewContext, VersionChange, WorkspaceSettings } from '@app/modules/workspace/types';
import type { Environment } from '@common/project';
import type { ThemeMode } from '@common/theme';

interface Options {
  environment: Environment;
  packages?: string[];
  snapshot?: WorkspaceSettings;
  themeMode: ThemeMode;
}

interface CatalogState {
  catalog: VersionCatalog | null;
  error: string | null;
  runtime: VersionCatalog | null;
}

interface WorkspaceState {
  catalogRequested: boolean;
  catalogState: CatalogState;
  comparison: ComparisonState;
  compilation: CompilationState;
  controls: ComparisonController;
  environment: Environment;
  loaded: Record<number, PanelConfig>;
  packages: string[];
  panels: PanelConfig[];
  review?: ReviewContext;
  runtimeRequest: number;
  themeMode: ThemeMode;
  addPkg: (source: string) => void;
  addPreview: () => number;
  removePkg: (source: string) => void;
  removePreview: (id: number) => void;
  requestCatalog: () => void;
  requestRuntimeCatalog: () => void;
  setCatalog: (patch: Partial<CatalogState>) => void;
  setLoaded: (panel: PanelConfig) => void;
  updateCompilation: (patch: Partial<CompilationState>) => void;
  updateVersion: (id: number, patch: VersionChange) => void;
}

export const WorkspaceContext = createContext<StoreApi<WorkspaceState> | null>(null);

export function createWorkspaceStore({ environment, packages, snapshot, themeMode }: Options) {
  const shared = snapshot?.panels.map(panel => ({
    ...panel,
    extensions: panel.extensions?.map(source => extensionSource(source, environment)),
  }));
  const panels: PanelConfig[] = shared ?? [1, 2].map(id => ({ id, version: environment.version }));
  const enabled = panels.length > 1 && (snapshot?.syncEnabled ?? true);
  // 已有面板编号可能不连续，后续编号从当前最大值继续
  let nextId = Math.max(...panels.map(panel => panel.id)) + 1;
  const initialComparison: ComparisonState = {
    enabled,
    failedIds: [],
    pausedIds: [],
    primaryId: snapshot?.primaryId ?? panels[0].id,
    recordableIds: [],
    recording: snapshot?.recording,
    revisions: {},
    visualDiff: snapshot?.visualDiff ?? true,
    visualResult: null,
    visualStatus: 'waiting',
    waiting: enabled,
  };

  return createStore<WorkspaceState>()((set, get) => {
    const controls = new ComparisonController(panels.map(panel => panel.id), initialComparison, patch => (
      set(state => ({ comparison: { ...state.comparison, ...patch } }))
    ));

    return {
      catalogRequested: panels.some(panel => panel.version === 'latest'),
      catalogState: { catalog: null, error: null, runtime: null },
      comparison: initialComparison,
      compilation: { artifact: null, compiling: false, error: '' },
      controls,
      environment,
      loaded: {},
      packages: packages ?? Array.from(new Set(panels.flatMap(({ extensions, version }: PanelConfig) => [
        ...(extensions ?? []),
        ...(isPkg(version, environment) ? [version] : []),
      ]))),
      panels,
      review: snapshot?.review,
      runtimeRequest: 0,
      themeMode,
      addPkg(source) {
        // 同一测试包只保留一份，新加入的排在前面
        set(state => state.packages.includes(source) ? state : { packages: [source, ...state.packages] });
      },
      addPreview() {
        const id = nextId++;
        set(state => ({ panels: [...state.panels, { id, version: state.catalogState.catalog?.latest ?? environment.version }] }));
        controls.addPreview(id);
        return id;
      },

      removePkg(source) {
        set(state => ({ packages: state.packages.filter(value => value !== source) }));
      },

      removePreview(id) {
        if (!controls.removePreview(id)) return;

        set((state) => {
          const loaded = { ...state.loaded };
          delete loaded[id];
          return { loaded, panels: state.panels.filter(panel => panel.id !== id) };
        });
      },

      requestCatalog: () => set({ catalogRequested: true }),

      requestRuntimeCatalog: () => set(state => ({ runtimeRequest: state.runtimeRequest + 1 })),

      setCatalog: patch => set(({ catalogState, panels }) => {
        const next = { ...catalogState, ...patch };
        const latest = next.catalog?.latest;
        if (!latest || !panels.some(panel => panel.version === 'latest')) return { catalogState: next };
        // 只替换仍在等待解析的面板，保留用户在请求期间切换的版本
        return { catalogState: next, panels: panels.map(panel => panel.version === 'latest' ? { ...panel, version: latest } : panel) };
      }),

      setLoaded: panel => set(state => ({ loaded: { ...state.loaded, [panel.id]: panel } })),

      updateCompilation(patch) {
        if (patch.error && get().comparison.phase === 'loading') controls.stopRecording();
        // 新产物将重新挂载所有预览，先重置旧通道和暂停记录
        if (patch.artifact && get().compilation.artifact) controls.restart();
        set(state => ({
          compilation: { ...state.compilation, ...patch },
          loaded: 'artifact' in patch ? {} : state.loaded,
        }));
      },
      updateVersion(id, patch) {
        if (get().comparison.phase) return;

        set((state) => {
          const loaded = { ...state.loaded };
          delete loaded[id];
          const change = 'version' in patch ? { ...patch, prNumber: undefined } : patch;
          return { loaded, panels: state.panels.map(panel => panel.id === id ? { ...panel, ...change } : panel) };
        });
        const state = get();
        if (!isPanelSyncEnabled(state)) return;

        // 缺少依赖的面板不参与同步，保留其余面板的运行进度
        const dependencies = state.compilation.artifact?.dependencies;
        if ('extensions' in patch && dependencies && resolveExtensions(patch.extensions, dependencies, environment).missing) return;

        controls.restart();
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
  return useWorkspaceStore(({ comparison, environment, loaded, packages, review }) => ({
    environment,
    loaded,
    packages,
    phase: comparison.phase,
    primaryId: comparison.primaryId,
    recordableIds: comparison.recordableIds,
    recording: comparison.recording,
    review,
    syncEnabled: comparison.enabled,
    visualDiff: comparison.visualDiff,
  }));
}

export function useWorkspaceCompilation() {
  return useWorkspaceStore(({ compilation, updateCompilation }) => ({ ...compilation, updateCompilation }));
}

export function useWorkspaceCatalog() {
  return useWorkspaceStore(({ catalogRequested, catalogState, environment, runtimeRequest, setCatalog }) => ({
    catalogRequested,
    environment,
    runtime: catalogState.runtime,
    runtimeRequest,
    setCatalog,
  }));
}

export function useWorkspacePanelList() {
  return useWorkspaceStore(({ catalogState, comparison, controls, panels, addPreview, removePreview }) => ({
    controls,
    error: catalogState.error,
    panels,
    syncPrimary: comparison.enabled && !comparison.phase ? comparison.primaryId : undefined,
    addPreview,
    removePreview,
  }));
}

export function useWorkspaceSync() {
  return useWorkspaceStore(({ comparison, controls, panels }) => ({
    controls,
    enabled: comparison.enabled,
    panels,
    pausedIds: comparison.pausedIds,
    phase: comparison.phase,
    primaryId: comparison.primaryId,
  }));
}

export function useRecordingSteps() {
  return useWorkspaceStore(({ comparison }) => comparison.remainingSteps);
}

export function useWorkspaceRecording() {
  return useWorkspaceStore(({ comparison, compilation, controls, panels }) => ({
    compiled: Boolean(compilation.artifact && !compilation.compiling && !compilation.error),
    compiling: compilation.compiling,
    controls,
    enabled: comparison.enabled,
    failedIds: comparison.failedIds,
    panels,
    phase: comparison.phase,
    primaryId: comparison.primaryId,
    recordableIds: comparison.recordableIds,
    recording: comparison.recording,
    recordingError: comparison.recordingError,
  }));
}

export function useWorkspaceDifferences() {
  return useWorkspaceStore(({ comparison, compilation, controls, panels }) => ({
    controls,
    failedIds: comparison.failedIds,
    panels,
    previousResult: Boolean(compilation.artifact && compilation.error),
    primaryId: comparison.primaryId,
    result: comparison.visualResult,
    visualDiff: comparison.visualDiff,
    visualStatus: comparison.visualStatus,
    waiting: comparison.waiting,
  }));
}

export function useWorkspaceVersions() {
  return useWorkspaceStore(({ catalogState, environment, packages, panels, review, addPkg, removePkg, requestCatalog, requestRuntimeCatalog }) => ({
    catalog: catalogState.catalog,
    environment,
    packages,
    panels,
    review,
    runtimeCatalog: catalogState.runtime,
    addPkg,
    removePkg,
    requestCatalog,
    requestRuntimeCatalog,
  }));
}

export function useWorkspacePreview(previewId: number) {
  return useWorkspaceStore(({ catalogState, comparison, compilation, controls, environment, loaded, panels, themeMode, setLoaded }) => ({
    artifact: compilation.artifact,
    catalogError: catalogState.error,
    compiling: compilation.compiling,
    controls,
    environment,
    panel: panels.find(panel => panel.id === previewId),
    playbackPanel: comparison.phase === 'loading' ? loaded[previewId] : undefined,
    themeMode,
    setLoaded,
  }));
}

export function useWorkspacePanel(previewId: number) {
  return useWorkspaceStore((state) => {
    const { comparison, compilation, panels, updateVersion } = state;
    const panel = panels.find(({ id }) => id === previewId);
    const isPrimary = comparison.primaryId === previewId;
    const syncEnabled = isPanelSyncEnabled(state);
    const primaryFailed = comparison.failedIds.includes(comparison.primaryId);

    return {
      artifactId: compilation.artifact?.id,
      controls: state.controls,
      extensions: panel?.extensions,
      frozen: Boolean(comparison.phase),
      isPrimary,
      locked: comparison.phase
        ? comparison.phase !== 'recording' || !comparison.recordableIds.includes(previewId) || (syncEnabled && !isPrimary)
        : syncEnabled && !isPrimary && !primaryFailed && !comparison.pausedIds.includes(previewId) && !comparison.pausedIds.includes(comparison.primaryId),
      prNumber: panel?.prNumber,
      recording: comparison.phase === 'recording',
      revision: comparison.revisions[previewId] ?? 0,
      runtimeVersion: panel?.runtimeVersion,
      syncEnabled,
      syncPaused: comparison.pausedIds.includes(previewId),
      version: panel?.version ?? '',
      waiting: syncEnabled && comparison.waiting,
      updateVersion,
    };
  });
}
