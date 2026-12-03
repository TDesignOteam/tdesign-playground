import { useEffect, useState } from 'react';

import { loadCatalog } from '../services';

import type { VersionCatalog } from '../services';

export function useVersionCatalog() {
  const [catalog, setCatalog] = useState<VersionCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    loadCatalog().then((loaded) => {
      if (active) {
        setCatalog(loaded);
        setError(null);
      }
    }).catch((error: unknown) => {
      if (!active) return;
      setError(error instanceof Error ? error.message : String(error));
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  return {
    catalog,
    error,
    retry() {
      setError(null);
      setAttempt(current => current + 1);
    },
  };
}
