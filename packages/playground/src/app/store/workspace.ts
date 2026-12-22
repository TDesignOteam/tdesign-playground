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

type CatalogState = { catalog: VersionCatalog | null; error: string | null };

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
  themeMode: ThemeMode;
  addPkg: (source: string) => void;
  addPreview: () => number;
  removePkg: (source: string) => void;
  removePreview: (id: number) => void;
  requestCatalog: () => void;
  setCatalog: (state: CatalogState) => void;
  setLoaded: (panel: PanelConfig) => void;
  updateCompilation: (patch: Partial<CompilationState>) => void;
  updateVersion: (id: number, patch: VersionChange) => void;
}

export const WorkspaceContext = createContext<StoreApi<WorkspaceState> | null>(null);

export function createWorkspaceStore({ snapshot, environment, packages, themeMode }: Options) {
  const shared = snapshot?.panels.map(panel => ({
    ...panel,
    extensions: panel.extensions?.map(source => extensionSource(source, environment)),
  }));
  const panels: PanelConfig[] = shared ?? [1, 2].map(id => ({ id, version: environment.version }));
  const enabled = panels.length > 1 && (snapshot?.syncEnabled ?? true);
  // 已有面板编号可能不连续，后续编号从当前最大值继续
  let nextId = Math.max(...panels.map(panel => panel.id)) + 1;
  const initialComparison: ComparisonState = {
    recording: snapshot?.recording,
    primaryId: snapshot?.primaryId ?? panels[0].id,
    failedIds: [],
    recordableIds: [],
    revisions: {},
    pausedIds: [],
    visualDiff: snapshot?.visualDiff ?? true,
    visualResult: null,
    visualStatus: 'waiting',
    enabled,
    waiting: enabled,
  };

  return createStore<WorkspaceState>()((set, get) => {
    const controls = new ComparisonController(panels.map(panel => panel.id), initialComparison, patch => (
      set(state => ({ comparison: { ...state.comparison, ...patch } }))
    ));

    return {
      loaded: {},
      setLoaded: panel => set(state => ({ loaded: { ...state.loaded, [panel.id]: panel } })),
      catalogState: { catalog: null, error: null },
      comparison: initialComparison,
      catalogRequested: panels.some(panel => panel.version === 'latest'),
      requestCatalog: () => set({ catalogRequested: true }),
      compilation: { compiling: false, error: '', artifact: null },
      controls,
      environment,
      review: snapshot?.review,
      packages: packages ?? Array.from(new Set(panels.flatMap(({ extensions, version }: PanelConfig) => [
        ...(extensions ?? []),
        ...(isPkg(version, environment) ? [version] : []),
      ]))),
      panels,
      themeMode,

      addPkg(source) {
        // 同一测试包只保留一份，新加入的排在前面
        set(state => state.packages.includes(source) ? state : { packages: [source, ...state.packages] });
      },

      removePkg(source) {
        set(state => ({ packages: state.packages.filter(value => value !== source) }));
      },

      addPreview() {
        const id = nextId++;
        set(state => ({ panels: [...state.panels, { id, version: state.catalogState.catalog?.latest ?? environment.version }] }));
        controls.addPreview(id);
        return id;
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

      removePreview(id) {
        if (!controls.removePreview(id)) return;

        set((state) => {
          const loaded = { ...state.loaded };
          delete loaded[id];
          return { loaded, panels: state.panels.filter(panel => panel.id !== id) };
        });
      },

      setCatalog: catalogState => set(({ panels }) => {
        const latest = catalogState.catalog?.latest;
        if (!latest || !panels.some(panel => panel.version === 'latest')) return { catalogState };
        // 只替换仍在等待解析的面板，保留用户在请求期间切换的版本
        return { catalogState, panels: panels.map(panel => panel.version === 'latest' ? { ...panel, version: latest } : panel) };
      }),
      updateCompilation(patch) {
        if (patch.error && get().comparison.phase === 'loading') controls.stopRecording();
        // 新产物将重新挂载所有预览，先重置旧通道和暂停记录
        if (patch.artifact && get().compilation.artifact) controls.restart();
        set(state => ({
          compilation: { ...state.compilation, ...patch },
          loaded: 'artifact' in patch ? {} : state.loaded,
        }));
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
  return useWorkspaceStore(({ comparison, environment, review, packages, loaded }) => ({
    loaded,
    recordableIds: comparison.recordableIds,
    packages,
    recording: comparison.recording,
    phase: comparison.phase,
    review,
    environment,
    primaryId: comparison.primaryId,
    syncEnabled: comparison.enabled,
    visualDiff: comparison.visualDiff,
  }));
}

export function useWorkspaceCompilation() {
  return useWorkspaceStore(({ compilation, updateCompilation }) => ({ ...compilation, updateCompilation }));
}

export function useWorkspaceCatalog() {
  return useWorkspaceStore(({ environment, setCatalog, catalogRequested }) => ({ environment, setCatalog, catalogRequested }));
}

export function useWorkspacePanelList() {
  return useWorkspaceStore(({ addPreview, catalogState, panels, removePreview, controls, comparison }) => ({
    controls,
    syncPrimary: comparison.enabled && !comparison.phase ? comparison.primaryId : undefined,
    error: catalogState.error,
    panels,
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
  return useWorkspaceStore(({ comparison, controls, panels, compilation }) => ({
    controls,
    recording: comparison.recording,
    recordingError: comparison.recordingError,
    phase: comparison.phase,
    compiling: compilation.compiling,
    compiled: Boolean(compilation.artifact && !compilation.compiling && !compilation.error),
    enabled: comparison.enabled,
    failedIds: comparison.failedIds,
    recordableIds: comparison.recordableIds,
    panels,
    primaryId: comparison.primaryId,
  }));
}

export function useWorkspaceDifferences() {
  return useWorkspaceStore(({ comparison, controls, panels, compilation }) => ({
    controls,
    previousResult: Boolean(compilation.artifact && compilation.error),
    result: comparison.visualResult,
    visualStatus: comparison.visualStatus,
    failedIds: comparison.failedIds,
    panels,
    primaryId: comparison.primaryId,
    visualDiff: comparison.visualDiff,
    waiting: comparison.waiting,
  }));
}

export function useWorkspaceVersions() {
  return useWorkspaceStore(({ catalogState, environment, packages, panels, review, requestCatalog, addPkg, removePkg }) => ({
    addPkg,
    removePkg,
    requestCatalog,
    review,
    catalog: catalogState.catalog,
    environment,
    packages,
    panels,
  }));
}

export function useWorkspacePreview(previewId: number) {
  return useWorkspaceStore(({ compilation, controls, environment, themeMode, panels, loaded, comparison, setLoaded, catalogState }) => ({
    catalogError: catalogState.error,
    setLoaded,
    playbackPanel: comparison.phase === 'loading' ? loaded[previewId] : undefined,
    panel: panels.find(panel => panel.id === previewId),
    compiling: compilation.compiling,
    controls,
    environment,
    artifact: compilation.artifact,
    themeMode,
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
      isPrimary,
      syncEnabled,
      locked: comparison.phase
        ? comparison.phase !== 'recording' || !comparison.recordableIds.includes(previewId) || (syncEnabled && !isPrimary)
        : syncEnabled && !isPrimary && !primaryFailed && !comparison.pausedIds.includes(previewId) && !comparison.pausedIds.includes(comparison.primaryId),
      revision: comparison.revisions[previewId] ?? 0,
      frozen: Boolean(comparison.phase),
      recording: comparison.phase === 'recording',
      artifactId: compilation.artifact?.id,
      extensions: panel?.extensions,
      prNumber: panel?.prNumber,
      syncPaused: comparison.pausedIds.includes(previewId),
      version: panel?.version ?? '',
      waiting: syncEnabled && comparison.waiting,
      controls: state.controls,
      updateVersion,
    };
  });
}
