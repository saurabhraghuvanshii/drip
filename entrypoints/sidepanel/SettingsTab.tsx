import { useState } from 'react';

import { checkSettings, DEFAULT_BASE_URL } from '@/lib/llm';
import { saveSettings, type PanelTheme } from '@/lib/storage';
import type { Settings } from '@/lib/types';

// Fill-ins for common OpenAI-compatible endpoints. Model names change often,
// so only the address is filled; the user types the model.
const PRESETS: ReadonlyArray<readonly [string, string]> = [
  ['OpenAI', DEFAULT_BASE_URL],
  ['Anthropic', 'https://api.anthropic.com/v1'],
  ['OpenRouter', 'https://openrouter.ai/api/v1'],
  ['Groq', 'https://api.groq.com/openai/v1'],
  ['Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai'],
  ['Ollama (local)', 'http://localhost:11434/v1'],
];

const THEMES: ReadonlyArray<readonly [PanelTheme, string]> = [
  ['auto', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

export function SettingsTab(props: {
  settings: Settings | null;
  theme: PanelTheme;
  onTheme: (theme: PanelTheme) => void;
}) {
  const [draft, setDraft] = useState<Settings>(
    props.settings ?? { baseUrl: DEFAULT_BASE_URL, model: '', apiKey: '' },
  );
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const set = (patch: Partial<Settings>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setStatus(null);
  };

  const onSave = async () => {
    const check = checkSettings(draft);
    if (!check.ok) {
      setStatus({ ok: false, text: check.reason });
      return;
    }
    try {
      await saveSettings(draft);
      setStatus({ ok: true, text: 'Saved.' });
    } catch (e: unknown) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : 'Could not save settings.' });
    }
  };

  return (
    <div className="tab settings">
      <h2 className="settings-heading">Appearance</h2>
      <div className="field">
        <span>Panel theme</span>
        <div className="segmented" role="radiogroup" aria-label="Panel theme">
          {THEMES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={props.theme === id}
              className={props.theme === id ? 'active' : ''}
              onClick={() => props.onTheme(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="muted small">Auto follows Chrome's light or dark mode.</span>
      </div>

      <h2 className="settings-heading">AI</h2>
      <p className="muted small">Any OpenAI-compatible chat API works.</p>
      <div className="chips">
        {PRESETS.map(([name, url]) => (
          <button
            key={name}
            type="button"
            className={draft.baseUrl === url ? 'chip active' : 'chip'}
            onClick={() => set({ baseUrl: url })}
          >
            {name}
          </button>
        ))}
      </div>
      <label className="field">
        <span>API address</span>
        <input
          type="url"
          value={draft.baseUrl}
          onChange={(e) => set({ baseUrl: e.target.value })}
          placeholder={DEFAULT_BASE_URL}
          spellCheck={false}
        />
      </label>
      <label className="field">
        <span>Model</span>
        <input
          type="text"
          value={draft.model}
          onChange={(e) => set({ model: e.target.value })}
          placeholder="e.g. gpt-5-mini"
          spellCheck={false}
        />
      </label>
      <label className="field">
        <span>API key</span>
        <div className="row-control">
          <input
            type={showKey ? 'text' : 'password'}
            value={draft.apiKey}
            onChange={(e) => set({ apiKey: e.target.value })}
            placeholder="Not needed for a local model"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" onClick={() => setShowKey((s) => !s)}>
            {showKey ? 'Hide' : 'Show'}
          </button>
        </div>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.sendScreenshot === true}
          onChange={(e) => set({ sendScreenshot: e.target.checked })}
        />
        Send a screenshot of the visible page with each request
      </label>
      <p className="muted small">
        Helps vision models (GPT-4o, Claude, Gemini) see the current look. Everything visible on the page, including
        private text, goes to your API provider. Models that cannot read images will return an error.
      </p>
      <button type="button" className="primary" onClick={() => void onSave()}>
        Save settings
      </button>
      {status && <p className={status.ok ? 'muted' : 'error'}>{status.text}</p>}
      <p className="muted small">
        The key is stored only in this browser and is sent only to the API address above, together with your request, an
        outline of the page and this site's saved CSS (plus a screenshot, if switched on above).
      </p>
    </div>
  );
}
