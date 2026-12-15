import { useEffect, useMemo, useState } from 'react';

import { sanitizeCss } from '@/lib/css-sanitize';
import type { PanelToPage } from '@/lib/messages';
import { updateRuleCss } from '@/lib/storage';
import type { Rule } from '@/lib/types';

const PREVIEW_DELAY_MS = 200;

/**
 * Edit a rule's label and CSS. With `sendPreview`, the draft replaces the
 * saved rule on the page while typing; nothing is stored until Save.
 */
export function RuleEditor(props: {
  hostname: string;
  rule: Rule;
  sendPreview?: (message: PanelToPage) => void;
  onDone: () => void;
}) {
  const { hostname, rule, sendPreview, onDone } = props;
  const [label, setLabel] = useState(rule.prompt);
  const [css, setCss] = useState(rule.css);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const check = useMemo(() => sanitizeCss(css), [css]);

  useEffect(() => {
    if (!sendPreview) return;
    // Invalid drafts are not previewed; the page keeps showing the last valid one.
    if (!check.ok) return;
    const timer = setTimeout(() => {
      sendPreview({ type: 'preview', slot: 'edit', replacesRuleId: rule.id, css: check.css });
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [check, rule.id, sendPreview]);

  // Leaving the editor in any way (Save, Cancel, switching tab) ends the preview.
  useEffect(() => () => sendPreview?.({ type: 'clear-preview', slot: 'edit' }), [sendPreview]);

  const onSave = async () => {
    if (!check.ok) {
      setError(check.reason);
      return;
    }
    setSaving(true);
    try {
      await updateRuleCss(hostname, rule.id, label.trim() || rule.prompt, check.css);
      onDone();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save the rule.');
      setSaving(false);
    }
  };

  return (
    <div className="rule-editor">
      <label className="field">
        <span>Name</span>
        <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={200} />
      </label>
      <label className="field">
        <span>CSS</span>
        <textarea value={css} onChange={(e) => setCss(e.target.value)} rows={10} spellCheck={false} />
      </label>
      {!check.ok && <p className="error small">{check.reason}</p>}
      {error && check.ok && <p className="error small">{error}</p>}
      <p className="muted small">
        {sendPreview ? 'Changes preview on the page as you type. ' : ''}Nothing is saved until you click Save.
      </p>
      <div className="actions">
        <button type="button" className="primary" onClick={() => void onSave()} disabled={saving || !check.ok}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onDone} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  );
}
