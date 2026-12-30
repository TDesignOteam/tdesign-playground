import type { Environment } from '@playground/common/config';
import type { Framework } from '@playground/common/framework';
import type { ThemeMode } from '@playground/common/theme';
import type { WorkspaceSettings } from '@playground/core/modules/workspace/types';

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
