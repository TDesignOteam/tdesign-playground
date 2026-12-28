import type { Recording } from '../../../common/recording';

export interface PanelConfig {
  extensions?: string[];
  iconVersion?: string;
  id: number;
  prNumber?: number;
  runtimeVersion?: string;
  version: string;
}

export type VersionChange = {
  runtimeVersion: string | undefined;
  version?: string;
} | { version: string } | { extensions: string[] };

export interface ReviewContext {
  base: string;
  baseSha: string;
  headSha: string;
  number: number;
  repo: string;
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
