import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { applyTheme } from '../../common/theme';
import initialDemo from '../../examples/Demo.tsx?raw';
import { useVersionCatalog } from '../../preview/hooks';
import { isRelease } from '../../preview/utils';
import { INITIAL_PREVIEW_IDS, initialPanels, nextPanelId } from '../utils';

import type { ThemeMode } from '../../common/theme';
import type { ShareSnapshot } from '../types';

export function useWorkspace(shared?: ShareSnapshot) {
  const initialSource = shared?.source ?? initialDemo;
  const [draft, setDraft] = useState(initialSource);
  const [panels, setPanels] = useState(() => initialPanels(shared?.panels));
  const [themeMode, setThemeMode] = useState<ThemeMode>(shared?.theme ?? 'light');
  const [prPackages, setPrPackages] = useState<string[]>([]);
  const nextId = useRef(nextPanelId(panels));

  const catalogState = useVersionCatalog();
  const versionCatalog = catalogState.catalog;
  const previews = panels.map(({ id, version }) => ({
    id,
    version: version ?? versionCatalog?.defaults[id === INITIAL_PREVIEW_IDS[0] ? 0 : 1] ?? '',
  }));
  const releases = [...new Set([...(versionCatalog?.releases ?? []), ...previews.map(({ version }) => version).filter(isRelease)])];
  const versionsReady = previews.every(({ version }) => Boolean(version));

  const addPrPackage = useCallback((source: string) => {
    setPrPackages(current => current.includes(source) ? current : [source, ...current]);
  }, []);

  useLayoutEffect(() => applyTheme(themeMode), [themeMode]);

  return {
    initialSource,
    draft,
    setDraft,
    previews,
    releases,
    versionsReady,
    themeMode,
    setThemeMode,
    prPackages,
    addPrPackage,
    catalogState,
    addPreview() {
      const id = nextId.current++;
      setPanels(current => [...current, { id, version: versionCatalog?.defaults[0] }]);
      return id;
    },
    removePreview(id: number) {
      setPanels(current => current.filter(panel => panel.id !== id));
    },
    changeVersion(id: number, version: string) {
      setPanels(current => current.map(panel => panel.id === id ? { id, version } : panel));
    },
  };
}
