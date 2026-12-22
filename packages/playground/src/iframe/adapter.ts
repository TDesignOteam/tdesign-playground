import type { Environment } from '@common/project';

export interface PreviewAdapter {
  controls?: {
    disabled?: string;
    hoverRegion?: string;
    leaving?: string;
    select?: string;
    formLabel?: (element: Element) => string | null | undefined;
  };
  prepareLibrary: (value: unknown, framework: Environment['framework'], version: string) => { exports: unknown; plugin?: unknown };
}

export interface PreviewContext {
  environment: Environment;
  prepareLibrary: PreviewAdapter['prepareLibrary'];
}
