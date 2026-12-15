// Export and import of saved rules as a JSON file. Pure: storage.ts does the
// reading and writing.
//
// An imported file is untrusted input: it may be hand-edited, from someone
// else, or malicious. Every field is type-checked, CSS goes through the
// sanitiser, designs must render, files must be inline images or fonts, and
// anything that fails is skipped and counted rather than stored.

import { sanitizeCss } from './css-sanitize';
import { isSafeDataUrl } from './css-escape';
import { designToCss, normaliseDesign, type Design } from './design';
import { mergeAssets, splitAssets, type DesignAssets, type SiteAssets } from './design-assets';
import { DESIGN_LABEL, findDesignRule } from './rules';
import type { Rule } from './types';

export const EXPORT_FORMAT = 'drip-export';
export const EXPORT_VERSION = 1;

export type SiteData = { rules: Rule[]; assets: SiteAssets; paused: boolean };

export type ExportFile = {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  /** Keyed by hostname. Never contains settings or the API key. */
  sites: Record<string, SiteData>;
};

export function buildExport(sites: Record<string, SiteData>, now: Date): ExportFile {
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: now.toISOString(), sites };
}

export function exportFileName(now: Date, hostname?: string): string {
  const day = now.toISOString().slice(0, 10);
  return hostname ? `drip-${hostname}-${day}.json` : `drip-all-sites-${day}.json`;
}

const MAX_PROMPT = 2_000;
const MAX_CSS = 1_000_000;
const ID = /^[A-Za-z0-9_-]{1,100}$/;
// Hostnames as location.hostname gives them, including IPv6 in brackets.
const HOST = /^(?:[a-z0-9-]{1,63}\.)*[a-z0-9-]{1,63}$|^\[[0-9a-f:.]+\]$/i;
const ASSET_SLOTS = ['background', 'sticker', 'cursor', 'textFont', 'headingFont'] as const;

export function isValidHostname(value: string): boolean {
  return value.length <= 253 && HOST.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readAssets(value: unknown): DesignAssets {
  const out: DesignAssets = {};
  if (!isRecord(value)) return out;
  for (const slot of ASSET_SLOTS) {
    const data = value[slot];
    if (typeof data === 'string' && isSafeDataUrl(data)) out[slot] = data;
  }
  return out;
}

/** A design must survive normalising and render to CSS that passes the sanitiser. */
function readDesign(value: unknown, assets: DesignAssets): Design | null {
  if (!isRecord(value)) return null;
  try {
    const design = mergeAssets(normaliseDesign(value as Partial<Design>), assets);
    const css = designToCss(design);
    if (!sanitizeCss(css.main).ok || !sanitizeCss(css.assets).ok) return null;
    return design;
  } catch {
    return null;
  }
}

/** A rule with its files merged back in, or null if anything is off. */
function readRule(value: unknown, assets: unknown): Rule | null {
  if (!isRecord(value)) return null;
  const { id, prompt, css, enabled, createdAt } = value;
  if (typeof id !== 'string' || !ID.test(id)) return null;
  if (typeof prompt !== 'string' || prompt.length > MAX_PROMPT) return null;
  if (typeof css !== 'string' || css.length > MAX_CSS) return null;
  if (typeof enabled !== 'boolean') return null;
  const created = typeof createdAt === 'number' && Number.isFinite(createdAt) ? createdAt : 0;

  if (value.design !== undefined) {
    const design = readDesign(value.design, readAssets(assets));
    if (!design) return null;
    return { id, prompt: DESIGN_LABEL, css: '', enabled, createdAt: created, design };
  }
  const checked = sanitizeCss(css);
  if (!checked.ok) return null;
  const rule: Rule = { id, prompt, css: checked.css, enabled, createdAt: created };
  // Only used with querySelector and shown as text, never injected as CSS.
  if (typeof value.target === 'string' && value.target.length <= 500) rule.target = value.target;
  return rule;
}

export type ParsedImport = {
  /** Rules here carry their files inline (design dataUrls filled in). */
  sites: Record<string, { rules: Rule[]; paused: boolean }>;
  /** Rules or sites that failed validation. */
  invalid: number;
};

export type ParseResult = { ok: true; value: ParsedImport } | { ok: false; reason: string };

export function parseImport(text: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'That file is not valid JSON.' };
  }
  if (!isRecord(json) || json.format !== EXPORT_FORMAT) {
    return { ok: false, reason: 'That is not a Drip export file.' };
  }
  if (json.version !== EXPORT_VERSION) {
    return { ok: false, reason: 'That export is from a newer version of Drip.' };
  }
  if (!isRecord(json.sites)) return { ok: false, reason: 'The export has no sites in it.' };

  const sites: ParsedImport['sites'] = {};
  let invalid = 0;
  for (const [host, data] of Object.entries(json.sites)) {
    if (!isValidHostname(host) || !isRecord(data) || !Array.isArray(data.rules)) {
      invalid += 1;
      continue;
    }
    const allAssets = isRecord(data.assets) ? data.assets : {};
    const rules: Rule[] = [];
    for (const raw of data.rules) {
      const id = isRecord(raw) ? raw.id : undefined;
      const rule = readRule(raw, typeof id === 'string' ? allAssets[id] : undefined);
      if (rule) rules.push(rule);
      else invalid += 1;
    }
    sites[host.toLowerCase()] = { rules, paused: data.paused === true };
  }
  return { ok: true, value: { sites, invalid } };
}

