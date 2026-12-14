import { useEffect, useState } from 'react';

import { ruleCss } from '@/lib/rules';
import { deleteRule, getStorageUsage, toggleRule } from '@/lib/storage';
import type { Rule } from '@/lib/types';

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function shortCss(rule: Rule): string {
  // Inline images would flood the list with base64.
  return ruleCss(rule).main.replace(/data:[^"')]{80,}/g, (m) => `${m.slice(0, 40)}…`);
}

export function RulesTab(props: { hostname: string; rules: Rule[] }) {
  const { hostname, rules } = props;
  const [error, setError] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);

  useEffect(() => {
    void getStorageUsage().then(setUsage, () => setUsage(null));
  }, [rules]);

  const run = async (work: Promise<void>) => {
    setError(null);
    try {
      await work;
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  };

  return (
    <div className="tab">
      {error && <p className="error">{error}</p>}
      {rules.length === 0 ? (
        <p className="muted">Nothing saved for {hostname} yet.</p>
      ) : (
        <ul className="rules">
          {rules.map((rule) => (
            <li key={rule.id} className={rule.enabled ? '' : 'off'}>
              <div className="rule-head">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => void run(toggleRule(hostname, rule.id, e.target.checked))}
                  />
                  {rule.prompt}
                </label>
                <button type="button" className="link danger" onClick={() => void run(deleteRule(hostname, rule.id))}>
                  Delete
                </button>
              </div>
              <details>
                <summary className="small muted">CSS</summary>
                <pre>{shortCss(rule)}</pre>
              </details>
            </li>
          ))}
        </ul>
      )}
      {usage && (
        <p className="muted small">
          Storage: {formatMb(usage.used)} of {formatMb(usage.quota)} used across all sites.
        </p>
      )}
    </div>
  );
}
