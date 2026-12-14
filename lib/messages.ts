// Contracts between the side panel and the content script.
//
// Previews travel over a long-lived port rather than one-off messages: when
// the panel closes or switches tabs the port disconnects, and the page drops
// the unsaved preview on its own. Nothing previewed can outlive the panel.

export const PREVIEW_PORT = 'restyle-preview';

export type PanelToPage =
  | { type: 'preview'; replacesRuleId: string | null; css: string }
  | { type: 'clear-preview' };

export type PageToPanel = { type: 'ready' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isPanelToPage(value: unknown): value is PanelToPage {
  if (!isRecord(value)) return false;
  if (value.type === 'clear-preview') return true;
  return (
    value.type === 'preview' &&
    typeof value.css === 'string' &&
    (value.replacesRuleId === null || typeof value.replacesRuleId === 'string')
  );
}

export function isPageToPanel(value: unknown): value is PageToPanel {
  return isRecord(value) && value.type === 'ready';
}
