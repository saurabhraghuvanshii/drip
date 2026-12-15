import { storage } from '#imports';

import type { Design } from './design';
import { buildExport, mergeSite, type ExportFile, type ParsedImport, type SiteData } from './export';
import { pruneAssets, splitAssets, type SiteAssets } from './design-assets';
import { entryBytes, exceedsLimit, projectedBytes, STORAGE_LIMIT_BYTES, StorageLimitError } from './storage-limit';
import { addRule, createRule, findDesignRule, removeRule, setRuleEnabled, upsertDesign } from './rules';
import type { Rule, Settings } from './types';

// The single place that touches extension storage. Everything is in
// storage.local: uploaded images can be megabytes, far over storage.sync's
// quota, and the API key (added in M3) must never sync. Usage is capped at
// STORAGE_LIMIT_BYTES (see storage-limit.ts).
//
// Per site there are two keys:
//   site:<host>    the rules, small, read first so styling lands before paint
//   paused:<host>  present (true) while the user has switched the site off;
//                  kept apart so pausing never rewrites or loses the rules
//   assets:<host>  inline images and fonts for those rules, read second
type SiteKey = `local:site:${string}`;
type AssetsKey = `local:assets:${string}`;
type PausedKey = `local:paused:${string}`;

const SITE_PREFIX = 'site:';
const PAUSED_PREFIX = 'paused:';
const ASSETS_PREFIX = 'assets:';

function pausedKey(hostname: string): PausedKey {
  return `local:paused:${hostname}`;
}

function siteKey(hostname: string): SiteKey {
  return `local:site:${hostname}`;
}

function assetsKey(hostname: string): AssetsKey {
  return `local:assets:${hostname}`;
}

export async function getSiteRules(hostname: string): Promise<Rule[]> {
  return (await storage.getItem<Rule[]>(siteKey(hostname))) ?? [];
}

/** Rules and the paused flag in one storage read, for the page at document_start. */
export async function getSiteState(hostname: string): Promise<{ rules: Rule[]; paused: boolean }> {
  const [rules, paused] = await storage.getItems([siteKey(hostname), pausedKey(hostname)]);
  return {
    rules: Array.isArray(rules?.value) ? (rules.value as Rule[]) : [],
    paused: paused?.value === true,
  };
}

export async function getSitePaused(hostname: string): Promise<boolean> {
  return (await storage.getItem<boolean>(pausedKey(hostname))) === true;
}

export function watchSitePaused(hostname: string, onChange: (paused: boolean) => void): () => void {
  return storage.watch<boolean>(pausedKey(hostname), (next) => onChange(next === true));
}

/** Always allowed, like toggles: switching things off must never hit the storage cap. */
export async function setSitePaused(hostname: string, paused: boolean): Promise<void> {
  if (paused) await storage.setItem(pausedKey(hostname), true);
  else await storage.removeItem(pausedKey(hostname));
}

export async function getSiteAssets(hostname: string): Promise<SiteAssets> {
  return (await storage.getItem<SiteAssets>(assetsKey(hostname))) ?? {};
}

export function watchSiteRules(hostname: string, onChange: (rules: Rule[]) => void): () => void {
  return storage.watch<Rule[]>(siteKey(hostname), (next) => onChange(next ?? []));
}

export function watchSiteAssets(hostname: string, onChange: (assets: SiteAssets) => void): () => void {
  return storage.watch<SiteAssets>(assetsKey(hostname), (next) => onChange(next ?? {}));
}

async function writeSite(hostname: string, rules: Rule[], assets: SiteAssets): Promise<void> {
  const kept = pruneAssets(assets, rules);
  const hasAssets = Object.keys(kept).length > 0;
  // Remove empty keys so the "all sites" view later lists only real entries.
  const toRemove = [
    ...(rules.length === 0 ? [siteKey(hostname)] : []),
    ...(hasAssets ? [] : [assetsKey(hostname)]),
  ];
  const toSet = [
    ...(rules.length > 0 ? [{ key: siteKey(hostname), value: rules }] : []),
    ...(hasAssets ? [{ key: assetsKey(hostname), value: kept }] : []),
  ];
  await checkLimit(
    [siteKey(hostname), assetsKey(hostname)],
    toSet.map(({ key, value }) => entryBytes(key.replace(/^local:/, ''), value)),
  );
  // Assets first: a page that sees new rules should find their files ready.
  if (toSet.length) await storage.setItems(toSet.reverse());
  if (toRemove.length) await storage.removeItems(toRemove);
}

