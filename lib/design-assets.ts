import { normaliseDesign, type Design, type FontChoice, type ImageAsset } from './design';
import type { Rule } from './types';

// Inline files (data URLs) are stored apart from the rules, so a page can
// read and apply its small rules before first paint and fetch megabytes of
// GIF afterwards. In stored rules a file's dataUrl is '' and its bytes live
// under the same slot here.

export type DesignAssets = Partial<Record<'background' | 'sticker' | 'cursor' | 'textFont' | 'headingFont', string>>;

/** Keyed by rule id. */
export type SiteAssets = Record<string, DesignAssets>;

function stripImage(image: ImageAsset | null): ImageAsset | null {
  return image ? { ...image, dataUrl: '' } : null;
}

function stripFont(font: FontChoice): FontChoice {
  return font.kind === 'upload' ? { ...font, dataUrl: '' } : font;
}

export function splitAssets(design: Design): { design: Design; assets: DesignAssets } {
  const assets: DesignAssets = {};
  if (design.background.image) assets.background = design.background.image.dataUrl;
  if (design.sticker.image) assets.sticker = design.sticker.image.dataUrl;
  if (design.cursor) assets.cursor = design.cursor.dataUrl;
  if (design.text.font.kind === 'upload') assets.textFont = design.text.font.dataUrl;
  if (design.headings.font.kind === 'upload') assets.headingFont = design.headings.font.dataUrl;
  return {
    design: {
      ...design,
      background: { ...design.background, image: stripImage(design.background.image) },
      sticker: { ...design.sticker, image: stripImage(design.sticker.image) },
      cursor: stripImage(design.cursor),
      text: { ...design.text, font: stripFont(design.text.font) },
      headings: { ...design.headings, font: stripFont(design.headings.font) },
    },
    assets,
  };
}

function fillImage(image: ImageAsset | null, dataUrl: string | undefined): ImageAsset | null {
  return image && dataUrl ? { ...image, dataUrl } : image;
}

function fillFont(font: FontChoice, dataUrl: string | undefined): FontChoice {
  return font.kind === 'upload' && dataUrl ? { ...font, dataUrl } : font;
}

export function mergeAssets(design: Design, assets: DesignAssets | undefined): Design {
  if (!assets) return design;
  return {
    ...design,
    background: { ...design.background, image: fillImage(design.background.image, assets.background) },
    sticker: { ...design.sticker, image: fillImage(design.sticker.image, assets.sticker) },
    cursor: fillImage(design.cursor, assets.cursor),
    text: { ...design.text, font: fillFont(design.text.font, assets.textFont) },
    headings: { ...design.headings, font: fillFont(design.headings.font, assets.headingFont) },
  };
}

/** Rules with their files filled back in. Also fills defaults for designs saved by older versions. */
export function withAssets(rules: Rule[], assets: SiteAssets): Rule[] {
  return rules.map((rule) =>
    rule.design ? { ...rule, design: mergeAssets(normaliseDesign(rule.design), assets[rule.id]) } : rule,
  );
}

/** Drop files belonging to rules that no longer exist. */
export function pruneAssets(assets: SiteAssets, rules: Rule[]): SiteAssets {
  const ids = new Set(rules.map((rule) => rule.id));
  return Object.fromEntries(Object.entries(assets).filter(([id]) => ids.has(id)));
}
