# Drip

Restyle any website. Describe a change to an AI, pick a look in the visual designer, or write your own CSS. You see it live on the page first, and once you keep it, it comes back every time you visit that site.

![Drip's Design tab on Wikipedia: a dark theme, pink headings, a GIF sticker and rainbow text, then switching the site off and back on](docs/demo.gif)

<sub>The demo uses the Design tab, which needs no AI.</sub>

## What it does

- **AI tab.**
  - Type what you want ("dark mode, hide the sidebar"). Drip sends the AI an outline of the page and gets back CSS. The CSS is previewed on the page, and you choose **Keep**, **Discard** or **Retry**. Tick **Original** to compare with the page as it was.
  - **Pick an element** to change just one part of the page. Hover to highlight, press ↑ to select the surrounding element, click to choose, or press Esc to stop.
  - Optionally, a screenshot of the page can be sent too, for AI models that can read images.
- **Design tab.** Visual controls, no AI needed:
  - themes: smart dark, flat dark, light, sepia, high contrast;
  - text colours, fonts (including your installed fonts or an uploaded font file), size and spacing;
  - background colour or image/GIF, a GIF sticker floating on top, and a custom cursor;
  - colour filters, "chaos" effects, and hiding elements.
- **CSS tab.** Write CSS by hand. It also shows exactly what page outline the AI would receive.
- **Rules tab.**
  - Every change you kept for this site: switch rules on or off, edit their CSS (previewed live), or delete them.
  - **Regenerate** re-asks the AI with a rule's original request, for when a site's redesign broke it. You see the new version before you replace the old one.
  - **Share** saves a single rule or design as a theme file. Anyone can import it on any site, preview it, and apply it.
  - Switch Drip off for a whole site without losing anything.
  - **All sites** lists every site you've changed.
  - Export and import your rules as a JSON file.
- **Settings.** Your AI provider and key, and a panel theme (Auto, Light or Dark).

## Install

You need Chrome (or another Chromium browser), [Node.js](https://nodejs.org) 22 or newer, and [pnpm](https://pnpm.io).

```bash
git clone <this repo>
cd drip
pnpm install
pnpm build
```

Then in Chrome:

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `.output/chrome-mv3` folder.
4. Pin Drip from the puzzle-piece menu if you want its icon in the toolbar.

Drip's extension ID is always `khdhjcihcbofjpijjofodclahdfakjec`, because the manifest includes a public signing key. That means your saved rules and settings survive reloading or reinstalling the unpacked build.

Open the panel by clicking the Drip icon or pressing **Alt+Shift+D**. You can change the shortcut at `chrome://extensions/shortcuts`.

Tabs that were already open before you installed Drip need a reload before Drip can preview on them.

## Setting up the AI

The AI tab works with any OpenAI-compatible chat API. In **Settings**:

1. Pick a provider (OpenAI, Anthropic, OpenRouter, Groq, Gemini or a local Ollama) or type any API address.
2. Enter a model name, for example `gpt-5-mini`.
3. Paste your API key and click **Save settings**.

The Design, CSS and Rules tabs work without any of this.

## Privacy and safety

- **No server.** Drip talks only to the AI address you set, and only when you click Generate.
- **What goes to the AI:**
  - your request;
  - a short outline of the page: tags, ids, class names, labels and the first few words of text;
  - the CSS you've already kept for that site;
  - the outline of the element you picked, if you picked one;
  - a screenshot of the visible page, **only** if you switch that on in Settings. It is off by default, and everything visible on screen, including private text, goes to your AI provider.

  Form values and cookies are never read.
- **Your API key stays in this browser.** It's stored locally, never synced, and sent only to the API address you chose, over https (plain http is allowed only for localhost). Exports never include it.
- **CSS only.** Drip never runs JavaScript from the AI. Every piece of CSS is checked before it touches a page. CSS that could load files from the internet (`@import`, remote `url()`), or old tricks that could run script, is refused, including disguised forms.
- **Pages never load anything because of Drip.** Images and fonts you add are stored inside Drip and inlined.
- **Nothing is saved until you click Keep or Save.** Previews disappear when you close the panel.
- **The flash guard leaves a small marker on sites.** To avoid a flash of the original page, Drip stores `drip:hint` (just "on" and a colour) in each restyled site's own `localStorage`, so that site can see it. Nothing else is stored there.

## Limits

- Chrome doesn't let extensions change `chrome://` pages, the Chrome Web Store or the new tab page.
- Content inside iframes and shadow DOM isn't restyled.
- Sites with strict security policies (CSP) don't block Drip's styles. We tested `default-src 'none'`, `style-src 'self'` and nonce-only policies.
- Sites that rename their CSS classes on every release (common on React sites like Instagram or X) can break saved CSS. The AI is told to prefer stable selectors, but some rules may need regenerating.
- Drip stores at most 100 MB in total, mostly GIFs and fonts, and at most 10 MB per file.

## Development

```bash
pnpm dev        # Chrome with the extension loaded and hot reload
pnpm compile    # type check
pnpm build      # production build into .output/chrome-mv3
pnpm zip        # zip for the Chrome Web Store
```

Before uploading to the Chrome Web Store, remove the `key` field from `wxt.config.ts`; the store assigns its own ID.

Built with [WXT](https://wxt.dev), React and TypeScript.
- `entrypoints/` holds the background worker, the content script and the side panel.
- `lib/` holds the shared logic: CSS checks, the page outline, the AI request, storage and import/export.
- `assets/icon.svg` is the source for the icons in `public/icon/`.

See [AGENTS.md](AGENTS.md) for architecture notes and the project's rules.

## License

[MIT](LICENSE)
