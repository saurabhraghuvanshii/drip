import { buildMessages, buildRequestBody, checkSettings, describeHttpError, parseChatResponse } from '@/lib/llm';
import {
  GENERATE_PORT,
  isPanelToWorker,
  type GenerateErrorKind,
  type GenerateRequest,
  type WorkerToPanel,
} from '@/lib/messages';
import { getSettings } from '@/lib/storage';

/** Long enough for slow reasoning models, short enough that a hung request ends. */
const REQUEST_TIMEOUT_MS = 120_000;
/** A downscaled JPEG is well under this; anything bigger is not ours. */
const MAX_IMAGE_CHARS = 4_000_000;

type Port = ReturnType<typeof browser.runtime.connect>;

class GenerateError extends Error {
  constructor(
    readonly kind: GenerateErrorKind,
    message: string,
  ) {
    super(message);
  }
}

/** Providers sometimes echo the key back in error text; never pass it on. */
function redact(text: string, secret: string): string {
  return secret.length >= 4 ? text.split(secret).join('••••') : text;
}

async function generate(request: GenerateRequest, signal: AbortSignal): Promise<string> {
  // Read per request: the worker may have been restarted since the last one.
  const settings = await getSettings();
  const check = checkSettings(settings);
  if (!check.ok || !settings) throw new GenerateError('settings', check.ok ? 'Settings are missing.' : check.reason);

  const apiKey = settings.apiKey.trim();
  // Screenshots leave the machine only when the user switched them on, and only small ones.
  const image =
    settings.sendScreenshot && request.image && request.image.length <= MAX_IMAGE_CHARS ? request.image : undefined;
  const body = buildRequestBody(settings.model, buildMessages({ ...request, image }));
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  let response: Response;
  try {
    response = await fetch(check.url, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
      // Never send the user's cookies for the API host along with the key.
      credentials: 'omit',
      // A redirect could carry the Authorization header to another host.
      redirect: 'error',
    });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new GenerateError('timeout', 'The model took too long to answer. Try again or use a faster model.');
    }
    if (signal.aborted) throw new GenerateError('network', 'Cancelled.');
    throw new GenerateError('network', 'Could not reach the API. Check the address and your connection.');
  }

  const text = await response.text();
  if (!response.ok) {
    const described = describeHttpError(response.status, text, image !== undefined);
    throw new GenerateError(described.kind, redact(described.message, apiKey));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new GenerateError('bad-reply', 'The API reply was not JSON. Check the API address.');
  }
  const parsed = parseChatResponse(json);
  if (!parsed.ok) throw new GenerateError('bad-reply', redact(parsed.reason, apiKey));
  return parsed.text;
}

function onGeneratePort(port: Port): void {
  const controller = new AbortController();
  // The panel closing (or switching away) cancels the request.
  port.onDisconnect.addListener(() => controller.abort());
  const send = (message: WorkerToPanel) => {
    try {
      port.postMessage(message);
    } catch {
      // The panel went away; nothing to tell.
    }
  };

  port.onMessage.addListener((message: unknown) => {
    // Pings exist only to keep this worker alive while the request runs.
    if (!isPanelToWorker(message) || message.type !== 'generate') return;
    generate(message, controller.signal).then(
      (text) => send({ type: 'result', text }),
      (error: unknown) => {
        if (error instanceof GenerateError) send({ type: 'error', kind: error.kind, message: error.message });
        else send({ type: 'error', kind: 'network', message: 'Something went wrong while asking the model.' });
      },
    );
  });
}

export default defineBackground(() => {
  // Persisted by Chrome, but set on every worker start so it survives
  // updates and is never left in a stale state.
  browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) => console.error('Drip: setPanelBehavior failed', error));

  browser.commands.onCommand.addListener((command, tab) => {
    if (command !== 'open-panel' || tab?.windowId === undefined) return;
    // Must be called straight away: Chrome only allows opening the panel
    // inside the user gesture that the shortcut provides.
    browser.sidePanel.open({ windowId: tab.windowId }).catch((error: unknown) => {
      console.error('Drip: could not open the side panel', error);
    });
  });

  browser.runtime.onConnect.addListener((port) => {
    // Only Drip's own pages may spend the user's API key. Content scripts
    // share the extension id, so also require an extension-page URL.
    const fromPanel = port.sender?.id === browser.runtime.id && port.sender.url?.startsWith(browser.runtime.getURL('/'));
    if (port.name !== GENERATE_PORT || !fromPanel) return;
    onGeneratePort(port);
  });
});
