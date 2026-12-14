import { compensateForSmartDark } from './color';
import { cssDataUrl, cssString, isHexColor, stripBraces } from './css-escape';

export type ThemeMode =
  | 'none'
  | 'dark-smart'
  | 'dark-flat'
  | 'light'
  | 'sepia'
  | 'grayscale'
  | 'high-contrast'
  | 'invert';

export type ImageAsset = { name: string; dataUrl: string };

export type FontChoice =
  | { kind: 'none' }
  | { kind: 'family'; family: string }
  | { kind: 'upload'; name: string; dataUrl: string };

export type TextTransform = 'none' | 'uppercase' | 'lowercase' | 'capitalize';
export type StickerPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';

export type Design = {
  /** Selector the text, font and fun options are limited to. */
  scope: string;
  theme: ThemeMode;
  text: {
    color: string | null;
    font: FontChoice;
    zoom: number;
    weight: '' | '300' | '400' | '600' | '700' | '900';
    italic: boolean;
    lineHeight: number;
    letterSpacing: number;
    transform: TextTransform;
    align: '' | 'left' | 'center' | 'right' | 'justify';
    shadowColor: string | null;
    shadowBlur: number;
  };
  headings: { color: string | null; font: FontChoice; transform: TextTransform };
  links: { color: string | null; underline: 'keep' | 'always' | 'never' };
  background: {
    color: string | null;
    image: ImageAsset | null;
    size: 'cover' | 'contain' | 'tile' | 'stretch';
    fixed: boolean;
    dim: number;
    clearElements: boolean;
  };
  sticker: { image: ImageAsset | null; position: StickerPosition; size: number; opacity: number };
  cursor: ImageAsset | null;
  filters: { brightness: number; contrast: number; saturate: number; hueRotate: number; blur: number };
  fun: {
    rainbowText: boolean;
    shake: boolean;
    spin: boolean;
    upsideDown: boolean;
    mirror: boolean;
    tilt: number;
    roundEverything: boolean;
    outlineEverything: boolean;
    hideImages: boolean;
    grayscaleImages: boolean;
    blurImages: boolean;
  };
  /** One selector per line. */
  hide: string;
  customCss: string;
};

export function defaultDesign(): Design {
  return {
    scope: 'body',
    theme: 'none',
    text: {
      color: null,
      font: { kind: 'none' },
      zoom: 100,
      weight: '',
      italic: false,
      lineHeight: 0,
      letterSpacing: 0,
      transform: 'none',
      align: '',
      shadowColor: null,
      shadowBlur: 4,
    },
    headings: { color: null, font: { kind: 'none' }, transform: 'none' },
    links: { color: null, underline: 'keep' },
    background: { color: null, image: null, size: 'cover', fixed: true, dim: 0, clearElements: false },
    sticker: { image: null, position: 'bottom-right', size: 160, opacity: 100 },
    cursor: null,
    filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0 },
    fun: {
      rainbowText: false,
      shake: false,
      spin: false,
      upsideDown: false,
      mirror: false,
      tilt: 0,
      roundEverything: false,
      outlineEverything: false,
      hideImages: false,
      grayscaleImages: false,
      blurImages: false,
    },
    hide: '',
    customCss: '',
  };
}

/** Fill gaps in a design saved by an older version, so new options get defaults. */
export function normaliseDesign(saved: Partial<Design>): Design {
  const d = defaultDesign();
  return {
    ...d,
    ...saved,
    text: { ...d.text, ...saved.text },
    headings: { ...d.headings, ...saved.headings },
    links: { ...d.links, ...saved.links },
    background: { ...d.background, ...saved.background },
    sticker: { ...d.sticker, ...saved.sticker },
    filters: { ...d.filters, ...saved.filters },
    fun: { ...d.fun, ...saved.fun },
  };
}

const I = ' !important';
const REINVERT = 'invert(1) hue-rotate(180deg)';
const MEDIA = 'img, picture, video, canvas, iframe, embed, object';

// Changing font-family on these would turn icon fonts into letters and
// make code unreadable. :where() keeps the exclusions from adding
// specificity, so the headings font can still override the body font.
const KEEP_FONT =
  ':not(:where([class*="icon" i], [class*="glyph" i], [class^="fa"], [class*=" fa"], .material-icons, [class*="material-symbols"], code, pre, kbd, samp, code *, pre *))';

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
]);

