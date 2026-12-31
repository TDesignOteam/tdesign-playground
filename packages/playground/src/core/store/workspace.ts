import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/shallow';
import { createStore } from 'zustand/vanilla';

import { extensionSource, resolveExtensions } from '@playground/common/extensions';
import { RUNTIMES } from '@playground/common/framework';
import { ComparisonController } from '@playground/core/modules/comparison';
import { isPkg, pairedRuntime, pairedVersion } from '@playground/core/modules/preview/utils';
import { MAX_PANELS } from '@playground/core/modules/workspace/constants';

import type { StoreApi } from 'zustand/vanilla';
import type { Environment } from '@playground/common/config';
import type { ThemeMode } from '@playground/common/theme';
import type { ComparisonState } from '@playground/core/modules/comparison';
import type { CompilationState } from '@playground/core/modules/editor';
import type { VersionCatalog } from '@playground/core/modules/preview/services/catalog';
import type { LoadedPanels, PanelConfig, VersionChange, WorkspaceSettings } from '@playground/core/modules/workspace/types';

interface CatalogState {
  catalog: VersionCatalog | null;
  error: string | null;
  loading: boolean;
  runtime: VersionCatalog | null;
  runtimeLoading: boolean;
}

interface WorkspaceState extends Pick<WorkspaceSettings, 'panels' | 'review'> {
  catalogState: CatalogState;
  comparison: ComparisonState;
  compilation: CompilationState;
  controls: ComparisonController;
  draft?: string;
  environment: Environment;
  initialSource?: string;
  loaded: LoadedPanels;
  packages: string[];
  themeMode: ThemeMode;
  addPkg: (source: string) => void;
  addPreview: () => number | undefined;
  removePkg: (source: string) => void;
  removePreview: (id: number) => void;
  requestCatalog: () => void;
  requestRuntimeCatalog: () => void;
  setCatalog: (patch: Partial<CatalogState>) => void;
  setDraft: (source: string) => void;
  setLoaded: (panel: PanelConfig) => void;
  updateCompilation: (patch: Partial<CompilationState>) => void;
  updateVersion: (id: number, patch: VersionChange) => void;
}

interface Options extends Pick<WorkspaceState, 'draft' | 'environment' | 'themeMode'> {
  packages?: WorkspaceState['packages'];
  snapshot?: WorkspaceSettings;
}

export const WorkspaceContext = createContext<StoreApi<WorkspaceState> | null>(null);