export type MergeResult = { rules: Rule[]; assets: SiteAssets; added: number; skipped: number };

/**
 * Add imported rules to a site without touching what is there: rules whose
 * id already exists are skipped (re-importing the same file is harmless), and
 * a site keeps its own visual design if it has one.
 */
export function mergeSite(existing: Rule[], existingAssets: SiteAssets, imported: Rule[]): MergeResult {
  const ids = new Set(existing.map((rule) => rule.id));
  let hasDesign = findDesignRule(existing) !== undefined;
  const rules = [...existing];
  const assets: SiteAssets = { ...existingAssets };
  let added = 0;
  let skipped = 0;
  for (const rule of imported) {
    if (ids.has(rule.id) || (rule.design && hasDesign)) {
      skipped += 1;
      continue;
    }
    ids.add(rule.id);
    if (rule.design) {
      hasDesign = true;
      const split = splitAssets(rule.design);
      rules.push({ ...rule, design: split.design });
      // A design may name a file whose data was dropped as unsafe; store only real files.
      const files = Object.fromEntries(Object.entries(split.assets).filter(([, data]) => Boolean(data)));
      if (Object.keys(files).length > 0) assets[rule.id] = files;
    } else {
      rules.push(rule);
    }
    added += 1;
  }
  return { rules, assets, added, skipped };
}

// A theme is one rule (CSS or a visual design) without any site attached, so
// it can be shared and applied to any site. Same validation as full exports.
export const THEME_FORMAT = 'drip-theme';

export type ThemeFile = {
  format: typeof THEME_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  name: string;
  /** No id, site or picked element: those only mean something on the original site. */
  rule: { prompt: string; css: string; design?: Design };
  assets?: DesignAssets;
};

/** `rule` here has its files merged in (design dataUrls filled). */
export function buildThemeFile(rule: Rule, now: Date): ThemeFile {
  const file: ThemeFile = {
    format: THEME_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    name: rule.prompt,
    rule: { prompt: rule.prompt, css: rule.css },
  };
  if (rule.design) {
    const split = splitAssets(rule.design);
    file.rule.design = split.design;
    if (Object.keys(split.assets).length > 0) file.assets = split.assets;
  }
  return file;
}

export function themeFileName(rule: Rule): string {
  const slug = rule.prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'theme';
  return `drip-theme-${slug}.json`;
}

/** A theme ready to preview and apply; `rule.id` is a placeholder until applied. */
export type ParsedTheme = { name: string; rule: Rule };

export type DripFile =
  | { ok: true; kind: 'sites'; value: ParsedImport }
  | { ok: true; kind: 'theme'; value: ParsedTheme }
  | { ok: false; reason: string };

/** Read either kind of Drip file. */
export function parseDripFile(text: string): DripFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'That file is not valid JSON.' };
  }
  if (isRecord(json) && json.format === THEME_FORMAT) {
    if (json.version !== EXPORT_VERSION) return { ok: false, reason: 'That theme is from a newer version of Drip.' };
    const raw = json.rule;
    const rule = isRecord(raw)
      ? readRule({ ...raw, id: 'theme', enabled: true, createdAt: Date.now() }, json.assets)
      : null;
    if (!rule) return { ok: false, reason: 'That theme is broken or unsafe, so it was not loaded.' };
    const name = typeof json.name === 'string' && json.name.trim() ? json.name.trim().slice(0, 120) : rule.prompt;
    return { ok: true, kind: 'theme', value: { name, rule } };
  }
  const sites = parseImport(text);
  return sites.ok ? { ok: true, kind: 'sites', value: sites.value } : sites;
}
