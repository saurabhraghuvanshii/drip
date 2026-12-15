import { storage } from '#imports';

import type { Design } from './design';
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
//   assets:<host>  inline images and fonts for those rules, read second
type SiteKey = `local:site:${string}`;
type AssetsKey = `local:assets:${string}`;

function siteKey(hostname: string): SiteKey {
  return `local:site:${hostname}`;
}

function assetsKey(hostname: string): AssetsKey {
  return `local:assets:${hostname}`;
}

export async function getSiteRules(hostname: string): Promise<Rule[]> {
  return (await storage.getItem<Rule[]>(siteKey(hostname))) ?? [];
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
export async function saveNewRule(hostname: string, prompt: string, css: string): Promise<string> {
  const rule = createRule(prompt, css, Date.now(), crypto.randomUUID());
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
  };
  await checkLimit([SETTINGS_KEY.replace(/^local:/, '')], [entryBytes('settings', value)]);
  await storage.setItem(SETTINGS_KEY, value);
}
