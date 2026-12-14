import { useEffect, useMemo, useState } from 'react';

import { withAssets, type SiteAssets } from '@/lib/design-assets';
import { getSiteAssets, getSiteRules, watchSiteAssets, watchSiteRules } from '@/lib/storage';
import type { Rule } from '@/lib/types';

type State = { host: string | null; rules: Rule[] | null; assets: SiteAssets | null };

/** The site's rules with their images and fonts filled back in. */
export function useSiteRules(hostname: string | null): { rules: Rule[]; loaded: boolean } {
  const [state, setState] = useState<State>({ host: null, rules: null, assets: null });

  useEffect(() => {
    if (!hostname) return;
    let cancelled = false;
    setState({ host: hostname, rules: null, assets: null });
    const update = (patch: Partial<State>) => {
      if (!cancelled) setState((prev) => (prev.host === hostname ? { ...prev, ...patch } : prev));
    };
    const unwatchRules = watchSiteRules(hostname, (rules) => update({ rules }));
    const unwatchAssets = watchSiteAssets(hostname, (assets) => update({ assets }));
    void getSiteRules(hostname).then((rules) => update({ rules }));
    void getSiteAssets(hostname).then((assets) => update({ assets }));
    return () => {
      cancelled = true;
      unwatchRules();
      unwatchAssets();
    };
  }, [hostname]);

  // Rules from a previous site must never show against the new one.
  const loaded = hostname !== null && state.host === hostname && state.rules !== null && state.assets !== null;
  const rules = useMemo(
    () => (loaded && state.rules && state.assets ? withAssets(state.rules, state.assets) : []),
    [loaded, state.rules, state.assets],
  );
  return { rules, loaded };
}
