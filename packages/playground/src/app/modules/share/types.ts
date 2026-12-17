import type { WorkspaceSettings } from '@app/store/workspace';
import type { ThemeMode } from '@common/theme';

export interface SharePanel {
  extensions?: string[];
  iconVersion?: string;
  id: number;
  version: string;
}

export interface ShareContent {
  badgeUrl: string;
  label: string;
  markdown: string;
  url: string;
}

export interface ShareSnapshot extends WorkspaceSettings {
  panels: SharePanel[];
  theme: ThemeMode;
}

export interface ShareResult {
  error?: string;
  snapshot?: ShareSnapshot;
}
