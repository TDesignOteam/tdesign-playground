import { useEffect, useState } from 'react';

import { loadCatalog } from '../services';

import type { Framework } from '../../common/framework';
import type { VersionCatalog } from '../services';

type CatalogResult = { catalog: VersionCatalog; framework: Framework } | { error: string; framework: Framework };

export function useVersionCatalog(framework: Framework) {
  const [result, setResult] = useState<CatalogResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    loadCatalog(framework).then((catalog) => {
      if (active) setResult({ catalog, framework });
    }).catch((error: unknown) => {
      if (!active) return;
      setResult({ error: error instanceof Error ? error.message : String(error), framework });
    });
    return () => {
      active = false;
    };
  }, [attempt, framework]);

  const current = result?.framework === framework ? result : null;
  return {
    catalog: current && 'catalog' in current ? current.catalog : null,
    error: current && 'error' in current ? current.error : null,
    retry() {
      setResult(null);
      setAttempt(current => current + 1);
    },
  };
}
