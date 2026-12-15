import { useEffect, useState } from 'react';

import { getSettings, watchSettings } from '@/lib/storage';
import type { Settings } from '@/lib/types';

/** Saved AI settings, kept current. `loaded` is false until the first read. */
export function useSettings(): { settings: Settings | null; loaded: boolean } {
  const [state, setState] = useState<{ settings: Settings | null; loaded: boolean }>({ settings: null, loaded: false });
  useEffect(() => {
    let cancelled = false;
    void getSettings().then((settings) => {
      if (!cancelled) setState({ settings, loaded: true });
    });
    const unwatch = watchSettings((settings) => setState({ settings, loaded: true }));
    return () => {
      cancelled = true;
      unwatch();
    };
  }, []);
  return state;
}
