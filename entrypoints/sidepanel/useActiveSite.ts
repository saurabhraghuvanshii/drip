import { useEffect, useState } from 'react';

import { siteFromUrl, type SiteResult } from '@/lib/site';

export type ActiveTab = {
  tabId: number | null;
  url: string | null;
  site: SiteResult;
  /** Changes on every page load, including a reload of the same URL. */
  pageKey: string | null;
};

const LOADING: ActiveTab = { tabId: null, url: null, site: { ok: false, reason: 'Loading…' }, pageKey: null };

/** The active tab of this window, kept current as the user browses. */
export function useActiveSite(): ActiveTab {
  const [active, setActive] = useState<ActiveTab>(LOADING);

  useEffect(() => {
    let cancelled = false;
    let loads = 0;
    let currentTabId: number | null = null;

    const refresh = async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (cancelled) return;
      const url = tab?.url ?? null;
      const tabId = tab?.id ?? null;
      currentTabId = tabId;
      setActive({ tabId, url, site: siteFromUrl(url ?? undefined), pageKey: `${tabId}:${url}:${loads}` });
    };

    const onUpdated = (tabId: number, change: { url?: string; status?: string }) => {
      // Only the tab this panel is showing; other windows have their own panel.
      // "complete" too: a reload keeps the URL but replaces the content script.
      if (tabId !== currentTabId) return;
      if (change.status === 'complete') loads += 1;
      if (change.url || change.status === 'complete') void refresh();
    };

    void refresh();
    browser.tabs.onActivated.addListener(refresh);
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.windows.onFocusChanged.addListener(refresh);
    return () => {
      cancelled = true;
      browser.tabs.onActivated.removeListener(refresh);
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.windows.onFocusChanged.removeListener(refresh);
    };
  }, []);

  return active;
}
