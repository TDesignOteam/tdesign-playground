import type { WorkspacePanel } from '../types';

export const INITIAL_PREVIEW_IDS = [1, 2] as const;

export function initialPanels(panels?: WorkspacePanel[]): WorkspacePanel[] {
  return panels ?? INITIAL_PREVIEW_IDS.map(id => ({ id }));
}

export function nextPanelId(panels: WorkspacePanel[]) {
  return Math.max(...panels.map(panel => panel.id)) + 1;
}