const PALETTES = {
  'dark-flat': { bg: '#121212', fg: '#e8e8e8', border: '#333333', link: '#8ab4f8', field: '#1e1e1e', scheme: 'dark' },
  light: { bg: '#ffffff', fg: '#111111', border: '#dddddd', link: '#0b57d0', field: '#f4f4f4', scheme: 'light' },
} as const;

const THEME_FILTERS: Partial<Record<ThemeMode, string>> = {
  'dark-smart': REINVERT,
  sepia: 'sepia(0.85)',
  grayscale: 'grayscale(1)',
  'high-contrast': 'contrast(1.6)',
  invert: 'invert(1)',
};

const STICKER_PLACEMENT: Record<StickerPosition, string[]> = {
  'top-left': ['top: 16px', 'left: 16px'],
  'top-right': ['top: 16px', 'right: 16px'],
  'bottom-left': ['bottom: 16px', 'left: 16px'],
  'bottom-right': ['bottom: 16px', 'right: 16px'],
  center: ['top: 50%', 'left: 50%', 'translate: -50% -50%'],
};

function block(selector: string, declarations: string[]): string | null {
  if (declarations.length === 0) return null;
  return `${selector} {\n${declarations.map((d) => `  ${d}${I};`).join('\n')}\n}`;
}

/**
 * The family is always emitted; the @font-face carrying the file goes to the
 * asset CSS, which may arrive later (see RuleCss). Until then text falls back
 * to sans-serif, like any web font still loading.
 */
function fontFamily(font: FontChoice, slot: string): { face: string | null; family: string | null } {
  if (font.kind === 'none') return { face: null, family: null };
  if (font.kind === 'family') {
    const name = font.family.trim();
    if (!name) return { face: null, family: null };
    return { face: null, family: GENERIC_FAMILIES.has(name) ? name : `${cssString(name)}, sans-serif` };
  }
  const familyName = cssString(`restyle-${slot}`);
  const src = cssDataUrl(font.dataUrl);
  return {
    face: src ? `@font-face { font-family: ${familyName}; src: ${src}; font-display: swap; }` : null,
    family: `${familyName}, sans-serif`,
  };
}

// Images are referenced through custom properties whose values live in the
// asset CSS, so the main CSS stays small and can be injected before paint.
function imageVar(slot: ImageSlot): string {
  return `var(--restyle-${slot})`;
}

type ImageSlot = 'background' | 'sticker' | 'cursor';

function backgroundLayer(bg: Design['background'], darkSmart: boolean): string | null {
  if (!bg.image) return null;
  const image = imageVar('background');
  const dim = Math.max(0, Math.min(90, bg.dim)) / 100;
  const layers = dim > 0 ? `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim})), ${image}` : image;
  const size = { cover: 'cover', contain: 'contain', tile: 'auto', stretch: '100% 100%' }[bg.size];
  const repeat = bg.size === 'tile' ? 'repeat' : 'no-repeat';
  // A fixed layer behind the page rather than a body background, so it can
  // be counter-inverted in smart dark mode and survives body transforms.
  return [
    block('body', ['background-color: transparent', 'background-image: none']),
    block('body::before', [
      'content: ""',
      `position: ${bg.fixed ? 'fixed' : 'absolute'}`,
      'inset: 0',
      'z-index: -1',
      'pointer-events: none',
      `background: ${layers} center / ${size} ${repeat}`,
      ...(darkSmart ? [`filter: ${REINVERT}`] : []),
    ]),
  ]
    .filter(Boolean)
    .join('\n');
}

const KEYFRAMES = {
  rainbow:
    '@keyframes restyle-rainbow { 0%, 100% { color: #ff004c; } 17% { color: #ff9900; } 33% { color: #ffe600; } 50% { color: #00e676; } 67% { color: #00b0ff; } 83% { color: #d500f9; } }',
  shake:
    '@keyframes restyle-shake { 0%, 100% { translate: 0 0; } 25% { translate: -4px 2px; } 50% { translate: 3px -3px; } 75% { translate: -2px -2px; } }',
  spin: '@keyframes restyle-spin { to { rotate: 360deg; } }',
};

/**
 * `main` is everything except inline files; `assets` holds the images and
 * fonts. The page injects `main` first so styling lands before first paint,
 * and `assets` once the (possibly megabytes of) file data has been read.
 */
export type RuleCss = { main: string; assets: string };

