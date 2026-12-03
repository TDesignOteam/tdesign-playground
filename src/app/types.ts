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

export interface ShareSnapshot {
  panels: SharePanel[];
  primaryId: number;
  source: string;
  syncEnabled: boolean;
  theme: ThemeMode;
  visualDiff: boolean;
}

export interface ShareResult {
  error?: string;
  snapshot?: ShareSnapshot;
}
