import type { Recording } from '@playground/common/record';

export interface PanelConfig {
  extensionPrNumbers?: Record<string, number>;
  extensions?: string[];
  iconVersion?: string;
  id: number;
  prNumber?: number;
  runtimeVersion?: string;
  version: string;
}

export type LoadedPanels = Partial<Record<number, PanelConfig>>;

export type VersionChange = {
  runtimeVersion: string | undefined;
  version?: string;
} | { version: string } | { extensions: string[] };

export interface PullRequest {
  number: number;
  repo: string;
}

export interface ReviewContext extends PullRequest {
  base: string;
  baseSha: string;
  headSha: string;
  title: string;
}

export interface WorkspaceSettings {
  panels: PanelConfig[];
  primaryId: number;
  recording?: Recording;
  review?: ReviewContext;
  source: string;
  syncEnabled: boolean;
  visualDiff: boolean;
}
