import { useEffect, useMemo, useState } from 'react';

import { designToCss } from '@/lib/design';
import type { ParsedTheme } from '@/lib/export';
import type { PanelToPage } from '@/lib/messages';
import { findDesignRule } from '@/lib/rules';
import { applyTheme } from '@/lib/storage';
import type { Rule } from '@/lib/types';

/** Preview an imported theme on the page; it is saved only on Apply. */
export function ThemePreview(props: {
  hostname: string;
  theme: ParsedTheme;
  rules: Rule[];
  sendPreview: (message: PanelToPage) => void;
  onDone: (message: string | null) => void;
}) {
  const { hostname, theme, rules, sendPreview, onDone } = props;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const existingDesign = theme.rule.design ? findDesignRule(rules) : undefined;

  const css = useMemo(() => {
    if (!theme.rule.design) return theme.rule.css;
    const generated = designToCss(theme.rule.design);
    return generated.assets ? `${generated.assets}\n\n${generated.main}` : generated.main;
  }, [theme]);

  useEffect(() => {
    // A design theme previews in place of the site's own design, as Apply would.
    sendPreview({ type: 'preview', slot: 'edit', replacesRuleId: existingDesign?.id ?? null, css });
  }, [css, existingDesign?.id, sendPreview]);
  useEffect(() => () => sendPreview({ type: 'clear-preview', slot: 'edit' }), [sendPreview]);

  const onApply = async () => {
    setSaving(true);
    try {
      await applyTheme(hostname, theme.rule);
      onDone(`Applied “${theme.name}”.`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not apply the theme.');
      setSaving(false);
    }
  };

  return (
    <div className="theme-preview">
      <p className="suggestion-status">Previewing theme “{theme.name}”. Not saved yet.</p>
      {existingDesign && <p className="muted small">Applying it replaces this site's current visual design.</p>}
      {error && <p className="error small">{error}</p>}
      <div className="actions">
        <button type="button" className="primary" onClick={() => void onApply()} disabled={saving}>
          {saving ? 'Applying…' : 'Apply to this site'}
        </button>
        <button type="button" onClick={() => onDone(null)} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  );
}