async function checkLimit(replacedKeys: string[], writtenSizes: number[]): Promise<void> {
  const area = browser.storage.local;
  const [current, replaced] = await Promise.all([
    area.getBytesInUse(null),
    area.getBytesInUse(replacedKeys.map((key) => key.replace(/^local:/, ''))),
  ]);
  const projected = projectedBytes(current, replaced, writtenSizes.reduce((a, b) => a + b, 0));
  if (exceedsLimit(current, projected)) throw new StorageLimitError(projected, STORAGE_LIMIT_BYTES);
}

async function updateSiteRules(hostname: string, change: (rules: Rule[]) => Rule[]): Promise<void> {
  const [rules, assets] = await Promise.all([getSiteRules(hostname), getSiteAssets(hostname)]);
  await writeSite(hostname, change(rules), assets);
}

/** Returns the new rule's id, so the caller can offer an undo. */
export async function saveNewRule(hostname: string, prompt: string, css: string, target?: string): Promise<string> {
  const base = createRule(prompt, css, Date.now(), crypto.randomUUID());
  const rule = target ? { ...base, target } : base;
  await updateSiteRules(hostname, (rules) => addRule(rules, rule));
  return rule.id;
}

export function deleteRule(hostname: string, ruleId: string): Promise<void> {
  return updateSiteRules(hostname, (rules) => removeRule(rules, ruleId));
}

export function toggleRule(hostname: string, ruleId: string, enabled: boolean): Promise<void> {
  return updateSiteRules(hostname, (rules) => setRuleEnabled(rules, ruleId, enabled));
}

export async function saveDesign(hostname: string, design: Design): Promise<void> {
  const [rules, assets] = await Promise.all([getSiteRules(hostname), getSiteAssets(hostname)]);
  const split = splitAssets(design);
  const next = upsertDesign(rules, split.design, Date.now(), crypto.randomUUID());
  const id = findDesignRule(next)?.id;
  if (!id) throw new Error('Could not save the design.');
  await writeSite(hostname, next, { ...assets, [id]: split.assets });
}

/** Change a hand-written or AI rule's label and CSS. Visual designs are edited in the Design tab. */
export function updateRuleCss(hostname: string, ruleId: string, prompt: string, css: string): Promise<void> {
  return updateSiteRules(hostname, (rules) =>
    rules.map((rule) => (rule.id === ruleId && !rule.design ? { ...rule, prompt, css } : rule)),
  );
}

export type SiteSummary = { hostname: string; rules: Rule[]; paused: boolean; bytes: number };

/** Every site with saved rules or a pause flag. Reads only the small keys, never the files. */
export async function listSites(): Promise<SiteSummary[]> {
  const area = browser.storage.local;
  const keys = await area.getKeys();
  const hosts = new Set<string>();
  for (const key of keys) {
    if (key.startsWith(SITE_PREFIX)) hosts.add(key.slice(SITE_PREFIX.length));
    else if (key.startsWith(PAUSED_PREFIX)) hosts.add(key.slice(PAUSED_PREFIX.length));
  }
  const small = await area.get([...hosts].flatMap((host) => [SITE_PREFIX + host, PAUSED_PREFIX + host]));
  const sites = await Promise.all(
    [...hosts].map(async (hostname): Promise<SiteSummary> => {
      const rules: unknown = small[SITE_PREFIX + hostname];
      const bytes = await area.getBytesInUse([SITE_PREFIX + hostname, ASSETS_PREFIX + hostname]);
      return {
        hostname,
        rules: Array.isArray(rules) ? (rules as Rule[]) : [],
        paused: small[PAUSED_PREFIX + hostname] === true,
        bytes,
      };
    }),
  );
  return sites.sort((a, b) => a.hostname.localeCompare(b.hostname));
}

/** Fires on any change to any site's rules, files or pause flag. */
export function watchAllSites(onChange: () => void): () => void {
  const listener = (changes: Record<string, unknown>) => {
    if (Object.keys(changes).some((key) => /^(site|assets|paused):/.test(key))) onChange();
  };
  browser.storage.local.onChanged.addListener(listener);
  return () => browser.storage.local.onChanged.removeListener(listener);
}

