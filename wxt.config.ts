import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Drip',
    description: 'Restyle any website: AI prompts, themes, fonts, GIFs and your own CSS, saved per site.',
    // unlimitedStorage lifts Chrome's 10 MB cap so GIFs fit; Drip enforces
    // its own 100 MB ceiling in lib/storage-limit.ts.
    permissions: ['storage', 'unlimitedStorage', 'sidePanel', 'scripting', 'activeTab'],
    // Saved CSS must re-apply on any site the user has restyled, at load time.
    host_permissions: ['<all_urls>'],
    // An action entry is required for the toolbar icon to exist; clicking it
    // opens the side panel (see background.ts) instead of a popup.
    action: { default_title: 'Open Drip' },
    // Not a permission: a shortcut the user can change or remove at
    // chrome://extensions/shortcuts. Handled in background.ts.
    commands: {
      'open-panel': {
        suggested_key: { default: 'Alt+Shift+D', mac: 'Alt+Shift+D' },
        description: 'Open the Drip side panel',
      },
    },
  },
});
