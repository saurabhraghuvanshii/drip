import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Drip',
    // Public half of Drip's signing key: pins the extension ID to
    // khdhjcihcbofjpijjofodclahdfakjec on every machine and reinstall, so
    // saved rules and settings survive reloading the unpacked build. Not a
    // secret. The private key is kept out of git (.plan/). Remove this field
    // before uploading to the Chrome Web Store, which assigns its own ID.
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAzb27ZPINSRxljI3DbIKK/aKGFU7QDKvbCvOH1KeGahOp4lMdjVeb0SPzph0GUazxQAjsNb8XFJetlt+nPQlK7CKt3Geedabw1SZotrcixQiG1ruJRvdnKBq8kIqSFbzLs/yXsGm0Dbnw7d+fetaLTvlWIqRhesIut+zu6jzvBfBMpRjEHUTkYBH5Ebg9nO8cQoNUXo1zcm/fsLnAFroNcmDhwuJ+BI+ywVBCPbt7/8clnVS6XHLnsgHwf/E8Zf+2b4iG7NMGTcGucozXIglvaHcI1DH+WQbkC5MGutdDPROcC6BSBS+v/s1gkC7Iwv9XtgGBwWaRuH0DUzPNBVDD0QIDAQAB',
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
