import type { WorkspaceSettings } from '@app/store/workspace';
import type { Framework } from '@common/framework';
import type { Environment } from '@common/project';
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
  framework: Framework;
  theme: ThemeMode;
}

export type ShareResult = { error: string } | {
  environment: Environment;
  snapshot: ShareSnapshot;
  warning?: string;
};
