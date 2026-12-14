import { useCallback, useEffect, useState } from 'react';

type FontData = { family: string };
type LocalFontWindow = Window & { queryLocalFonts?: () => Promise<FontData[]> };

// Shared across both font pickers so the permission prompt and the list load once.
let cache: string[] = [];
const listeners = new Set<(fonts: string[]) => void>();

/** Lists installed font families via the Local Font Access API, where Chrome allows it. */
export function useInstalledFonts() {
  const [fonts, setFonts] = useState<string[]>(cache);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = (window as LocalFontWindow).queryLocalFonts;

  useEffect(() => {
    listeners.add(setFonts);
    return () => {
      listeners.delete(setFonts);
    };
  }, []);

  const load = useCallback(async () => {
    if (!query) return;
    setLoading(true);
    setError(null);
    try {
      const all = await query.call(window);
      cache = [...new Set(all.map((font) => font.family))].sort((a, b) => a.localeCompare(b));
      for (const listener of listeners) listener(cache);
    } catch {
      setError('Chrome did not allow listing fonts. Type a font name or upload a font file instead.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  return { fonts, loading, error, load, supported: Boolean(query) };
}
