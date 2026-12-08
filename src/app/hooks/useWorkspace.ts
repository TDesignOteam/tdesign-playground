import { useCallback, useRef, useState } from 'react';

import { exampleSources } from '../../examples';
import { useVersionCatalog } from '../../preview/hooks';
import { isRelease } from '../../preview/utils';
import { INITIAL_PREVIEW_IDS, initialPanels, nextPanelId } from '../utils';

import type { Framework } from '../../common/framework';
import type { WorkspaceSettings } from '../types';

export function useWorkspace(framework: Framework, initial?: WorkspaceSettings) {
  const initialSource = initial?.source ?? exampleSources[framework];
  const [draft, setDraft] = useState(initialSource);
  const [panels, setPanels] = useState(() => initialPanels(initial?.panels));
  const [prPackages, setPrPackages] = useState<string[]>([]);
  const nextId = useRef(nextPanelId(panels));

  const catalogState = useVersionCatalog(framework);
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

  return {
    initialSource,
    draft,
    setDraft,
    panels,
    previews,
    releases,
    versionsReady,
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