export async function deleteSite(hostname: string): Promise<void> {
  await storage.removeItems([siteKey(hostname), assetsKey(hostname), pausedKey(hostname)]);
}

/** One file for the given sites, or every site. Never includes settings or the API key. */
export async function exportSites(hostnames?: string[]): Promise<ExportFile> {
  const hosts = hostnames ?? (await listSites()).map((site) => site.hostname);
  const sites: Record<string, SiteData> = {};
  for (const hostname of hosts) {
    const [{ rules, paused }, assets] = await Promise.all([getSiteState(hostname), getSiteAssets(hostname)]);
    if (rules.length > 0 || paused) sites[hostname] = { rules, assets, paused };
  }
  return buildExport(sites, new Date());
}

export type ImportSummary = { added: number; skipped: number; invalid: number; sites: number; error?: string };

/**
 * Merge a parsed export into storage, site by site. Each site's write goes
 * through the storage cap; if one is refused, earlier sites stay imported and
 * the summary says where it stopped.
 */
export async function importSites(parsed: ParsedImport): Promise<ImportSummary> {
  const summary: ImportSummary = { added: 0, skipped: 0, invalid: parsed.invalid, sites: 0 };
  for (const [hostname, data] of Object.entries(parsed.sites)) {
    const [rules, assets] = await Promise.all([getSiteRules(hostname), getSiteAssets(hostname)]);
    const merged = mergeSite(rules, assets, data.rules);
    summary.skipped += merged.skipped;
    if (merged.added === 0 && !data.paused) continue;
    try {
      if (merged.added > 0) await writeSite(hostname, merged.rules, merged.assets);
      // Only pause; an import never switches back on a site the user paused.
      if (data.paused) await setSitePaused(hostname, true);
    } catch (e: unknown) {
      summary.error = e instanceof Error ? e.message : 'Could not save everything.';
      break;
    }
    summary.added += merged.added;
    summary.sites += 1;
  }
  return summary;
}

/**
 * Apply a shared theme to a site, after the user previewed it. A CSS theme
 * becomes a new rule; a visual design replaces the site's design.
 */
export async function applyTheme(hostname: string, rule: Rule): Promise<void> {
  if (rule.design) await saveDesign(hostname, rule.design);
  else await saveNewRule(hostname, rule.prompt, rule.css);
}

export async function getStorageUsage(): Promise<{ used: number; quota: number }> {
  const used = await browser.storage.local.getBytesInUse(null);
  return { used, quota: STORAGE_LIMIT_BYTES };
}

// Settings, including the API key, live only in storage.local: never synced,
// never logged. Read on every request so the worker keeps no state.
const SETTINGS_KEY = 'local:settings';

export async function getSettings(): Promise<Settings | null> {
  return storage.getItem<Settings>(SETTINGS_KEY);
}

export function watchSettings(onChange: (settings: Settings | null) => void): () => void {
  return storage.watch<Settings>(SETTINGS_KEY, onChange);
}

export async function saveSettings(settings: Settings): Promise<void> {
  const value: Settings = {
    baseUrl: settings.baseUrl.trim(),
    model: settings.model.trim(),
    apiKey: settings.apiKey.trim(),
    sendScreenshot: settings.sendScreenshot === true,
  };
  await checkLimit([SETTINGS_KEY.replace(/^local:/, '')], [entryBytes('settings', value)]);
  await storage.setItem(SETTINGS_KEY, value);
}

// Panel preferences. Not secret, but kept in storage.local with the rest.
export type PanelTheme = 'auto' | 'light' | 'dark';
const THEME_KEY = 'local:theme';

export function isPanelTheme(value: unknown): value is PanelTheme {
  return value === 'auto' || value === 'light' || value === 'dark';
}

export async function getTheme(): Promise<PanelTheme> {
  const value = await storage.getItem<string>(THEME_KEY);
  return isPanelTheme(value) ? value : 'auto';
}

export function watchTheme(onChange: (theme: PanelTheme) => void): () => void {
  return storage.watch<string>(THEME_KEY, (value) => onChange(isPanelTheme(value) ? value : 'auto'));
}

/** Tiny and only ever shrinks or replaces itself, so not counted against the cap. */
export async function saveTheme(theme: PanelTheme): Promise<void> {
  if (theme === 'auto') await storage.removeItem(THEME_KEY);
  else await storage.setItem(THEME_KEY, theme);
}
