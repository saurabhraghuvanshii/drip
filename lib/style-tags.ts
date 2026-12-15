import { sanitizeCss } from './css-sanitize';
import { enabledRules, ruleCss } from './rules';
import type { Rule } from './types';

const PREFIX = 'drip-';

export type StyleTag = { key: string; css: string };
export type Preview = { slot: string; replacesRuleId: string | null; css: string };

function pushSafe(tags: StyleTag[], key: string, css: string, label: string): void {
  if (!css) return;
  const result = sanitizeCss(css);
  if (result.ok) tags.push({ key, css: result.css });
  else console.warn(`Drip: skipped "${label}": ${result.reason}`);
}

/**
 * What should be on the page: every enabled saved rule (and its files, once
 * loaded), with the rule being previewed swapped out for its draft. Anything
 * that fails sanitising is dropped rather than injected.
 */
export function buildStyleTags(saved: Rule[], previews: readonly Preview[]): StyleTag[] {
  const tags: StyleTag[] = [];
  const replaced = new Set(previews.map((p) => p.replacesRuleId));
  for (const rule of enabledRules(saved)) {
    if (replaced.has(rule.id)) continue;
    let css: { main: string; assets: string };
    try {
      css = ruleCss(rule);
    } catch (error: unknown) {
      // One corrupt rule must not stop the others from applying.
      console.warn(`Drip: skipped rule "${rule.prompt}"`, error);
      continue;
    }
    pushSafe(tags, rule.id, css.main, rule.prompt);
    pushSafe(tags, `${rule.id}-assets`, css.assets, `${rule.prompt} (files)`);
  }
  for (const preview of previews) pushSafe(tags, `preview-${preview.slot}`, preview.css, `${preview.slot} preview`);
  return tags;
}

/**
 * Make the page's Drip <style> tags match `tags` exactly, in order, so
 * later rules win ties.
 */
export function syncStyleTags(doc: Document, tags: StyleTag[]): void {
  const root = doc.documentElement;
  const wanted = new Set(tags.map((tag) => PREFIX + tag.key));

  for (const el of doc.querySelectorAll<HTMLStyleElement>(`style[id^="${PREFIX}"]`)) {
    if (!wanted.has(el.id)) el.remove();
  }

  const elements = tags.map((tag) => {
    const id = PREFIX + tag.key;
    const existing = doc.getElementById(id);
    const el = existing instanceof HTMLStyleElement ? existing : doc.createElement('style');
    el.id = id;
    if (el.textContent !== tag.css) el.textContent = tag.css;
    return el;
  });

  // Our tags belong at the end of <html> (at document_start <head> may not
  // exist yet). Leave them be when already there in order: moving a style
  // element makes Chrome re-parse it, costly with megabytes of inline GIF.
  const children = Array.from(root.children);
  const tail = children.slice(children.length - elements.length);
  const inPlace = elements.length === tail.length && elements.every((el, i) => el === tail[i]);
  if (!inPlace) root.append(...elements);
}
