import { useEffect, useRef, useState } from 'react';

import type { PanelToPage } from '@/lib/messages';
import { enabledRules } from '@/lib/rules';
import { updateRuleCss } from '@/lib/storage';
import type { Rule } from '@/lib/types';

import { askModel, type AskHandle } from './askModel';

type State =
  | { step: 'running'; phase: 'reading' | 'asking' }
  | { step: 'error'; message: string }
  | { step: 'ready'; css: string; targetMissing: boolean };

/**
 * Replay a rule's request against the page as it is now, for when a site's
 * markup changed and the old CSS stopped matching. The new CSS previews in
 * place of the old rule; nothing changes until Replace.
 */
export function Regenerate(props: {
  hostname: string;
  tabId: number;
  rule: Rule;
  rules: Rule[];
  screenshot: boolean;
  sendPreview: (message: PanelToPage) => void;
  onDone: () => void;
}) {
  const { hostname, tabId, rule, rules, screenshot, sendPreview, onDone } = props;
  const [state, setState] = useState<State>({ step: 'running', phase: 'reading' });
  const [attempt, setAttempt] = useState(0);
  const handle = useRef<AskHandle | null>(null);

  useEffect(() => {
    // The other rules this one sits on top of; never itself.
    const others = enabledRules(rules).filter((r) => r.id !== rule.id);
    setState({ step: 'running', phase: 'reading' });
    const current = askModel({
      hostname,
      tabId,
      prompt: rule.prompt,
      rules: others,
      target: rule.target,
      screenshot,
      onPhase: (phase) => setState({ step: 'running', phase }),
    });
    handle.current = current;
    void current.result.then((result) => {
      if (handle.current !== current) return;
      handle.current = null;
      setState(result.ok ? { step: 'ready', css: result.css, targetMissing: result.targetMissing } : { step: 'error', message: result.message });
    });
    return () => {
      current.cancel();
      if (handle.current === current) handle.current = null;
    };
    // Rules change while this is open (e.g. toggles); a new request is only made on retry.
  }, [attempt]);

  useEffect(() => {
    if (state.step === 'ready') sendPreview({ type: 'preview', slot: 'edit', replacesRuleId: rule.id, css: state.css });
  }, [state, rule.id, sendPreview]);
  useEffect(() => () => sendPreview({ type: 'clear-preview', slot: 'edit' }), [sendPreview]);

  const onReplace = async () => {
    if (state.step !== 'ready') return;
    try {
      await updateRuleCss(hostname, rule.id, rule.prompt, state.css);
      onDone();
    } catch (e: unknown) {
      setState({ step: 'error', message: e instanceof Error ? e.message : 'Could not save.' });
    }
  };

  return (
    <div className="regenerate">
      {state.step === 'running' && (
        <p className="muted small">{state.phase === 'reading' ? 'Reading the page…' : 'Asking the model…'}</p>
      )}
      {state.step === 'error' && <p className="error small">{state.message}</p>}
      {state.step === 'ready' && (
        <>
          <p className="suggestion-status">Previewing the new version. Not saved yet.</p>
          {state.targetMissing && (
            <p className="muted small">The element this rule was made for is no longer on this page, so it was redone for the whole page.</p>
          )}
          <details>
            <summary className="muted small">Show the CSS</summary>
            <pre className="generated-css">{state.css}</pre>
          </details>
        </>
      )}
      <div className="actions">
        {state.step === 'ready' && (
          <button type="button" className="primary" onClick={() => void onReplace()}>
            Replace
          </button>
        )}
        {state.step !== 'running' && (
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        )}
        <button type="button" onClick={onDone}>
          {state.step === 'running' ? 'Cancel' : 'Discard'}
        </button>
      </div>
    </div>
  );
}
