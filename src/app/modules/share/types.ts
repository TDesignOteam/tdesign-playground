import type { ThemeMode } from '../../../common/theme';
import type { WorkspaceSettings } from '../../store/workspace';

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

export interface ShareSnapshot extends WorkspaceSettings {
  panels: SharePanel[];
  theme: ThemeMode;
}

export interface ShareResult {
  error?: string;
  snapshot?: ShareSnapshot;
}
