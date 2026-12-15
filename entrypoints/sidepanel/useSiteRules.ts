import { useEffect, useMemo, useState } from 'react';

import { withAssets, type SiteAssets } from '@/lib/design-assets';
import {
  getSiteAssets,
  getSitePaused,
  getSiteRules,
  watchSiteAssets,
  watchSitePaused,
  watchSiteRules,
} from '@/lib/storage';
import type { Rule } from '@/lib/types';

type State = { host: string | null; rules: Rule[] | null; assets: SiteAssets | null; paused: boolean };

/** The site's rules with their images and fonts filled back in, and whether the site is paused. */
export function useSiteRules(hostname: string | null): { rules: Rule[]; paused: boolean; loaded: boolean } {
  const [state, setState] = useState<State>({ host: null, rules: null, assets: null, paused: false });

  useEffect(() => {
    if (!hostname) return;
    let cancelled = false;
    setState({ host: hostname, rules: null, assets: null, paused: false });
    const update = (patch: Partial<State>) => {
      if (!cancelled) setState((prev) => (prev.host === hostname ? { ...prev, ...patch } : prev));
    };
    const unwatchRules = watchSiteRules(hostname, (rules) => update({ rules }));
    const unwatchAssets = watchSiteAssets(hostname, (assets) => update({ assets }));
    const unwatchPaused = watchSitePaused(hostname, (paused) => update({ paused }));
    void getSitePaused(hostname).then((paused) => update({ paused }));
    void getSiteRules(hostname).then((rules) => update({ rules }));
    void getSiteAssets(hostname).then((assets) => update({ assets }));
    return () => {
      cancelled = true;
      unwatchRules();
      unwatchAssets();
      unwatchPaused();
    };
  }, [hostname]);

  // Rules from a previous site must never show against the new one.
  const loaded = hostname !== null && state.host === hostname && state.rules !== null && state.assets !== null;
  const rules = useMemo(
    () => (loaded && state.rules && state.assets ? withAssets(state.rules, state.assets) : []),
    [loaded, state.rules, state.assets],
  );
  return { rules, paused: loaded && state.paused, loaded };
}
