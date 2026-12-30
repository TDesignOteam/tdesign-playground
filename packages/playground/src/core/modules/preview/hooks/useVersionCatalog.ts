import { useEffect, useState } from 'react';
import { MessagePlugin } from 'tdesign-react';

import { useWorkspaceCatalog } from '@playground/core/store/workspace';

import { loadCatalog, loadRuntimeCatalog } from '../services';

export function useVersionCatalog() {
  const { catalogRequested, environment, runtime, runtimeRequest, setCatalog } = useWorkspaceCatalog();

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!catalogRequested) return;

    let active = true;

    loadCatalog(environment).then((catalog) => {
      if (active) {
        setCatalog({
          catalog,
          error: null,
        });
      }
    }).catch((error: unknown) => {
      if (!active) return;

      setCatalog({ error: error instanceof Error ? error.message : String(error) });
    });
    return () => {
      active = false;
    };
  }, [attempt, environment, setCatalog, catalogRequested]);

  useEffect(() => {
    if (!runtimeRequest || runtime) return;

    let active = true;

    loadRuntimeCatalog(environment).then((catalog) => {
      if (active) setCatalog({ runtime: catalog });
    }).catch((error: unknown) => {
      if (!active) return;

      MessagePlugin.error('无法获取运行时版本列表：' + (error instanceof Error ? error.message : String(error)));
    });
    return () => {
      active = false;
    };
  }, [attempt, environment, runtime, runtimeRequest, setCatalog]);

  return () => {
    setCatalog({
      catalog: null,
      error: null,
      runtime: null,
    });
    setAttempt(current => current + 1);
  };
}
