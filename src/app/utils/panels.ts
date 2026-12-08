import type { WorkspacePanel } from '../types';

export function initialPanels(panels?: WorkspacePanel[]): WorkspacePanel[] {
  return panels ?? [{ id: 1 }];
}

export function nextPanelId(panels: WorkspacePanel[]) {
  return Math.max(...panels.map(panel => panel.id)) + 1;
}
