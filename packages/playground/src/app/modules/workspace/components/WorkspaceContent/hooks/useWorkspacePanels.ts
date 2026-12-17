import { useMemo } from 'react';

import { resolveVersion, useVersionCatalog } from '@app/modules/preview';
import { useWorkspacePanelList } from '@app/store/workspace';

import { useWorkspaceLayout } from './useWorkspaceLayout';

export function useWorkspacePanels() {
  const { error, latest, panels, addPreview, removePreview } = useWorkspacePanelList();
  const retry = useVersionCatalog();

  const versions = useMemo(() => {
    const resolved = panels.map(({ id, version, extensions }) => ({ id, extensions, version: resolveVersion(version, latest) }));
    return resolved.every(panel => Boolean(panel.version)) ? resolved : undefined;
  }, [panels, latest]);
  const layout = useWorkspaceLayout(panels, Boolean(versions));

  function add() {
    layout.restore();
    layout.captureLayout();
    const id = addPreview();
    layout.revealAddedPreview(id);
  }

  function remove(id: number) {
    layout.restore();
    layout.dismissPreview(id, () => removePreview(id));
  }

  return {
    error,
    layout,
    loading: !versions && !error,
    multiple: panels.length > 1,
    panels,
    versions,
    add,
    remove,
    retry,
  };
}
