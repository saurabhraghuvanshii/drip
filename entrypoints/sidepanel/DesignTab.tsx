import { useEffect, useMemo, useState } from 'react';

import { sanitizeCss } from '@/lib/css-sanitize';
import {
  defaultDesign,
  designToCss,
  normaliseDesign,
  type Design,
  type StickerPosition,
  type TextTransform,
  type ThemeMode,
} from '@/lib/design';
import type { PanelToPage } from '@/lib/messages';
import { findDesignRule } from '@/lib/rules';
import { saveDesign } from '@/lib/storage';
import type { Rule } from '@/lib/types';

import { CheckField, ColorField, FontField, ImageField, RangeField, Row, Section, SelectField } from './controls';
import type { PreviewStatus } from './usePreview';

const THEMES: ReadonlyArray<readonly [ThemeMode, string]> = [
  ['none', 'Page default'],
  ['dark-smart', 'Dark (smart invert, keeps photos)'],
  ['dark-flat', 'Dark (flat colours)'],
  ['light', 'Light (flat colours)'],
  ['sepia', 'Sepia'],
  ['grayscale', 'Grayscale'],
  ['high-contrast', 'High contrast'],
  ['invert', 'Invert everything'],
];

const TRANSFORMS: ReadonlyArray<readonly [TextTransform, string]> = [
  ['none', 'Unchanged'],
  ['uppercase', 'UPPERCASE'],
  ['lowercase', 'lowercase'],
  ['capitalize', 'Capitalise Words'],
];

const WEIGHTS: ReadonlyArray<readonly [Design['text']['weight'], string]> = [
  ['', 'Unchanged'],
  ['300', 'Light'],
  ['400', 'Regular'],
  ['600', 'Semibold'],
  ['700', 'Bold'],
  ['900', 'Black'],
];

const ALIGNS: ReadonlyArray<readonly [Design['text']['align'], string]> = [
  ['', 'Unchanged'],
  ['left', 'Left'],
  ['center', 'Centre'],
  ['right', 'Right'],
  ['justify', 'Justify'],
];

const UNDERLINES: ReadonlyArray<readonly [Design['links']['underline'], string]> = [
  ['keep', 'Unchanged'],
  ['always', 'Always underline'],
  ['never', 'Never underline'],
];

const BG_SIZES: ReadonlyArray<readonly [Design['background']['size'], string]> = [
  ['cover', 'Cover'],
  ['contain', 'Fit'],
  ['tile', 'Tile'],
  ['stretch', 'Stretch'],
];

const POSITIONS: ReadonlyArray<readonly [StickerPosition, string]> = [
  ['bottom-right', 'Bottom right'],
  ['bottom-left', 'Bottom left'],
  ['top-right', 'Top right'],
  ['top-left', 'Top left'],
  ['center', 'Centre'],
];

type ObjectSection = 'text' | 'headings' | 'links' | 'background' | 'sticker' | 'filters' | 'fun';

// Debounce so dragging a slider does not post a multi-megabyte GIF per pixel.
const PREVIEW_DELAY_MS = 120;

function invalidSelectors(lines: string): string[] {
  return lines
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !CSS.supports(`selector(${line})`));
}