export function createWorkspaceStore({ draft, environment, packages, snapshot, themeMode }: Options) {
  const shared = snapshot?.panels.map(panel => ({
    ...panel,
    extensions: panel.extensions?.map(source => extensionSource(source, environment)),
  }));
  const panels: PanelConfig[] = shared ?? [1, 2].map(id => ({
    id,
    version: environment.version,
  }));
  const enabled = snapshot?.syncEnabled ?? true;
  // 已有面板编号可能不连续，后续编号从当前最大值继续
  let nextId = Math.max(...panels.map(panel => panel.id)) + 1;
  const initialComparison: ComparisonState = {
    enabled,
    failures: new Map(),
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
      set(state => ({ comparison: {
        ...state.comparison,
        ...patch,
      } }))
    ));

    return {
      catalogState: {
        catalog: null,
        error: null,
        loading: panels.some(panel => panel.version === 'latest'),
        runtime: null,
        runtimeLoading: false,
      },
      comparison: initialComparison,
      compilation: {
        artifact: null,
        compiling: false,
        error: '',
      },
      controls,
      draft,
      environment,
      initialSource: snapshot?.source,
      loaded: {},
      packages: packages ?? Array.from(new Set(panels.flatMap(({ extensions, version }) => [
        ...(extensions ?? []),
        ...(isPkg(version, environment) ? [version] : []),
      ]))),
      panels,
      review: snapshot?.review,
      themeMode,

      addPkg(source) {
        // 同一测试包只保留一份，新加入的排在前面
        set(state => state.packages.includes(source) ? state : { packages: [source, ...state.packages] });
      },

      addPreview() {
        if (get().panels.length >= MAX_PANELS) return;

        const id = nextId++;

        set(state => ({ panels: [...state.panels, {
          id,
          version: state.catalogState.catalog?.latest ?? environment.version,
        }] }));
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
          return {
            loaded,
            panels: state.panels.filter(panel => panel.id !== id),
          };
        });
      },

      requestCatalog() {
        const { catalogState, setCatalog } = get();
        if (catalogState.catalog || catalogState.loading) return;

        setCatalog({
          error: null,
          loading: true,
        });
      },

      requestRuntimeCatalog() {
        const { catalogState, setCatalog } = get();
        if (catalogState.runtime || catalogState.runtimeLoading) return;

        setCatalog({ runtimeLoading: true });
      },

      setCatalog: patch => set(({ catalogState, panels }) => {
        const next = {
          ...catalogState,
          ...patch,
        };
        const { catalog } = next;

        if (!catalog?.latest || !panels.some(panel => panel.version === 'latest')) {
          return { catalogState: next };
        }
        // 只替换仍在等待解析的面板，保留用户在请求期间切换的版本
        return { catalogState: next, panels: panels.map((panel) => {
          if (panel.version !== 'latest') return panel;

          const runtime = panel.runtimeVersion ?? RUNTIMES[environment.framework].version;
          const version = pairedVersion(catalog.latest, runtime, catalog.releases, environment);

          return version
            ? {
                ...panel,
                version,
              }
            : panel;
        }) };
      }),

      setDraft: draft => set({ draft }),

      setLoaded: panel => set(state => ({ loaded: {
        ...state.loaded,
        [panel.id]: panel,
      } })),

      updateCompilation(patch) {
        if (patch.error && get().comparison.phase === 'loading') controls.stopRecording();
        // 新产物将重新挂载所有预览，先重置旧通道和暂停记录
        if (patch.artifact && get().compilation.artifact) controls.restart();
        set(state => ({
          compilation: {
            ...state.compilation,
            ...patch,
          },
          loaded: 'artifact' in patch ? {} : state.loaded,
        }));
      },

      updateVersion(id, patch) {
        if (get().comparison.phase) return;

        set((state) => {
          const loaded = { ...state.loaded };
          delete loaded[id];
          return { loaded, panels: state.panels.map((panel) => {
            if (panel.id !== id) return panel;

            if ('extensions' in patch && panel.extensionPrNumbers) {
              const retained = Object.entries(panel.extensionPrNumbers).filter(([source]) => patch.extensions.includes(source));

              return {
                ...panel,
                ...patch,
                extensionPrNumbers: retained.length ? Object.fromEntries(retained) : undefined,
              };
            }

            if ('version' in patch && patch.version) {
              return {
                ...panel,
                ...patch,
                prNumber: undefined,
                runtimeVersion: pairedRuntime(patch.version, 'runtimeVersion' in patch ? patch.runtimeVersion : panel.runtimeVersion, environment),
                version: patch.version,
              };
            }
            return {
              ...panel,
              ...patch,
            };
          }) };
        });
        const state = get();
        if (!isPanelSyncEnabled(state)) return;

        // 缺少依赖的面板不参与同步，保留其余面板的运行进度
        const dependencies = state.compilation.artifact?.dependencies;

        if ('extensions' in patch && dependencies && resolveExtensions(patch.extensions, dependencies, environment).missing) {
          return;
        }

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
  return useWorkspaceStore(({ comparison, environment, loaded, packages, panels, review }) => ({
    environment,
    loaded,
    packages,
    panels,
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
  return useWorkspaceStore(({ compilation, draft, initialSource, setDraft, updateCompilation }) => ({
    ...compilation,
    draft,
    initialSource,
    setDraft,
    updateCompilation,
  }));
}

export function useWorkspaceCatalog() {
  return useWorkspaceStore(({ catalogState, environment, requestCatalog, setCatalog }) => ({
    catalogLoading: catalogState.loading,
    environment,
    runtimeLoading: catalogState.runtimeLoading,
    requestCatalog,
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

export function useWorkspaceRecord() {
  return useWorkspaceStore(({ comparison, compilation, controls, panels }) => ({
    compiled: Boolean(compilation.artifact && !compilation.compiling && !compilation.error),
    compiling: compilation.compiling,
    controls,
    enabled: comparison.enabled,
    failures: comparison.failures,
    panels,
    phase: comparison.phase,
    primaryId: comparison.primaryId,
    recordableIds: comparison.recordableIds,
    recording: comparison.recording,
    recordingError: comparison.recordingError,
  }));
}

export function useWorkspaceMarkers() {
  return useWorkspaceStore(({ comparison, controls }) => ({
    controls,
    visualDiff: comparison.visualDiff,
  }));
}

export function useWorkspaceDifferences() {
  return useWorkspaceStore(({ comparison, compilation, controls, panels }) => ({
    controls,
    failures: comparison.failures,
    panels,
    previousResult: Boolean(compilation.artifact && compilation.error),
    primaryId: comparison.primaryId,
    result: comparison.visualResult,
    showDifferences: comparison.visualDiff && Boolean(compilation.artifact),
    visualStatus: comparison.visualStatus,
  }));
}

export function useWorkspaceVersions() {
  return useWorkspaceStore(({ catalogState, environment, packages, panels, review, addPkg, removePkg, requestCatalog, requestRuntimeCatalog }) => ({
    catalog: catalogState.catalog,
    catalogLoading: catalogState.loading,
    environment,
    packages,
    panels,
    review,
    runtimeCatalog: catalogState.runtime,
    runtimeLoading: catalogState.runtimeLoading,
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

    const isPrimary = comparison.primaryId === previewId;
    const panel = panels.find(({ id }) => id === previewId);

    const primaryFailed = comparison.failures.has(comparison.primaryId);
    const primaryPaused = comparison.pausedIds.includes(comparison.primaryId);
    const syncPaused = comparison.pausedIds.includes(previewId);
    const syncEnabled = isPanelSyncEnabled(state);
    const isSyncFollower = syncEnabled && !isPrimary;

    const recording = comparison.phase === 'recording';
    const recordingTarget = recording && comparison.recordableIds.includes(previewId);

    const locked = comparison.phase
      ? !recordingTarget || isSyncFollower
      : isSyncFollower && !primaryFailed && !syncPaused && !primaryPaused;

    return {
      artifactId: compilation.artifact?.id,
      controls: state.controls,
      extensions: panel?.extensions,
      frozen: Boolean(comparison.phase),
      isPrimary,
      locked,
      prNumber: panel?.prNumber,
      recording,
      recordingTarget,
      revision: comparison.revisions[previewId] ?? 0,
      runtimeVersion: panel?.runtimeVersion,
      syncEnabled,
      syncPaused,
      version: panel?.version ?? '',
      waiting: syncEnabled && comparison.waiting,
      updateVersion,
    };
  });
}
