import { normaliseDesign, type Design } from './design';
import { enabledRules } from './rules';
import type { Rule } from './types';

// chrome.storage is async, and on a fast or cached page the browser can paint
// before our rules arrive. A page's own localStorage is readable
// synchronously at document_start, so we keep a tiny marker there saying
// "this site is restyled" (plus a background colour) and hide the body until
// the real styles are in.
//
// The marker is visible to the site. It holds only "on" and a colour, never
// rules or CSS, and is read back as untrusted input.

export const HINT_KEY = 'restyle:hint';

/** Safety net: the page is never hidden longer than this, whatever happens. */
export const GUARD_TIMEOUT_MS = 1000;

const HEX6 = /^#[0-9a-f]{6}$/i;

/** The background the user will see once styles land, if the design says. */
function backgroundHint(design: Design): string | null {
  const color = design.background.color;
  if (color && HEX6.test(color)) return color;
  if (design.theme === 'dark-flat') return '#121212';
  if (design.theme === 'dark-smart') return '#000000';
  if (design.theme === 'light') return '#ffffff';
  return null;
}

/** Marker for a site's rules, or null when nothing is applied. */
export function hintFor(rules: Rule[]): string | null {
  const active = enabledRules(rules);
  if (active.length === 0) return null;
  const design = active.find((rule) => rule.design)?.design;
  const color = design ? backgroundHint(normaliseDesign(design)) : null;
  return color ? `on ${color}` : 'on';
}

/** Parse a marker read from the page. Anything unexpected counts as no marker. */
export function parseHint(raw: string | null): { color: string | null } | null {
  if (raw === 'on') return { color: null };
  const match = /^on (#[0-9a-f]{6})$/i.exec(raw ?? '');
  return match?.[1] ? { color: match[1] } : null;
}

export function guardCss(color: string | null): string {
  // opacity on <body> cannot be undone by descendants, unlike visibility.
  const hide = 'body { opacity: 0 !important; }';
  // The guard goes in before the page's own styles, so it loses ties to the
  // page's !important backgrounds; the :not(#id) adds id-level specificity.
  return color ? `html:not(#restyle-guard) { background-color: ${color} !important; }\n${hide}` : hide;
}
