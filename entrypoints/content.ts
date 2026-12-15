import type { SiteAssets } from '@/lib/design-assets';
import { withAssets } from '@/lib/design-assets';
import { GUARD_TIMEOUT_MS, guardCss, HINT_KEY, hintFor, parseHint } from '@/lib/flash-guard';
import { describeElement, summarizeElement, summarizePage } from '@/lib/dom-summary';
import { startPicker } from '@/lib/picker';
import { selectorFor } from '@/lib/selector';
import {
  isPanelToPage,
  PREVIEW_SLOTS,
  isSummaryRequest,
  PREVIEW_PORT,
  type PageToPanel,
  type SummaryResponse,
} from '@/lib/messages';
import { getSiteAssets, getSiteState, watchSiteAssets, watchSitePaused, watchSiteRules } from '@/lib/storage';
import { buildStyleTags, syncStyleTags, type Preview } from '@/lib/style-tags';
import type { Rule } from '@/lib/types';

// Page storage can throw (sandboxed frames, storage disabled); the guard is
// best-effort, so failures just mean no guard.
function readHint(): string | null {
  try {
    return localStorage.getItem(HINT_KEY);
  } catch {
    return null;
  }
}

function writeHint(hint: string | null): void {
  try {
    if (hint === readHint()) return;
    if (hint === null) localStorage.removeItem(HINT_KEY);
    else localStorage.setItem(HINT_KEY, hint);
  } catch {
    // Ignore: see readHint.
  }
}

/** Synchronously hide the page if it was restyled last time. Returns the remover. */
function installFlashGuard(): () => void {
  const hint = parseHint(readHint());
  if (!hint) return () => {};
  const guard = document.createElement('style');
  // No id: syncStyleTags owns style[id^="drip-"] and must not touch this.
  guard.dataset.dripGuard = '';
  guard.textContent = guardCss(hint.color);
  document.documentElement.append(guard);
  const remove = () => guard.remove();
  setTimeout(remove, GUARD_TIMEOUT_MS);
  return remove;
}

/** Outline of the element a saved rule targets, or null if it is gone from the page. */
function outlineOf(selector: string): string | null {
  try {
    const el = document.querySelector(selector);
    return el ? summarizeElement(el) : null;
  } catch {
    return null;
  }
}

export default defineContentScript({
  matches: ['<all_urls>'],
  // Inject before first paint so the original styling never flashes.
  runAt: 'document_start',
  async main() {
    // Must run before the first await: after it, the browser may already paint.
    const removeGuard = installFlashGuard();
    const hostname = location.hostname;
    let rules: Rule[] = [];
    let assets: SiteAssets = {};
    // "Turn off on this site": saved rules stay stored but none apply.
    let paused = false;
    const activeRules = () => (paused ? [] : rules);
    // At most one preview per panel tab, remembered with the port that sent
    // it: when that panel disconnects only its own previews are dropped, not
    // ones from a panel that has connected since.
    const previews = new Map<string, { preview: Preview; owner: object }>();
    const orderedPreviews = (): Preview[] =>
      PREVIEW_SLOTS.flatMap((slot) => {
        const entry = previews.get(slot);
        return entry ? [entry.preview] : [];
      });
    const render = () => {
      try {
        syncStyleTags(document, buildStyleTags(withAssets(activeRules(), assets), orderedPreviews()));
      } catch (error: unknown) {
        console.warn('Drip: could not apply styles', error);
      }
    };

    const update = () => {
      render();
      writeHint(hintFor(activeRules()));
    };
    watchSiteRules(hostname, (next) => {
      rules = next;
      update();
    });
    watchSitePaused(hostname, (next) => {
      paused = next;
      update();
    });
    watchSiteAssets(hostname, (next) => {
      assets = next;
      render();
    });

    // Rules first: they are small, so styling lands before first paint.
    // Images and fonts can be megabytes and follow a moment later.
    // Storage reads are served in order, so request the small one first.
    const stateRead = getSiteState(hostname);
    const assetsRead = getSiteAssets(hostname);
    ({ rules, paused } = await stateRead);
    render();
    removeGuard();
    writeHint(hintFor(activeRules()));
    assets = await assetsRead;
    if (Object.keys(assets).length > 0) render();

    // Our tags were added before the page's own <head> styles, so they lose
    // equal-specificity ties. Move them to the end once the page has parsed.
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', render, { once: true });
    } else {
      render();
    }

    browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
      if (sender.id !== browser.runtime.id || !isSummaryRequest(message)) return;
      let response: SummaryResponse;
      try {
        response = { ok: true, ...summarizePage(document) };
        if (message.target !== undefined) response.targetOutline = outlineOf(message.target);
      } catch (error: unknown) {
        console.warn('Drip: could not summarise the page', error);
        response = { ok: false, reason: 'Could not read this page.' };
      }
      sendResponse(response);
    });

    // At most one picker at a time, owned by the panel that started it.
    let picking: { stop: () => void; owner: object } | null = null;
    const stopPicking = (owner?: object) => {
      if (!picking || (owner && picking.owner !== owner)) return;
      picking.stop();
      picking = null;
    };

    browser.runtime.onConnect.addListener((port) => {
      if (port.name !== PREVIEW_PORT || port.sender?.id !== browser.runtime.id) return;
      const post = (message: PageToPanel) => {
        try {
          port.postMessage(message);
        } catch {
          // Panel went away.
        }
      };
      port.onMessage.addListener((message: unknown) => {
        if (!isPanelToPage(message)) return;
        if (message.type === 'pick-start') {
          stopPicking();
          const stop = startPicker(document, {
            describe: describeElement,
            onPick: (el) => {
              picking = null;
              post({ type: 'picked', selector: selectorFor(el), label: describeElement(el), outline: summarizeElement(el) });
            },
            onCancel: () => {
              picking = null;
              post({ type: 'pick-cancelled' });
            },
          });
          picking = { stop, owner: port };
          return;
        }
        if (message.type === 'pick-cancel') {
          stopPicking(port);
          return;
        }
        if (message.type === 'preview') {
          const preview = { slot: message.slot, replacesRuleId: message.replacesRuleId, css: message.css };
          previews.set(message.slot, { preview, owner: port });
        } else if (previews.get(message.slot)?.owner === port) {
          // A panel can only clear what it showed itself.
          previews.delete(message.slot);
        }
        render();
      });
      port.onDisconnect.addListener(() => {
        stopPicking(port);
        for (const [slot, entry] of previews) if (entry.owner === port) previews.delete(slot);
        render();
      });
      post({ type: 'ready' });
    });
  },
});
