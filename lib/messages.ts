// Contracts between the side panel and the content script.
//
// Previews travel over a long-lived port rather than one-off messages: when
// the panel closes or switches tabs the port disconnects, and the page drops
// the unsaved preview on its own. Nothing previewed can outlive the panel.

export const PREVIEW_PORT = 'drip-preview';

/**
 * Each panel tab previews in its own slot, so an AI suggestion and an unsaved
 * design can be shown together and clearing one never wipes the other.
 * Slots are layered in PREVIEW_SLOTS order, after all saved rules.
 */
export const PREVIEW_SLOTS = ['design', 'edit', 'ai'] as const;
export type PreviewSlot = (typeof PREVIEW_SLOTS)[number];

export type PanelToPage =
  | { type: 'preview'; slot: PreviewSlot; replacesRuleId: string | null; css: string }
  | { type: 'clear-preview'; slot: PreviewSlot }
  | { type: 'pick-start' }
  | { type: 'pick-cancel' };

function isPreviewSlot(value: unknown): value is PreviewSlot {
  return PREVIEW_SLOTS.some((slot) => slot === value);
}

/** An element the user picked on the page: a selector and an outline of its insides. */
export type PickedTarget = { selector: string; label: string; outline: string };

export type PageToPanel =
  | { type: 'ready' }
  | ({ type: 'picked' } & PickedTarget)
  | { type: 'pick-cancelled' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isPanelToPage(value: unknown): value is PanelToPage {
  if (!isRecord(value)) return false;
  if (value.type === 'pick-start' || value.type === 'pick-cancel') return true;
  if (!isPreviewSlot(value.slot)) return false;
  if (value.type === 'clear-preview') return true;
  return (
    value.type === 'preview' &&
    typeof value.css === 'string' &&
    (value.replacesRuleId === null || typeof value.replacesRuleId === 'string')
  );
}

export function isPageToPanel(value: unknown): value is PageToPanel {
  if (!isRecord(value)) return false;
  if (value.type === 'ready' || value.type === 'pick-cancelled') return true;
  return (
    value.type === 'picked' &&
    typeof value.selector === 'string' &&
    typeof value.label === 'string' &&
    typeof value.outline === 'string'
  );
}

// One-off request from the panel for the page outline (M2). Kept separate
// from the preview port: it needs a reply and must work with no preview open.
/** `target`: also outline the element matching this selector (Regenerate of a picked rule). */
export type SummaryRequest = { type: 'get-summary'; target?: string };

export type SummaryResponse =
  | {
      ok: true;
      text: string;
      tokens: number;
      depth: number;
      truncated: boolean;
      /** Outline of `target`, or null when it asked for one that is no longer on the page. */
      targetOutline?: string | null;
    }
  | { ok: false; reason: string };

export function isSummaryRequest(value: unknown): value is SummaryRequest {
  return isRecord(value) && value.type === 'get-summary' && (value.target === undefined || typeof value.target === 'string');
}

export function isSummaryResponse(value: unknown): value is SummaryResponse {
  if (!isRecord(value)) return false;
  if (value.ok === false) return typeof value.reason === 'string';
  return (
    value.ok === true &&
    typeof value.text === 'string' &&
    typeof value.tokens === 'number' &&
    typeof value.depth === 'number' &&
    typeof value.truncated === 'boolean' &&
    (value.targetOutline === undefined || value.targetOutline === null || typeof value.targetOutline === 'string')
  );
}

// AI generation (M3) goes over a port from the panel to the background
// worker rather than a one-off message: the panel pings while it waits, which
// keeps the worker alive through slow model replies, and closing the panel
// disconnects the port so the worker aborts the request.
export const GENERATE_PORT = 'drip-generate';

export type GenerateRequest = {
  type: 'generate';
  hostname: string;
  prompt: string;
  outline: string;
  existingCss: string;
  /** The element the user picked, if any. */
  target?: { selector: string; outline: string };
  /** JPEG data URL of the visible page, when screenshots are switched on. */
  image?: string;
};

export type PanelToWorker = GenerateRequest | { type: 'ping' };

export type GenerateErrorKind =
  | 'settings'
  | 'auth'
  | 'rate-limit'
  | 'not-found'
  | 'server'
  | 'network'
  | 'timeout'
  | 'bad-reply';

export type WorkerToPanel = { type: 'result'; text: string } | { type: 'error'; kind: GenerateErrorKind; message: string };

export function isPanelToWorker(value: unknown): value is PanelToWorker {
  if (!isRecord(value)) return false;
  if (value.type === 'ping') return true;
  return (
    value.type === 'generate' &&
    typeof value.hostname === 'string' &&
    typeof value.prompt === 'string' &&
    typeof value.outline === 'string' &&
    typeof value.existingCss === 'string' &&
    (value.target === undefined ||
      (isRecord(value.target) && typeof value.target.selector === 'string' && typeof value.target.outline === 'string')) &&
    (value.image === undefined || (typeof value.image === 'string' && value.image.startsWith('data:image/')))
  );
}

export function isWorkerToPanel(value: unknown): value is WorkerToPanel {
  if (!isRecord(value)) return false;
  if (value.type === 'result') return typeof value.text === 'string';
  return value.type === 'error' && typeof value.kind === 'string' && typeof value.message === 'string';
}
