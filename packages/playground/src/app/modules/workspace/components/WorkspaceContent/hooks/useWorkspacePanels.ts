import { useLayoutEffect, useMemo } from 'react';
import { MessagePlugin } from 'tdesign-react';

import { previewNumber, resolveVersion, useVersionCatalog } from '@app/modules/preview';
import { useWorkspacePanelList } from '@app/store/workspace';

import { useWorkspaceLayout } from './useWorkspaceLayout';

export function useWorkspacePanels() {
  const { error, latest, panels, addPreview, removePreview, controls, syncPrimary } = useWorkspacePanelList();
  const retry = useVersionCatalog();

  const versions = useMemo(() => {
    const resolved = panels.map(({ id, version, extensions }) => ({ id, extensions, version: resolveVersion(version, latest) }));
    return resolved.every(panel => Boolean(panel.version)) ? resolved : undefined;
  }, [panels, latest]);
  const layout = useWorkspaceLayout(panels, Boolean(versions));

  const { hidden } = layout;

  useLayoutEffect(() => {
    if (syncPrimary === undefined || !hidden.includes(syncPrimary)) return;

    const index = panels.findIndex(panel => !hidden.includes(panel.id));
    if (index < 0) return;

    controls.setPrimary(panels[index].id);
    MessagePlugin.info('主面板已切换到 ' + previewNumber(index + 1));
  }, [controls, hidden, panels, syncPrimary]);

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
