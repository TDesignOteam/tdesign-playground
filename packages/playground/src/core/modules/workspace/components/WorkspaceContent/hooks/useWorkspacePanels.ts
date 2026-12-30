import { useLayoutEffect } from 'react';
import { MessagePlugin } from 'tdesign-react';

import { previewNumber, useVersionCatalog } from '@playground/core/modules/preview';
import { useWorkspacePanelList } from '@playground/core/store/workspace';

import { useWorkspaceLayout } from './useWorkspaceLayout';

export function useWorkspacePanels() {
  const { controls, error, panels, syncPrimary, addPreview, removePreview } = useWorkspacePanelList();
  const versions = panels.some(panel => panel.version === 'latest') ? undefined : panels;

  const retry = useVersionCatalog();

  const layout = useWorkspaceLayout(panels);
  const { hidden } = layout;

  useLayoutEffect(() => {
    if (syncPrimary === undefined || !hidden.includes(syncPrimary)) return;

    const index = panels.findIndex(panel => !hidden.includes(panel.id));
    if (index < 0) return;

    controls.setPrimary(panels[index].id);
    MessagePlugin.info('主面板已切换到 ' + previewNumber(index + 1));
  }, [controls, hidden, panels, syncPrimary]);

  function add() {
    const id = addPreview();
    if (id === undefined) return;

    if (layout.sourceMaximized) layout.toggleMaximizeSource();
    layout.captureLayout();
    layout.revealAddedPreview(id);
  }

  function remove(id: number) {
    // 删除唯一可见的面板时，只补回一个面板
    if (hidden.length === panels.length - 1) layout.show(hidden[0]);

    layout.dismissPreview(id, () => removePreview(id));
  }

  return {
    error,
    layout,
    multiple: panels.length > 1,
    panels,
    versions,
    add,
    remove,
    retry,
  };
}
