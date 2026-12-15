import { useEffect, useRef, useState } from 'react';

import { sanitizeCss } from '@/lib/css-sanitize';
import { extractCss } from '@/lib/llm';
import type { PanelToPage } from '@/lib/messages';
import { existingCssFor } from '@/lib/rules';
import { deleteRule, saveNewRule } from '@/lib/storage';
import type { Rule } from '@/lib/types';

import { startGenerate, type GenerateHandle } from './generate';
import { requestSummary } from './PageOutline';
import type { PreviewStatus } from './usePreview';

type Request =
  | { step: 'idle' }
  | { step: 'reading' }
  | { step: 'asking'; since: number }
  | { step: 'error'; message: string; openSettings: boolean; raw?: string };

/** The model's latest answer, previewed on the page until kept or discarded. */
type Suggestion = { prompt: string; css: string };

const EXAMPLES = ['Make this page dark mode', 'Bigger text and a calmer font', 'Hide the sidebar and ads'];

function useSecondsSince(since: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000));
}

export function AiTab(props: {
  hostname: string;
  tabId: number | null;
  rules: Rule[];
  hasSettings: boolean;
  onOpenSettings: () => void;
  previewStatus: PreviewStatus;
  sendPreview: (message: PanelToPage) => void;
}) {
  const { hostname, tabId, rules, previewStatus, sendPreview } = props;
  const [prompt, setPrompt] = useState('');
  const [request, setRequest] = useState<Request>({ step: 'idle' });
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [kept, setKept] = useState<{ ruleId: string; prompt: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const handle = useRef<GenerateHandle | null>(null);
  const seconds = useSecondsSince(request.step === 'asking' ? request.since : null);

  // Leaving the site or closing the panel cancels a request in flight.
  useEffect(() => () => handle.current?.cancel(), []);

  // The page shows the suggestion until Keep or Discard. Never saved here:
  // the preview lives only as long as the panel's port.
  useEffect(() => {
    if (suggestion && !showOriginal) {
      sendPreview({ type: 'preview', slot: 'ai', replacesRuleId: null, css: suggestion.css });
    } else {
      sendPreview({ type: 'clear-preview', slot: 'ai' });
    }
    // previewStatus: re-send after the page (re)connects, e.g. on reload.
  }, [suggestion, showOriginal, sendPreview, previewStatus]);

  const busy = request.step === 'reading' || request.step === 'asking';

  const run = async (asked: string) => {
    if (!asked || tabId === null) return;
    setKept(null);
    setRequest({ step: 'reading' });
    const outline = await requestSummary(tabId);
    if (!outline.ok) {
      setRequest({ step: 'error', message: outline.reason, openSettings: false });
      return;
    }

    setRequest({ step: 'asking', since: Date.now() });
    const current = startGenerate({
      hostname,
      prompt: asked,
      outline: outline.text,
      // Saved rules only: a suggestion still being previewed is not part of the site yet.
      existingCss: existingCssFor(rules),
    });
    handle.current = current;
    const reply = await current.result;
    if (handle.current !== current) return;
    handle.current = null;

    if (reply.type === 'error') {
      const openSettings = reply.kind === 'settings' || reply.kind === 'auth' || reply.kind === 'not-found';
      setRequest({ step: 'error', message: reply.message, openSettings });
      return;
    }
    // Model output is untrusted: it goes through the same gate as everything else.
    const checked = sanitizeCss(extractCss(reply.text));
    if (!checked.ok) {
      setRequest({
        step: 'error',
        message: `The model's CSS was rejected: ${checked.reason}`,
        openSettings: false,
        raw: reply.text,
      });
      return;
    }
    setShowOriginal(false);
    setSuggestion({ prompt: asked, css: checked.css });
    setRequest({ step: 'idle' });
  };

  const onCancel = () => {
    handle.current?.cancel();
    handle.current = null;
    setRequest({ step: 'idle' });
  };

  const onKeep = async () => {
    if (!suggestion) return;
    setSaving(true);
    try {
      const ruleId = await saveNewRule(hostname, suggestion.prompt, suggestion.css);
      // Cleared only after saving, so the page never flashes back to the original.
      setSuggestion(null);
      setKept({ ruleId, prompt: suggestion.prompt });
      setPrompt('');
      setRequest({ step: 'idle' });
    } catch (e: unknown) {
      setRequest({ step: 'error', message: e instanceof Error ? e.message : 'Could not save the rule.', openSettings: false });
    } finally {
      setSaving(false);
    }
  };

  const onDiscard = () => {
    setSuggestion(null);
    setRequest({ step: 'idle' });
  };

  const onUndo = async () => {
    if (!kept) return;
    try {
      await deleteRule(hostname, kept.ruleId);
      setPrompt(kept.prompt);
      setKept(null);
    } catch (e: unknown) {
      setRequest({ step: 'error', message: e instanceof Error ? e.message : 'Could not undo.', openSettings: false });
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
        <span>What should {hostname} look like?</span>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !busy) void run(prompt.trim());
          }}
          placeholder="Make this page dark mode, and hide the right sidebar"
          rows={4}
          disabled={busy}
        />
      </label>
      {prompt === '' && !busy && !suggestion && (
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
          className={suggestion ? '' : 'primary'}
          onClick={() => void run(prompt.trim())}
          disabled={busy || prompt.trim() === '' || tabId === null}
        >
          {request.step === 'reading'
            ? 'Reading the page…'
            : request.step === 'asking'
              ? `Asking the model… ${seconds}s`
              : suggestion
                ? 'Generate again'
                : 'Generate'}
        </button>
        {busy && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      {rules.some((rule) => rule.enabled) && !suggestion && (
        <p className="muted small">Your active rules for this site are sent too, so new CSS builds on them.</p>
      )}

      {request.step === 'error' && (
        <div className="ai-error">
          <p className="error">{request.message}</p>
          {suggestion && <p className="muted small">The previous suggestion is still shown on the page.</p>}
          {request.openSettings && (
            <button type="button" className="link" onClick={props.onOpenSettings}>
              Open Settings
            </button>
          )}
          {request.raw && (
            <details>
              <summary className="muted small">Show what the model sent</summary>
              <pre className="generated-css">{request.raw}</pre>
            </details>
          )}
        </div>
      )}

      {kept && !suggestion && (
        <p className="kept">
          Kept “{kept.prompt.length > 60 ? `${kept.prompt.slice(0, 59)}…` : kept.prompt}”.{' '}
          <button type="button" className="link" onClick={() => void onUndo()}>
            Undo
          </button>
        </p>
      )}

      {suggestion && (
        <div className="generated">
          <p className="suggestion-status">
            {previewStatus === 'unavailable'
              ? 'Cannot preview on this page. Reload it to see the change, or keep it anyway.'
              : showOriginal
                ? 'Showing the original page.'
                : 'Previewing on the page. Not saved yet.'}
          </p>
          <div className="actions">
            <button type="button" className="primary" onClick={() => void onKeep()} disabled={saving || busy}>
              {saving ? 'Saving…' : 'Keep'}
            </button>
            <button type="button" onClick={onDiscard} disabled={saving || busy}>
              Discard
            </button>
            <button type="button" onClick={() => void run(suggestion.prompt)} disabled={saving || busy}>
              Retry
            </button>
            <label className="compare">
              <input type="checkbox" checked={showOriginal} onChange={(e) => setShowOriginal(e.target.checked)} />
              Original
            </label>
          </div>
          <details>
            <summary className="muted small">Show the CSS</summary>
            <pre className="generated-css">{suggestion.css}</pre>
          </details>
        </div>
      )}
    </div>
  );
}
