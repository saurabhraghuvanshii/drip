export type SiteResult =
  | { ok: true; hostname: string }
  | { ok: false; reason: string };

// Chrome blocks extensions from these even with <all_urls>.
const BLOCKED_HOSTS = new Set(['chromewebstore.google.com']);

/** Decide whether a tab URL is a page Restyle can style, and key it by hostname. */
export function siteFromUrl(url: string | undefined): SiteResult {
  if (!url) return { ok: false, reason: 'No page is open in this tab.' };

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: 'This tab has no valid address.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Chrome does not let extensions change this kind of page.' };
  }
  if (
    BLOCKED_HOSTS.has(parsed.hostname) ||
    (parsed.hostname === 'chrome.google.com' && parsed.pathname.startsWith('/webstore'))
  ) {
    return { ok: false, reason: 'Chrome does not let extensions change the Web Store.' };
  }
  return { ok: true, hostname: parsed.hostname };
}