function assetCss(d: Design, faces: Array<string | null>): string {
  const vars: string[] = [];
  const images: Array<[ImageSlot, ImageAsset | null]> = [
    ['background', d.background.image],
    ['sticker', d.sticker.image],
    ['cursor', d.cursor],
  ];
  for (const [slot, image] of images) {
    const url = image ? cssDataUrl(image.dataUrl) : null;
    if (url) vars.push(`--restyle-${slot}: ${url}`);
  }
  return [block(':root', vars), ...faces].filter((part): part is string => Boolean(part)).join('\n\n');
}

/** Turn a visual design into CSS. Pure, so it runs the same in the panel and the page. */
export function designToCss(d: Design): RuleCss {
  const out: Array<string | null> = [];
  const scope = stripBraces(d.scope).trim() || 'body';
  const text = `:is(${scope}, ${scope} *)`;
  const darkSmart = d.theme === 'dark-smart';
  // User-picked colours, adjusted so smart dark's inversion shows them as chosen.
  const color = (hex: string) => (darkSmart ? compensateForSmartDark(hex) : hex);
  const keyframes = new Set<string>();

  // Theme: flat colour palettes.
  if (d.theme === 'dark-flat' || d.theme === 'light') {
    const p = PALETTES[d.theme];
    out.push(block('html', [`background-color: ${p.bg}`, `color-scheme: ${p.scheme}`]));
    out.push(
      block(text, [
        `background-color: ${p.bg}`,
        ...(d.fun.rainbowText ? [] : [`color: ${p.fg}`]),
        `border-color: ${p.border}`,
      ]),
    );
    out.push(block(`${scope} :is(input, textarea, select, button)`, [`background-color: ${p.field}`]));
    if (!d.fun.rainbowText) out.push(block(`${scope} :is(a, a *)`, [`color: ${p.link}`]));
  }

  // Whole-page filters and transforms live on <html> so they compose.
  const pageFilters: string[] = [];
  const themeFilter = THEME_FILTERS[d.theme];
  if (themeFilter) pageFilters.push(themeFilter);
  const f = d.filters;
  if (f.brightness !== 100) pageFilters.push(`brightness(${f.brightness}%)`);
  if (f.contrast !== 100) pageFilters.push(`contrast(${f.contrast}%)`);
  if (f.saturate !== 100) pageFilters.push(`saturate(${f.saturate}%)`);
  if (f.hueRotate !== 0) pageFilters.push(`hue-rotate(${f.hueRotate}deg)`);
  if (f.blur > 0) pageFilters.push(`blur(${f.blur}px)`);

  const transforms: string[] = [];
  if (d.fun.upsideDown) transforms.push('rotate(180deg)');
  if (d.fun.mirror) transforms.push('scaleX(-1)');
  if (d.fun.tilt !== 0) transforms.push(`rotate(${d.fun.tilt}deg)`);

  out.push(
    block('html', [
      // Inverting needs a light base, or pages with no background stay black.
      ...(darkSmart && !d.background.color ? ['background-color: #ffffff'] : []),
      ...(pageFilters.length ? [`filter: ${pageFilters.join(' ')}`] : []),
      ...(transforms.length ? [`transform: ${transforms.join(' ')}`, 'transform-origin: 50% 50vh'] : []),
    ]),
  );

  // Media: undo the smart-dark inversion so photos look normal, plus image effects.
  const mediaFilters: string[] = [];
  if (darkSmart) mediaFilters.push(REINVERT);
  if (d.fun.grayscaleImages) mediaFilters.push('grayscale(1)');
  if (d.fun.blurImages) mediaFilters.push('blur(6px)');
  out.push(block(`:is(${MEDIA})`, mediaFilters.length ? [`filter: ${mediaFilters.join(' ')}`] : []));
  if (darkSmart) out.push(block('[style*="background-image"]', [`filter: ${REINVERT}`]));
  if (d.fun.hideImages) out.push(block(`:is(${MEDIA})`, ['visibility: hidden']));

  // Background.
  if (isHexColor(d.background.color)) {
    out.push(block('html, body', [`background-color: ${color(d.background.color)}`]));
  }
  if (d.background.clearElements) {
    out.push(block(`${scope} *`, ['background-color: transparent']));
  }
  out.push(backgroundLayer(d.background, darkSmart));

  // Text.
  const t = d.text;
  const textDecls: string[] = [];
  if (isHexColor(t.color) && !d.fun.rainbowText) textDecls.push(`color: ${color(t.color)}`);
  if (t.weight) textDecls.push(`font-weight: ${t.weight}`);
  if (t.italic) textDecls.push('font-style: italic');
  if (t.lineHeight > 0) textDecls.push(`line-height: ${t.lineHeight}`);
  if (t.letterSpacing !== 0) textDecls.push(`letter-spacing: ${t.letterSpacing}px`);
  if (t.transform !== 'none') textDecls.push(`text-transform: ${t.transform}`);
  if (t.align) textDecls.push(`text-align: ${t.align}`);
  if (isHexColor(t.shadowColor)) textDecls.push(`text-shadow: 0 0 ${t.shadowBlur}px ${color(t.shadowColor)}`);
  out.push(block(text, textDecls));
  if (t.zoom !== 100) out.push(block(scope, [`zoom: ${t.zoom / 100}`]));

  const bodyFont = fontFamily(t.font, 'text');
  if (bodyFont.family) out.push(block(`${text}${KEEP_FONT}`, [`font-family: ${bodyFont.family}`]));

  // Headings.
  const h = d.headings;
  const headings = `${scope} :is(h1, h2, h3, h4, h5, h6, h1 *, h2 *, h3 *, h4 *, h5 *, h6 *)`;
  const headingFont = fontFamily(h.font, 'headings');
  out.push(
    block(headings, [
      ...(isHexColor(h.color) && !d.fun.rainbowText ? [`color: ${color(h.color)}`] : []),
      ...(headingFont.family ? [`font-family: ${headingFont.family}`] : []),
      ...(h.transform !== 'none' ? [`text-transform: ${h.transform}`] : []),
    ]),
  );

  // Links.
  const l = d.links;
  out.push(
    block(`${scope} :is(a, a *)`, [
      ...(isHexColor(l.color) && !d.fun.rainbowText ? [`color: ${color(l.color)}`] : []),
      ...(l.underline === 'always' ? ['text-decoration: underline'] : []),
      ...(l.underline === 'never' ? ['text-decoration: none'] : []),
    ]),
  );

  // Fun.
  const fun = d.fun;
  if (fun.rainbowText) {
    keyframes.add(KEYFRAMES.rainbow);
    out.push(block(`${scope} *`, ['animation: restyle-rainbow 3s linear infinite']));
  }
  // rotate and translate are separate properties, so spin and shake combine.
  const bodyAnimations: string[] = [];
  if (fun.spin) {
    keyframes.add(KEYFRAMES.spin);
    bodyAnimations.push('restyle-spin 12s linear infinite');
  }
  if (fun.shake) {
    keyframes.add(KEYFRAMES.shake);
    bodyAnimations.push('restyle-shake 0.25s linear infinite');
  }
  if (bodyAnimations.length) {
    out.push(block('body', [`animation: ${bodyAnimations.join(', ')}`, 'transform-origin: 50% 50vh']));
  }
  if (fun.roundEverything) out.push(block(`${scope} *`, ['border-radius: 14px']));
  if (fun.outlineEverything) out.push(block(`${scope} *`, ['outline: 1px solid rgba(255, 0, 90, 0.6)']));

  // Sticker: a GIF or image pinned over the page that never blocks clicks.
  if (d.sticker.image) {
    const sticker = imageVar('sticker');
    const size = Math.max(16, Math.min(2000, d.sticker.size));
    out.push(
      block('html::after', [
        'content: ""',
        'position: fixed',
        ...STICKER_PLACEMENT[d.sticker.position],
        `width: ${size}px`,
        `height: ${size}px`,
        'z-index: 2147483647',
        'pointer-events: none',
        `opacity: ${Math.max(0, Math.min(100, d.sticker.opacity)) / 100}`,
        `background: ${sticker} center / contain no-repeat`,
        ...(darkSmart ? [`filter: ${REINVERT}`] : []),
      ]),
    );
  }

  // Cursor. Chrome ignores cursor images over 128×128 and falls back to auto.
  if (d.cursor) out.push(block('html, html *', [`cursor: ${imageVar('cursor')} 4 4, auto`]));

  // Hide: one rule per selector, so a bad one does not cancel the others.
  for (const line of d.hide.split('\n')) {
    const selector = stripBraces(line).trim();
    if (selector) out.push(block(selector, ['display: none']));
  }

  const css = [...keyframes, ...out.filter((part): part is string => Boolean(part))];
  if (d.customCss.trim()) css.push(d.customCss.trim());
  return { main: css.join('\n\n'), assets: assetCss(d, [bodyFont.face, headingFont.face]) };
}
