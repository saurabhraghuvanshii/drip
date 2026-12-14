import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Drip',
    description: 'Restyle any website with an AI prompt.',
    // unlimitedStorage lifts Chrome's 10 MB cap so GIFs fit; Drip enforces
    // its own 100 MB ceiling in lib/storage-limit.ts.
    permissions: ['storage', 'unlimitedStorage', 'sidePanel', 'scripting', 'activeTab'],
    // Saved CSS must re-apply on any site the user has restyled, at load time.
    host_permissions: ['<all_urls>'],
    // An action entry is required for the toolbar icon to exist; clicking it
    // opens the side panel (see background.ts) instead of a popup.
    action: { default_title: 'Open Drip' },
  },
});
