import { useEffect, useState } from 'react';

import { getTheme, isPanelTheme, saveTheme, watchTheme, type PanelTheme } from '@/lib/storage';

// The panel's own localStorage (extension origin, not a website's) mirrors
// the saved theme so public/theme-init.js can apply it before first paint;
// otherwise the panel would flash the wrong colours while storage loads.
const MIRROR_KEY = 'drip:theme';

function apply(theme: PanelTheme): void {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(MIRROR_KEY, theme);
  } catch {
    // Mirror is only an optimisation.
  }
}

/** The saved theme, applied to the panel and kept in sync across open panels. */
export function useTheme(): [PanelTheme, (theme: PanelTheme) => void] {
  const [theme, setTheme] = useState<PanelTheme>(() => {
    const current = document.documentElement.dataset.theme;
    return isPanelTheme(current) ? current : 'auto';
  });
  useEffect(() => {
    let cancelled = false;
    void getTheme().then((saved) => {
      if (cancelled) return;
      setTheme(saved);
      apply(saved);
    });
    const unwatch = watchTheme((next) => {
      setTheme(next);
      apply(next);
    });
    return () => {
      cancelled = true;
      unwatch();
    };
  }, []);
  const choose = (next: PanelTheme) => {
    setTheme(next);
    apply(next);
    void saveTheme(next);
  };
  return [theme, choose];
}
