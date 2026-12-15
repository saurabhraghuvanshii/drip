import { sanitizeCss } from '@/lib/css-sanitize';
import { extractCss } from '@/lib/llm';
import type { PickedTarget } from '@/lib/messages';
import { existingCssFor } from '@/lib/rules';
import type { Rule } from '@/lib/types';

import { startGenerate, type GenerateHandle } from './generate';
import { requestSummary } from './PageOutline';
import { captureScreenshot } from './screenshot';

export type AskResult =
  | { ok: true; css: string; target?: string; targetMissing: boolean }
  | { ok: false; message: string; openSettings: boolean; raw?: string };

export type AskOptions = {
  hostname: string;
  tabId: number;
  prompt: string;
  /** Rules the new CSS builds on; the panel passes only what is applied. */
  rules: Rule[];
  /** A freshly picked element, or a saved rule's selector to find again. */
  target?: PickedTarget | string;
  screenshot: boolean;
  onPhase: (phase: 'reading' | 'asking') => void;
};

export type AskHandle = { result: Promise<AskResult>; cancel: () => void };

/**
 * One AI round trip from the panel: outline the page, optionally capture it,
 * ask the worker, then extract and sanitise the CSS. The reply is untrusted
 * and only ever comes back as CSS that passed the sanitiser.
 */
export function askModel(options: AskOptions): AskHandle {
  let generate: GenerateHandle | null = null;
  let cancelled = false;

  const run = async (): Promise<AskResult> => {
    options.onPhase('reading');
    const savedSelector = typeof options.target === 'string' ? options.target : undefined;
    const outline = await requestSummary(options.tabId, savedSelector);
    if (!outline.ok) return { ok: false, message: outline.reason, openSettings: false };

    let target: { selector: string; outline: string } | undefined;
    let targetMissing = false;
    if (typeof options.target === 'object') {
      target = { selector: options.target.selector, outline: options.target.outline };
    } else if (savedSelector) {
      if (outline.targetOutline) target = { selector: savedSelector, outline: outline.targetOutline };
      else targetMissing = true;
    }

    let image: string | undefined;
    if (options.screenshot) {
      try {
        image = await captureScreenshot(options.tabId);
      } catch {
        return { ok: false, message: 'Could not take a screenshot of this page. Turn screenshots off in Settings to continue.', openSettings: true };
      }
    }
    if (cancelled) return { ok: false, message: 'Cancelled.', openSettings: false };

    options.onPhase('asking');
    generate = startGenerate({
      hostname: options.hostname,
      prompt: options.prompt,
      outline: outline.text,
      existingCss: existingCssFor(options.rules),
      target,
      image,
    });
    const reply = await generate.result;
    if (reply.type === 'error') {
      const openSettings = reply.kind === 'settings' || reply.kind === 'auth' || reply.kind === 'not-found';
      return { ok: false, message: reply.message, openSettings };
    }
    const checked = sanitizeCss(extractCss(reply.text));
    if (!checked.ok) {
      return { ok: false, message: `The model's CSS was rejected: ${checked.reason}`, openSettings: false, raw: reply.text };
    }
    return { ok: true, css: checked.css, target: target?.selector, targetMissing };
  };

  return {
    result: run(),
    cancel: () => {
      cancelled = true;
      generate?.cancel();
    },
  };
}
