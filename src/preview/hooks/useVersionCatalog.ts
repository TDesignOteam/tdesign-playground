import { useEffect, useState } from 'react';

import { loadCatalog } from '../services';
import { usePreviewWorkspace } from '../workspace';

export function useVersionCatalog() {
  const framework = usePreviewWorkspace(state => state.framework);
  const setCatalog = usePreviewWorkspace(state => state.setCatalog);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    loadCatalog(framework).then((catalog) => {
      if (active) setCatalog({ catalog, error: null });
    }).catch((error: unknown) => {
      if (!active) return;
      setCatalog({ catalog: null, error: error instanceof Error ? error.message : String(error) });
    });
    return () => {
      active = false;
    };
  }, [attempt, framework, setCatalog]);

  return () => {
    setCatalog({ catalog: null, error: null });
    setAttempt(current => current + 1);
  };
}
