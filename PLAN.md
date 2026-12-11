# Restyle — build plan

Working name: **Restyle**. A Chrome extension that lets a user restyle any website with an AI prompt. Changes apply instantly and persist per site on every later visit. Personal / for-fun project.

This folder is gitignored. It is local working context for the coding agent and for me.

## Decisions already made

| Topic | Decision |
|---|---|
| Form | Chrome extension, Manifest V3 (a website cannot modify other sites) |
| Framework | WXT + React + TypeScript, pnpm |
| v1 scope | CSS only. No AI-generated JavaScript |
| UI surface | Chrome side panel |
| AI provider | Any OpenAI-compatible chat endpoint. User sets base URL, model and API key in settings |
| Key storage | `chrome.storage.local`, never synced, never committed |
| Persistence | `chrome.storage.local`, keyed by hostname |
| Backend | None in v1 |

## How it works

1. User opens the side panel on a site and types a prompt ("dark mode, hide the right sidebar").
2. The content script builds a compact DOM summary of the page.
3. The background service worker sends prompt + summary + existing CSS for this site to the LLM.
4. The LLM returns CSS only.
5. The content script injects it into a `<style id="restyle-<ruleId>">` tag. User sees the change live.
6. User clicks Keep (save) or Discard (remove the tag).
7. On every later visit, a content script running at `document_start` reads saved rules for the hostname and injects them before first paint.

## Project structure

```
entrypoints/
  background.ts          # LLM calls, message routing
  content.ts             # apply saved CSS at document_start, DOM summary, live preview
  sidepanel/             # React UI: prompt box, rule list, settings
    index.html
    main.tsx
    App.tsx
lib/
  storage.ts             # typed read/write of rules and settings
  dom-summary.ts         # page -> compact text for the model
  llm.ts                 # request builder, response parsing
  css-sanitize.ts        # validate model output before injecting
  messages.ts            # typed message contracts between contexts
  types.ts
wxt.config.ts
```

## Data model

```ts
type Rule = {
  id: string;          // crypto.randomUUID()
  prompt: string;      // what the user asked for
  css: string;
  enabled: boolean;
  createdAt: number;
};

type SiteRules = Record<string /* hostname */, Rule[]>;

type Settings = {
  baseUrl: string;
  model: string;
  apiKey: string;
};
```

Storage keys: `rules` (SiteRules), `settings` (Settings).

## Permissions

- `storage`, `sidePanel`, `scripting`, `activeTab`
- `host_permissions: ["<all_urls>"]` — needed to re-apply saved CSS on any site at load

## Milestones

### M0 — Scaffold
- [ ] `pnpm dlx wxt@latest init` with the React template
- [ ] Side panel opens from the toolbar icon
- [ ] Extension loads unpacked in Chrome with no errors
- Done when: `pnpm dev` opens Chrome with the extension and an empty side panel.

### M1 — Persistence without AI
- [ ] `lib/storage.ts` with typed helpers
- [ ] Content script at `document_start` injects enabled rules for `location.hostname`
- [ ] Side panel has a raw CSS textarea that saves a rule for the current site
- [ ] Content script listens to `storage.onChanged` and updates style tags live
- Done when: hand-written CSS for a site survives reload and browser restart.

### M2 — DOM summary
- [ ] Walk `document.body`, depth-limited, skip `script`, `style`, `svg`, `noscript`, hidden nodes
- [ ] Per element keep: tag, id, stable classes, `role`, `aria-label`, `data-testid`, first ~40 chars of text
- [ ] Collapse repeated siblings ("li ×24")
- [ ] Hard cap around 6–8k tokens; truncate deepest levels first
- Done when: summary of YouTube, GitHub and Wikipedia home pages each fit the cap and are readable.

### M3 — AI generation
- [ ] Settings screen: base URL, model, API key
- [ ] Background worker calls the chat endpoint
- [ ] System prompt rules: output CSS only, no markdown fences, use `!important`, prefer ids / `aria-*` / `data-*` / structural selectors over hashed class names, never use `@import` or remote `url()`
- [ ] Send existing CSS for the site so follow-up prompts refine instead of conflict
- [ ] `css-sanitize.ts`: strip fences, reject `@import`, remote `url()`, `expression(`, `javascript:`; confirm it parses with `new CSSStyleSheet().replaceSync`
- Done when: "make this page dark mode" works on three different sites.

### M4 — Preview, keep, undo
- [ ] Generated CSS applies as an unsaved preview
- [ ] Keep / Discard / Retry buttons
- [ ] Loading and error states (bad key, rate limit, network, invalid CSS)
- Done when: nothing is persisted unless the user clicks Keep.

### M5 — Manage rules
- [ ] Per-site rule list with toggle, delete, view/edit CSS
- [ ] "Disable everything on this site" switch
- [ ] "All sites" view listing every hostname with saved rules
- [ ] Export / import rules as JSON
- Done when: every change the user ever made can be found, switched off, or removed.

### M6 — Polish
- [ ] Icon, name, empty states
- [ ] Keyboard shortcut to open the panel
- [ ] README with install steps and a short demo GIF

## Later, not v1

- **AI-generated JavaScript** via `chrome.userScripts` (moving elements, adding buttons). Needs the user to enable the user-scripts toggle. Needs a `MutationObserver` to survive SPA re-renders.
- **Element picker**: click an element to scope the prompt to it.
- **Screenshot context** for vision models.
- **Share / import themes** between users.
- **Backend proxy** if this is ever published, so no user key is needed.

## Known risks

- **Hashed class names** (Instagram, X, many React sites) change on redeploy and break saved CSS. Mitigation: selector guidance in the system prompt; a "regenerate" button that replays the stored prompt against the current DOM.
- **Shadow DOM and iframes** are not reachable by a page-level style tag. Out of scope for v1.
- **Strict CSP sites**: content-script style tags normally still apply; if one fails, fall back to `chrome.scripting.insertCSS`.
- **Restricted pages**: `chrome://`, the Chrome Web Store and the new tab page cannot be modified. Show a clear message in the panel.
- **Flash of original styling**: avoided by injecting at `document_start`; verify in M1.

## Open questions

- Final name and icon.
- One merged rule per site, or a stack of rules (current plan: stack, so each prompt can be undone separately).
- Whether to sync rules across devices with `chrome.storage.sync` (100 KB limit, so probably no).
