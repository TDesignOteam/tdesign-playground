import { useMemo } from 'react';

import { useWorkspacePanelList } from '../../../../../store/workspace';
import { resolveVersion, useVersionCatalog } from '../../../../preview';
import { useWorkspaceLayout } from './useWorkspaceLayout';

export function useWorkspacePanels() {
  const { error, latest, panels, addPreview, removePreview } = useWorkspacePanelList();
  const retry = useVersionCatalog();

  const versions = useMemo(() => {
    const resolved = panels.map(({ id, version }) => ({ id, version: resolveVersion(version, latest) }));
    return resolved.every(panel => Boolean(panel.version)) ? resolved : undefined;
  }, [panels, latest]);
  const layout = useWorkspaceLayout(panels, Boolean(versions));

  function add() {
    layout.captureLayout();
    const id = addPreview();
    layout.revealAddedPreview(id);
  }

  function remove(id: number) {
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
