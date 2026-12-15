import { useState } from 'react';

import { isSummaryResponse, type SummaryRequest, type SummaryResponse } from '@/lib/messages';

/** Ask the page's content script for its outline. */
export async function requestSummary(tabId: number, target?: string): Promise<SummaryResponse> {
  const request: SummaryRequest = target === undefined ? { type: 'get-summary' } : { type: 'get-summary', target };
  try {
    const reply: unknown = await browser.tabs.sendMessage(tabId, request);
    if (isSummaryResponse(reply)) return reply;
    return { ok: false, reason: 'The page sent back something unexpected.' };
  } catch {
    // No content script: the tab was open before Drip loaded, or Chrome blocks it.
    return { ok: false, reason: 'Drip is not running on this page yet. Reload the page and try again.' };
  }
}

/** Shows the outline the AI will be given, so the user can see what leaves the page. */
export function PageOutline(props: { tabId: number | null }) {
  const [result, setResult] = useState<SummaryResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const onRead = async () => {
    if (props.tabId === null) return;
    setBusy(true);
    setResult(await requestSummary(props.tabId));
    setBusy(false);
  };

  return (
    <details className="outline">
      <summary>What the AI will see</summary>
      <p className="muted small">
        A short outline of this page's structure. Only tags, ids, classes, labels and snippets of text; no form values or
        cookies.
      </p>
      <button type="button" onClick={() => void onRead()} disabled={busy || props.tabId === null}>
        {busy ? 'Reading…' : result ? 'Read again' : 'Read page outline'}
      </button>
      {result && !result.ok && <p className="error">{result.reason}</p>}
      {result?.ok && (
        <>
          <p className="muted small">
            About {result.tokens.toLocaleString()} tokens, {result.depth} levels deep
            {result.truncated ? ', cut short to fit' : ''}.
          </p>
          <pre className="outline-text">{result.text}</pre>
        </>
      )}
    </details>
  );
}
