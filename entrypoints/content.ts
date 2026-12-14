import type { SiteAssets } from '@/lib/design-assets';
import { withAssets } from '@/lib/design-assets';
import { isPanelToPage, PREVIEW_PORT, type PageToPanel } from '@/lib/messages';
import { getSiteAssets, getSiteRules, watchSiteAssets, watchSiteRules } from '@/lib/storage';
import { buildStyleTags, syncStyleTags, type Preview } from '@/lib/style-tags';
import type { Rule } from '@/lib/types';

export default defineContentScript({
  matches: ['<all_urls>'],
  // Inject before first paint so the original styling never flashes.
  runAt: 'document_start',
  async main() {
    const hostname = location.hostname;
    let rules: Rule[] = [];
    let assets: SiteAssets = {};
    let preview: Preview | null = null;
    const render = () => {
      try {
        syncStyleTags(document, buildStyleTags(withAssets(rules, assets), preview));
      } catch (error: unknown) {
        console.warn('Restyle: could not apply styles', error);
      }
    };

    watchSiteRules(hostname, (next) => {
      rules = next;
      render();
    });
    watchSiteAssets(hostname, (next) => {
      assets = next;
      render();
    });

    // Rules first: they are small, so styling lands before first paint.
    // Images and fonts can be megabytes and follow a moment later.
    // Storage reads are served in order, so request the small one first.
    const rulesRead = getSiteRules(hostname);
    const assetsRead = getSiteAssets(hostname);
    rules = await rulesRead;
    render();
    assets = await assetsRead;
    if (Object.keys(assets).length > 0) render();

    // Our tags were added before the page's own <head> styles, so they lose
    // equal-specificity ties. Move them to the end once the page has parsed.
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', render, { once: true });
    } else {
      render();
    }

    browser.runtime.onConnect.addListener((port) => {
      if (port.name !== PREVIEW_PORT || port.sender?.id !== browser.runtime.id) return;
      port.onMessage.addListener((message: unknown) => {
        if (!isPanelToPage(message)) return;
        preview =
          message.type === 'preview' ? { replacesRuleId: message.replacesRuleId, css: message.css } : null;
        render();
      });
      port.onDisconnect.addListener(() => {
        preview = null;
        render();
      });
      const ready: PageToPanel = { type: 'ready' };
      port.postMessage(ready);
    });
  },
});
