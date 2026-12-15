import { useEffect, useRef, useState } from 'react';

import { sanitizeCss } from '@/lib/css-sanitize';
import { extractCss } from '@/lib/llm';
import { existingCssFor } from '@/lib/rules';
import { saveNewRule } from '@/lib/storage';
import type { Rule } from '@/lib/types';

import { startGenerate, type GenerateHandle } from './generate';
import { requestSummary } from './PageOutline';

type Phase =
  | { step: 'idle' }
  | { step: 'reading' }
  | { step: 'asking' }
  | { step: 'done'; prompt: string; css: string }
  | { step: 'error'; message: string; openSettings: boolean; raw?: string };

const EXAMPLES = ['Make this page dark mode', 'Bigger text and a calmer font', 'Hide the sidebar and ads'];

export function AiTab(props: {
  hostname: string;
  tabId: number | null;
  rules: Rule[];
  hasSettings: boolean;
  onOpenSettings: () => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [phase, setPhase] = useState<Phase>({ step: 'idle' });
  const [saving, setSaving] = useState(false);
  const handle = useRef<GenerateHandle | null>(null);

  // Leaving the site or closing the panel cancels a request in flight.
  useEffect(() => () => handle.current?.cancel(), []);

  const busy = phase.step === 'reading' || phase.step === 'asking';

  const onGenerate = async () => {
    const asked = prompt.trim();
    if (!asked || props.tabId === null) return;
    setPhase({ step: 'reading' });
    const outline = await requestSummary(props.tabId);
    if (!outline.ok) {
      setPhase({ step: 'error', message: outline.reason, openSettings: false });
      return;
    }

    setPhase({ step: 'asking' });
    const current = startGenerate({
      hostname: props.hostname,
      prompt: asked,
      outline: outline.text,
      existingCss: existingCssFor(props.rules),
    });
    handle.current = current;
    const reply = await current.result;
    if (handle.current !== current) return;
    handle.current = null;

    if (reply.type === 'error') {
      const openSettings = reply.kind === 'settings' || reply.kind === 'auth' || reply.kind === 'not-found';
      setPhase({ step: 'error', message: reply.message, openSettings });
      return;
    }
    // Model output is untrusted: it goes through the same gate as everything else.
    const checked = sanitizeCss(extractCss(reply.text));
    if (!checked.ok) {
      setPhase({ step: 'error', message: `The model's CSS was rejected: ${checked.reason}`, openSettings: false, raw: reply.text });
      return;
    }
    setPhase({ step: 'done', prompt: asked, css: checked.css });
  };

  const onCancel = () => {
    handle.current?.cancel();
    handle.current = null;
    setPhase({ step: 'idle' });
  };

  const onSave = async () => {
    if (phase.step !== 'done') return;
    setSaving(true);
    try {
      await saveNewRule(props.hostname, phase.prompt, phase.css);
      setPhase({ step: 'idle' });
      setPrompt('');
    } catch (e: unknown) {
      setPhase({ step: 'error', message: e instanceof Error ? e.message : 'Could not save the rule.', openSettings: false });
    } finally {
      setSaving(false);
    }
  };

  if (!props.hasSettings) {
    return (
      <div className="tab">
        <p>To restyle with AI, add an API address, model and key.</p>
        <button type="button" className="primary" onClick={props.onOpenSettings}>
          Open Settings
        </button>
        <p className="muted small">Or use the Design and CSS tabs, which need no AI.</p>
      </div>
    );
  }

  return (
    <div className="tab ai">
      <label className="field">
        <span>What should {props.hostname} look like?</span>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void onGenerate();
          }}
          placeholder="Make this page dark mode, and hide the right sidebar"
          rows={4}
          disabled={busy}
        />
      </label>
      {prompt === '' && !busy && (
        <div className="chips">
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className="chip" onClick={() => setPrompt(example)}>
              {example}
            </button>
          ))}
        </div>
      )}
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => void onGenerate()}
          disabled={busy || prompt.trim() === '' || props.tabId === null}
        >
          {phase.step === 'reading' ? 'Reading the page…' : phase.step === 'asking' ? 'Asking the model…' : 'Generate'}
        </button>
        {busy && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      {props.rules.some((rule) => rule.enabled) && (
        <p className="muted small">Your active rules for this site are sent too, so new CSS builds on them.</p>
      )}

      {phase.step === 'error' && (
        <div className="ai-error">
          <p className="error">{phase.message}</p>
          {phase.openSettings && (
            <button type="button" className="link" onClick={props.onOpenSettings}>
              Open Settings
            </button>
          )}
          {phase.raw && (
            <details>
              <summary className="muted small">Show what the model sent</summary>
              <pre className="generated-css">{phase.raw}</pre>
            </details>
          )}
        </div>
      )}

      {phase.step === 'done' && (
        <div className="generated">
          <p className="muted small">Generated CSS. It is not applied until you save it.</p>
          <pre className="generated-css">{phase.css}</pre>
          <div className="actions">
            <button type="button" className="primary" onClick={() => void onSave()} disabled={saving}>
              {saving ? 'Saving…' : 'Save as a rule'}
            </button>
            <button type="button" onClick={() => setPhase({ step: 'idle' })} disabled={saving}>
              Discard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
