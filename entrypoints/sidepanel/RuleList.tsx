import { useState } from 'react';

import type { PanelToPage } from '@/lib/messages';
import { canRegenerate, ruleCss } from '@/lib/rules';
import { deleteRule, toggleRule } from '@/lib/storage';
import type { Rule } from '@/lib/types';

import { Regenerate } from './Regenerate';
import { RuleEditor } from './RuleEditor';

function shortCss(rule: Rule): string {
  // Inline images would flood the list with base64.
  return ruleCss(rule).main.replace(/data:[^"')]{80,}/g, (m) => `${m.slice(0, 40)}…`);
}

function formatDate(ms: number): string {
  return ms > 0 ? new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}

/**
 * A site's rules with toggle, delete, view and (when `editable`) edit.
 * Editing previews live only when `sendPreview` is given, i.e. for the open tab.
 */
export function RuleList(props: {
  hostname: string;
  rules: Rule[];
  editable: boolean;
  sendPreview?: (message: PanelToPage) => void;
  onOpenDesign?: () => void;
  onError: (message: string | null) => void;
  /** Set for the open tab when AI settings exist: enables Regenerate. */
  ai?: { tabId: number; screenshot: boolean };
  onShare?: (rule: Rule) => void;
}) {
  const { hostname, rules, editable, sendPreview, onOpenDesign, onError, ai, onShare } = props;
  // One rule at a time is being edited or regenerated: both use the page's edit preview.
  const [editing, setEditing] = useState<{ id: string; mode: 'edit' | 'regenerate' } | null>(null);

  const run = async (work: Promise<void>) => {
    onError(null);
    try {
      await work;
    } catch (e: unknown) {
      onError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  };

  return (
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
              <span className="rule-name" title={rule.prompt}>
                {rule.prompt}
              </span>
            </label>
            <div className="rule-actions">
              {editable && rule.design && onOpenDesign && (
                <button type="button" className="link" onClick={onOpenDesign}>
                  Edit in Design
                </button>
              )}
              {editable && ai && sendPreview && canRegenerate(rule) && editing?.id !== rule.id && (
                <button
                  type="button"
                  className="link"
                  title="Ask the AI again with this rule's request, for the page as it is now"
                  onClick={() => setEditing({ id: rule.id, mode: 'regenerate' })}
                >
                  Regenerate
                </button>
              )}
              {editable && !rule.design && editing?.id !== rule.id && (
                <button type="button" className="link" onClick={() => setEditing({ id: rule.id, mode: 'edit' })}>
                  Edit
                </button>
              )}
              {onShare && (
                <button type="button" className="link" onClick={() => onShare(rule)}>
                  Share
                </button>
              )}
              <button
                type="button"
                className="link danger"
                onClick={() => {
                  if (editing?.id === rule.id) setEditing(null);
                  void run(deleteRule(hostname, rule.id));
                }}
              >
                Delete
              </button>
            </div>
          </div>
          {rule.createdAt > 0 && <p className="muted small rule-date">Added {formatDate(rule.createdAt)}</p>}
          {rule.target && <p className="muted small rule-date">Only: <code>{rule.target}</code></p>}
          {editing?.id === rule.id && editing.mode === 'regenerate' && ai && sendPreview ? (
            <Regenerate
              hostname={hostname}
              tabId={ai.tabId}
              rule={rule}
              rules={rules}
              screenshot={ai.screenshot}
              sendPreview={sendPreview}
              onDone={() => setEditing(null)}
            />
          ) : editing?.id === rule.id ? (
            <RuleEditor hostname={hostname} rule={rule} sendPreview={sendPreview} onDone={() => setEditing(null)} />
          ) : (
            <details>
              <summary className="small muted">CSS</summary>
              <pre>{shortCss(rule)}</pre>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
