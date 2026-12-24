import { useEffect, useState } from 'react';

import { useWorkspaceCatalog } from '../../../store/workspace';
import { loadCatalog } from '../services';

export function useVersionCatalog() {
  const { catalogRequested, environment, setCatalog } = useWorkspaceCatalog();

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!catalogRequested) return;

    let active = true;

    loadCatalog(environment).then((catalog) => {
      if (active) setCatalog({ catalog, error: null });
    }).catch((error: unknown) => {
      if (!active) return;

      setCatalog({ catalog: null, error: error instanceof Error ? error.message : String(error) });
    });
    return () => {
      active = false;
    };
  }, [attempt, environment, setCatalog, catalogRequested]);

  return () => {
    setCatalog({ catalog: null, error: null });
    setAttempt(current => current + 1);
  };
}