export function DesignTab(props: {
  hostname: string;
  rules: Rule[];
  previewStatus: PreviewStatus;
  sendPreview: (message: PanelToPage) => void;
}) {
  const { hostname, rules, previewStatus, sendPreview } = props;
  const savedRule = findDesignRule(rules);
  const saved = useMemo(
    () => (savedRule?.design ? normaliseDesign(savedRule.design) : defaultDesign()),
    [savedRule?.design],
  );

  const [draft, setDraft] = useState<Design>(saved);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Follow saved changes made elsewhere (e.g. deleted in the Rules tab), but
  // never clobber edits in progress.
  useEffect(() => {
    if (!dirty) setDraft(saved);
  }, [saved, dirty]);

  const generated = useMemo(() => designToCss(draft), [draft]);
  const css = generated.assets ? `${generated.assets}\n\n${generated.main}` : generated.main;
  const check = useMemo(() => sanitizeCss(css), [css]);
  const savedRuleId = savedRule?.id ?? null;

  useEffect(() => {
    if (!dirty) {
      sendPreview({ type: 'clear-preview' });
      return;
    }
    const timer = setTimeout(() => {
      sendPreview({ type: 'preview', replacesRuleId: savedRuleId, css });
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
    // previewStatus: re-send after the page (re)connects, e.g. on reload.
  }, [css, dirty, savedRuleId, sendPreview, previewStatus]);

  const edit = (next: Design) => {
    setDraft(next);
    setDirty(true);
  };
  const set = <K extends keyof Design>(key: K, value: Design[K]) => edit({ ...draft, [key]: value });
  const patch = <S extends ObjectSection>(section: S, value: Partial<Design[S]>) =>
    edit({ ...draft, [section]: { ...draft[section], ...value } });

  const onSave = async () => {
    if (!check.ok) return;
    setSaving(true);
    setError(null);
    try {
      await saveDesign(hostname, draft);
      setDirty(false);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : '';
      setError(
        /quota/i.test(message)
          ? 'Storage is full. Remove some images or rules on other sites, or use smaller files.'
          : message || 'Could not save.',
      );
    } finally {
      setSaving(false);
    }
  };

  const onDiscard = () => {
    setDraft(saved);
    setDirty(false);
    setError(null);
  };

  const t = draft.text;
  const bg = draft.background;
  const fun = draft.fun;
  const badScope = draft.scope.trim() !== '' && invalidSelectors(draft.scope).length > 0;
  const badHides = invalidSelectors(draft.hide);

  return (
    <div className="design">
      {previewStatus === 'unavailable' && (
        <p className="notice">Reload this page to see live previews. Restyle cannot reach pages opened before it was installed.</p>
      )}

      <Section title="Theme" open>
        <SelectField label="Mode" value={draft.theme} options={THEMES} onChange={(v) => set('theme', v)} />
        {draft.theme === 'dark-smart' && (
          <p className="muted small">
            Smart dark works by inverting the page, so very bright picked colours come out duller. Use flat dark
            for exact neon colours.
          </p>
        )}
      </Section>

      <Section title="Text" open>
        <ColorField label="Colour" value={t.color} onChange={(v) => patch('text', { color: v })} />
        <FontField label="Font" value={t.font} onChange={(v) => patch('text', { font: v })} />
        <RangeField label="Zoom" value={t.zoom} min={50} max={250} step={5} unit="%" defaultValue={100} onChange={(v) => patch('text', { zoom: v })} />
        <SelectField label="Weight" value={t.weight} options={WEIGHTS} onChange={(v) => patch('text', { weight: v })} />
        <CheckField label="Italic" checked={t.italic} onChange={(v) => patch('text', { italic: v })} />
        <RangeField label="Line height" value={t.lineHeight} min={0} max={3} step={0.1} defaultValue={0} onChange={(v) => patch('text', { lineHeight: v })} />
        <RangeField label="Letter spacing" value={t.letterSpacing} min={-2} max={10} step={0.5} unit="px" defaultValue={0} onChange={(v) => patch('text', { letterSpacing: v })} />
        <SelectField label="Case" value={t.transform} options={TRANSFORMS} onChange={(v) => patch('text', { transform: v })} />
        <SelectField label="Align" value={t.align} options={ALIGNS} onChange={(v) => patch('text', { align: v })} />
        <ColorField label="Glow" value={t.shadowColor} onChange={(v) => patch('text', { shadowColor: v })} />
        {t.shadowColor && (
          <RangeField label="Glow size" value={t.shadowBlur} min={0} max={30} unit="px" defaultValue={4} onChange={(v) => patch('text', { shadowBlur: v })} />
        )}
      </Section>

      <Section title="Headings">
        <ColorField label="Colour" value={draft.headings.color} onChange={(v) => patch('headings', { color: v })} />
        <FontField label="Font" value={draft.headings.font} onChange={(v) => patch('headings', { font: v })} />
        <SelectField label="Case" value={draft.headings.transform} options={TRANSFORMS} onChange={(v) => patch('headings', { transform: v })} />
      </Section>

      <Section title="Links">
        <ColorField label="Colour" value={draft.links.color} onChange={(v) => patch('links', { color: v })} />
        <SelectField label="Underline" value={draft.links.underline} options={UNDERLINES} onChange={(v) => patch('links', { underline: v })} />
      </Section>

      <Section title="Background">
        <ColorField label="Colour" value={bg.color} onChange={(v) => patch('background', { color: v })} />
        <ImageField label="Image or GIF" value={bg.image} onChange={(v) => patch('background', { image: v })} />
        {bg.image && (
          <>
            <SelectField label="Size" value={bg.size} options={BG_SIZES} onChange={(v) => patch('background', { size: v })} />
            <CheckField label="Stay put while scrolling" checked={bg.fixed} onChange={(v) => patch('background', { fixed: v })} />
            <RangeField label="Darken" value={bg.dim} min={0} max={90} step={5} unit="%" defaultValue={0} onChange={(v) => patch('background', { dim: v })} />
          </>
        )}
        <CheckField
          label="See-through page (clear element backgrounds)"
          checked={bg.clearElements}
          onChange={(v) => patch('background', { clearElements: v })}
        />
      </Section>

      <Section title="Sticker (GIF on top of the page)">
        <ImageField label="Sticker" hint="Floats over the page and never blocks clicks." value={draft.sticker.image} onChange={(v) => patch('sticker', { image: v })} />
        {draft.sticker.image && (
          <>
            <SelectField label="Position" value={draft.sticker.position} options={POSITIONS} onChange={(v) => patch('sticker', { position: v })} />
            <RangeField label="Size" value={draft.sticker.size} min={32} max={800} step={8} unit="px" defaultValue={160} onChange={(v) => patch('sticker', { size: v })} />
            <RangeField label="Opacity" value={draft.sticker.opacity} min={10} max={100} step={5} unit="%" defaultValue={100} onChange={(v) => patch('sticker', { opacity: v })} />
          </>
        )}
      </Section>

      <Section title="Cursor">
        <ImageField label="Cursor image" hint="Keep it small: Chrome ignores cursors over 128×128 px." value={draft.cursor} onChange={(v) => set('cursor', v)} />
      </Section>

      <Section title="Colour filters">
        <RangeField label="Brightness" value={draft.filters.brightness} min={20} max={200} step={5} unit="%" defaultValue={100} onChange={(v) => patch('filters', { brightness: v })} />
        <RangeField label="Contrast" value={draft.filters.contrast} min={20} max={300} step={5} unit="%" defaultValue={100} onChange={(v) => patch('filters', { contrast: v })} />
        <RangeField label="Saturation" value={draft.filters.saturate} min={0} max={400} step={10} unit="%" defaultValue={100} onChange={(v) => patch('filters', { saturate: v })} />
        <RangeField label="Hue shift" value={draft.filters.hueRotate} min={0} max={360} step={5} unit="°" defaultValue={0} onChange={(v) => patch('filters', { hueRotate: v })} />
        <RangeField label="Blur" value={draft.filters.blur} min={0} max={10} step={0.5} unit="px" defaultValue={0} onChange={(v) => patch('filters', { blur: v })} />
      </Section>

      <Section title="Chaos">
        <CheckField label="Rainbow text" checked={fun.rainbowText} onChange={(v) => patch('fun', { rainbowText: v })} />
        <CheckField label="Shake" checked={fun.shake} onChange={(v) => patch('fun', { shake: v })} />
        <CheckField label="Slow spin" checked={fun.spin} onChange={(v) => patch('fun', { spin: v })} />
        <CheckField label="Upside down" checked={fun.upsideDown} onChange={(v) => patch('fun', { upsideDown: v })} />
        <CheckField label="Mirror" checked={fun.mirror} onChange={(v) => patch('fun', { mirror: v })} />
        <RangeField label="Tilt" value={fun.tilt} min={-20} max={20} unit="°" defaultValue={0} onChange={(v) => patch('fun', { tilt: v })} />
        <CheckField label="Round every corner" checked={fun.roundEverything} onChange={(v) => patch('fun', { roundEverything: v })} />
        <CheckField label="Outline every element" checked={fun.outlineEverything} onChange={(v) => patch('fun', { outlineEverything: v })} />
        <CheckField label="Hide images and video" checked={fun.hideImages} onChange={(v) => patch('fun', { hideImages: v })} />
        <CheckField label="Grayscale images" checked={fun.grayscaleImages} onChange={(v) => patch('fun', { grayscaleImages: v })} />
        <CheckField label="Blur images" checked={fun.blurImages} onChange={(v) => patch('fun', { blurImages: v })} />
      </Section>

      <Section title="Hide elements">
        <textarea
          rows={4}
          spellCheck={false}
          placeholder={'One CSS selector per line, e.g.\n#secondary\n.ad-banner'}
          value={draft.hide}
          onChange={(e) => set('hide', e.target.value)}
        />
        {badHides.length > 0 && <p className="error small">Not valid selectors: {badHides.join(', ')}</p>}
      </Section>

      <Section title="Advanced">
        <Row label="Apply text options to">
          <input type="text" value={draft.scope} spellCheck={false} onChange={(e) => set('scope', e.target.value)} />
        </Row>
        {badScope && <p className="error small">That is not a valid CSS selector.</p>}
        <div className="field-label">Extra CSS</div>
        <textarea
          rows={5}
          spellCheck={false}
          placeholder="Added after everything above."
          value={draft.customCss}
          onChange={(e) => set('customCss', e.target.value)}
        />
        <details className="generated">
          <summary>Show generated CSS</summary>
          <pre>{css.replace(/data:[^"')]{80,}/g, (m) => `${m.slice(0, 40)}…`) || '(nothing yet)'}</pre>
        </details>
      </Section>

      <footer className="footer">
        {!check.ok && <p className="error small">{check.reason}</p>}
        {error && <p className="error small">{error}</p>}
        <div className="footer-row">
          <span className="muted small">{dirty ? 'Previewing unsaved changes' : savedRule ? 'Saved' : 'No design yet'}</span>
          <div className="footer-actions">
            <button type="button" onClick={() => edit(defaultDesign())} title="Start from a blank design">
              Reset
            </button>
            <button type="button" onClick={onDiscard} disabled={!dirty}>
              Discard
            </button>
            <button type="button" className="primary" onClick={() => void onSave()} disabled={!dirty || saving || !check.ok}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
