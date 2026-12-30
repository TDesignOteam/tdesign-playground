import type { Environment } from '@playground/common/config';

export interface IframeAdapter {
  controls?: {
    disabled?: string;
    hoverRegion?: string;
    leaving?: string;
    select?: string;
    formLabel?: (element: Element) => string | null | undefined;
  };
  prepareLibrary: (value: unknown, framework: Environment['framework'], version: string) => {
    exports: unknown;
    plugin?: unknown;
  };
}

export interface IframeContext {
  environment: Environment;
  prepareLibrary: IframeAdapter['prepareLibrary'];
}
