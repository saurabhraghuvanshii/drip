import { useState } from 'react';

import { sanitizeCss } from '@/lib/css-sanitize';
import { MANUAL_LABEL } from '@/lib/rules';
import { saveNewRule } from '@/lib/storage';

import { PageOutline } from './PageOutline';


export function CssTab(props: { hostname: string; tabId: number | null }) {
  const [css, setCss] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onSave = async () => {
    setError(null);
    const result = sanitizeCss(css);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    try {
      await saveNewRule(props.hostname, MANUAL_LABEL, result.css);
      setCss('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save the rule.');
    }
  };

  return (
    <div className="tab">
      <label className="field">
        <span>Write your own CSS for {props.hostname}</span>
        <textarea
          value={css}
          onChange={(e) => setCss(e.target.value)}
          placeholder="body { background: #111 !important; }"
          rows={12}
          spellCheck={false}
        />
      </label>
      <button type="button" className="primary" onClick={() => void onSave()} disabled={css.trim() === ''}>
        Save as a new rule
      </button>
      {error && <p className="error">{error}</p>}
      <p className="muted small">Each save adds a rule you can switch off or delete in the Rules tab.</p>
      <PageOutline tabId={props.tabId} />
    </div>
  );
}
