import type { Environment } from '../../../common/config';
import type { Framework } from '../../../common/framework';
import type { ThemeMode } from '../../../common/theme';
import type { WorkspaceSettings } from '../workspace/types';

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
