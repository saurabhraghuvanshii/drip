export type SanitizeResult = { ok: true; css: string } | { ok: false; reason: string };

const FENCE = /^```[\w-]*\s*\n([\s\S]*?)\n?```\s*$/;

/**
 * Comments and CSS escapes can disguise keywords (`@\69mport`, `@im/**\/port`
 * is harmless but `\75rl(` is `url(`). Checks run on a decoded copy so they
 * cannot be dodged that way.
 */
function normalise(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\([0-9a-f]{1,6})\s?/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd';
    })
    .replace(/\\(.)/g, '$1')
    .toLowerCase();
}

const FORBIDDEN: ReadonlyArray<[RegExp, string]> = [
  [/@import/, '@import is not allowed.'],
  [/expression\s*\(/, 'expression() is not allowed.'],
  [/javascript:/, 'javascript: URLs are not allowed.'],
  [/-moz-binding|behavior\s*:/, 'Script-binding properties are not allowed.'],
  [/image-set\s*\(/, 'image-set() is not allowed; use an uploaded image instead.'],
];

const URL_FN = /url\(\s*(["']?)\s*([^"')\s]*)/g;

/**
 * Gate for every piece of CSS before it reaches a page. Only inline `data:`
 * assets and `#fragment` references are allowed in url(), so a style can
 * never make the page fetch from a remote server.
 */
export function sanitizeCss(input: string): SanitizeResult {
  let css = input.trim();
  const fenced = FENCE.exec(css);
  if (fenced?.[1] !== undefined) css = fenced[1].trim();

  const plain = normalise(css);
  for (const [pattern, reason] of FORBIDDEN) {
    if (pattern.test(plain)) return { ok: false, reason };
  }
  for (const match of plain.matchAll(URL_FN)) {
    const target = match[2] ?? '';
    if (!target.startsWith('data:') && !target.startsWith('#')) {
      return { ok: false, reason: 'Remote url() is not allowed; upload the file instead.' };
    }
  }

  if (typeof CSSStyleSheet !== 'undefined') {
    try {
      new CSSStyleSheet().replaceSync(css);
    } catch {
      return { ok: false, reason: 'The CSS could not be parsed.' };
    }
  }
  return { ok: true, css };
}
