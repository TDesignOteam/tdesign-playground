import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import { createComparison } from '../comparison/controllers';
import { isRelease } from './utils';

import type { StoreApi } from 'zustand/vanilla';
import type { Framework } from '../common/framework';
import type { ThemeMode } from '../common/theme';
import type { ComparisonState } from '../comparison/controllers';
import type { CompilationState } from '../editor/types';
import type { VersionCatalog } from './services';

export interface WorkspacePanel {
  id: number;
  version?: string;
}

interface Options {
  blocked: boolean;
  comparison?: Partial<Pick<ComparisonState, 'enabled' | 'primaryId' | 'visualDiff'>>;
  framework: Framework;
  panels?: WorkspacePanel[];
  themeMode: ThemeMode;
}

type CatalogState = { catalog: VersionCatalog | null; error: string | null };

interface PreviewWorkspace {
  addPreview: () => number;
  addPrPackage: (source: string) => void;
  catalogState: CatalogState;
  changeVersion: (id: number, version: string) => void;
  comparison: ComparisonState;
  compilation: CompilationState;
  controls: ReturnType<typeof createComparison>;
  framework: Framework;
  panels: WorkspacePanel[];
  prPackages: string[];
  removePreview: (id: number) => void;
  setCatalog: (state: CatalogState) => void;
  themeMode: ThemeMode;
  updateCompilation: (patch: Partial<CompilationState>) => void;
}

const PreviewWorkspaceContext = createContext<StoreApi<PreviewWorkspace> | null>(null);

export function createPreviewWorkspace({ blocked, comparison, framework, panels = [{ id: 1 }], themeMode }: Options) {
  let nextId = Math.max(...panels.map(panel => panel.id)) + 1;
  const initialComparison: ComparisonState = {
    enabled: true,
    primaryId: panels[0].id,
    error: '',
    paused: {},
    revision: 0,
    waiting: comparison?.enabled ?? true,
    visualDiff: true,
    visualResult: null,
    ...comparison,
  };

  return createStore<PreviewWorkspace>()((set, get) => {
    const controls = createComparison(panels.map(panel => panel.id), initialComparison, patch => (
      set(state => ({ comparison: { ...state.comparison, ...patch } }))
    ));

    return {
      catalogState: { catalog: null, error: null },
      comparison: initialComparison,
      compilation: { compiling: !blocked, error: '', run: null },
      controls,
      framework,
      panels,
      prPackages: [],
      themeMode,
      addPrPackage(source) {
        set(state => state.prPackages.includes(source) ? state : { prPackages: [source, ...state.prPackages] });
      },
      addPreview() {
        const id = nextId++;
        set(state => ({ panels: [...state.panels, { id, version: state.catalogState.catalog?.latest }] }));
        controls.addPreview(id);
        return id;
      },
      changeVersion(id, version) {
        set(state => ({ panels: state.panels.map(panel => panel.id === id ? { id, version } : panel) }));
        if (isPreviewSyncEnabled(get())) controls.restart();
      },
      removePreview(id) {
        if (controls.removePreview(id)) set(state => ({ panels: state.panels.filter(panel => panel.id !== id) }));
      },
      setCatalog: catalogState => set({ catalogState }),
      updateCompilation: patch => set(state => ({ compilation: { ...state.compilation, ...patch } })),
    };
  });
}

export function usePreviewWorkspace<T>(selector: (state: PreviewWorkspace) => T) {
  const store = useContext(PreviewWorkspaceContext);
  if (!store) throw new Error('预览工作区尚未初始化。');
  return useStore(store, selector);
}

export function isPreviewSyncEnabled(state: PreviewWorkspace) {
  return state.panels.length > 1 && state.comparison.enabled;
}

export function previewVersion(panel: WorkspacePanel, catalog: VersionCatalog | null) {
  return panel.version ?? catalog?.latest ?? '';
}

export function previewReleases({ catalogState: { catalog }, panels }: PreviewWorkspace) {
  return [...new Set([...(catalog?.releases ?? []), ...panels.map(panel => previewVersion(panel, catalog)).filter(isRelease)])];
}

export { PreviewWorkspaceContext };
