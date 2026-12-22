import type { WorkspaceSettings } from '@app/modules/workspace/types';
import type { Framework } from '@common/framework';
import type { Environment } from '@common/project';
import type { ThemeMode } from '@common/theme';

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
