import { useEffect } from 'react';
import { MessagePlugin } from 'tdesign-react';

import { useWorkspaceCatalog } from '@playground/core/store/workspace';

import { loadCatalog, loadRuntimeCatalog } from '../services';

export function useVersionCatalog() {
  const { catalogLoading, environment, runtimeLoading, requestCatalog, setCatalog } = useWorkspaceCatalog();

  useEffect(() => {
    if (!catalogLoading) return;

    let active = true;

    loadCatalog(environment).then((catalog) => {
      if (active) {
        setCatalog({
          catalog,
          loading: false,
        });
      }
    }).catch((error: unknown) => {
      if (!active) return;

      setCatalog({
        error: error instanceof Error ? error.message : String(error),
        loading: false,
      });
    });
    return () => {
      active = false;
    };
  }, [catalogLoading, environment, setCatalog]);

  useEffect(() => {
    if (!runtimeLoading) return;

    let active = true;

    loadRuntimeCatalog(environment).then((catalog) => {
      if (active) {
        setCatalog({
          runtime: catalog,
          runtimeLoading: false,
        });
      }
    }).catch((error: unknown) => {
      if (!active) return;

      setCatalog({ runtimeLoading: false });
      MessagePlugin.error('无法获取运行时版本列表：' + (error instanceof Error ? error.message : String(error)));
    });
    return () => {
      active = false;
    };
  }, [environment, runtimeLoading, setCatalog]);

  return requestCatalog;
}
