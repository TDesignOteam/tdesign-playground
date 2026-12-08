import type { ThemeMode } from '../common/theme';

export interface WorkspacePanel {
  id: number;
  version?: string;
}

export interface SharePanel {
  id: number;
  version: string;
}

export interface ShareContent {
  badgeUrl: string;
  label: string;
  markdown: string;
  url: string;
}

export interface WorkspaceSettings {
  panels: WorkspacePanel[];
  primaryId: number;
  source: string;
  syncEnabled: boolean;
  visualDiff: boolean;
}

export interface ShareSnapshot extends WorkspaceSettings {
  panels: SharePanel[];
  theme: ThemeMode;
}

export interface ShareResult {
  error?: string;
  snapshot?: ShareSnapshot;
}
