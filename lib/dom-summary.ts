// Builds the compact page outline that is sent to the model in M3.
//
// The model only needs enough structure to write selectors, so the outline
// keeps the hooks that make good selectors (tag, id, stable classes, role,
// aria-label, data-testid) plus a hint of visible text, and nothing else.
//
// Everything read here is untrusted page content. Text values are quoted and
// stripped of control characters so a page cannot fake extra outline lines;
// the model prompt (M3) must still present the outline as data, never as
// instructions.

/** Rough budget: about 7k tokens at ~4 characters per token. */
export const SUMMARY_MAX_CHARS = 28_000;

/** Deeper than any useful selector; also bounds the work on huge pages. */
const MAX_DEPTH = 40;
/** Stop collecting after this many elements so huge pages stay fast. */
const MAX_NODES = 6_000;
/** Shallowest depth we will cut back to before trimming lines instead. */
const MIN_DEPTH = 3;
const MAX_CLASSES = 3;
/** Distinct children shown per parent; the rest become `… N more`. */
const MAX_CHILDREN = 30;
const TEXT_CHARS = 40;
const LABEL_CHARS = 40;
const INDENT = '  ';

const SKIP_TAGS = new Set([
  'script',
  'style',
  'svg',
  'noscript',
  'template',
  'link',
  'meta',
  'head',
  'title',
  'base',
]);

/** Elements whose insides are never useful to the model. */
const LEAF_TAGS = new Set(['iframe', 'video', 'audio', 'canvas', 'img', 'picture', 'object', 'embed', 'select']);

/** Tags that carry no meaning on their own; candidates for wrapper folding. */
const WRAPPER_TAGS = new Set(['div', 'span']);

export type SummaryNode = {
  /** Selector-like descriptor, e.g. `nav#top.menu[role=navigation]`. */
  label: string;
  /** Tag, id, classes and role: what a selector would match on. */
  signature: string;
  /** Signature plus the children's signatures, for sibling collapsing. */
  shape: string;
  text: string;
  /** How many identical consecutive siblings this node stands for. */
  count: number;
  children: SummaryNode[];
  /** Children dropped by the per-parent cap. */
  more: number;
};

export type SummaryOptions = {
  maxChars?: number;
  /** Injected so the walker can be tested without layout. */
  isHidden?: (el: Element) => boolean;
};

export type PageSummary = {
  text: string;
  /** Rough token estimate (chars / 4). */
  tokens: number;
  /** Depth the outline had to be cut to so it fits the budget. */
  depth: number;
  /** True if lines had to be dropped even at the minimum depth. */
  truncated: boolean;
};

/** Hashed or generated class names change between builds; selectors on them break. */
export function isStableClass(name: string): boolean {
  if (name.length < 2 || name.length > 40) return false;
  // CSS-in-JS and framework scoping prefixes.
  if (/^(css|sc|jsx|emotion|svelte|styled|chakra|mui|tw)-/i.test(name)) return false;
  // Polymer marks every element in a component's template with this.
  if (name === 'style-scope') return false;
  // CSS modules: `_3xYzA`, `Button_root__a1b2c`, `title__-TRbTf`, `list__ir_4b_`.
  // Plain BEM (`card__title`) is all lowercase letters and is kept.
  if (/^_/.test(name)) return false;
  // CSS modules prefix the hash with the component name (`DataMarquee__dogvyq`),
  // and BEM blocks are lowercase, so a capitalised head means a hash.
  const hashed = /^(.+?)_{2,}([A-Za-z0-9_-]{4,})$/.exec(name);
  if (hashed && (/[A-Z]/.test(hashed[1] ?? '') || /[A-Z0-9_]|^-|-$/.test(hashed[2] ?? ''))) return false;
  // Utility classes with arbitrary values or variants: `w-[12px]`, `md:flex`.
  if (/[[\]:/]/.test(name)) return false;
  const digits = name.replace(/\D/g, '').length;
  if (digits >= 3) return false;
  // Random-looking: digits mixed into a camel-case blob, e.g. `aB3dE`.
  if (digits > 0 && /[a-z][A-Z]|[A-Z][a-z][A-Z]/.test(name)) return false;
  return true;
}

/** Collapse whitespace, drop control characters and cap length. */
export function cleanText(raw: string, max: number): string {
  const flat = raw.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function quote(value: string): string {
  return JSON.stringify(value);
}

/** Identifiers can contain anything; keep them on one line and short. */
function ident(raw: string, max: number): string {
  return cleanText(raw, max).replace(/\s/g, '');
}

function ownText(el: Element): string {
  let text = '';
  for (const child of el.childNodes) {
    if (child.nodeType === 3) text += child.textContent ?? '';
    if (text.length > TEXT_CHARS * 4) break;
  }
  return cleanText(text, TEXT_CHARS);
}

/**
 * `scope` holds the tag names of custom-element ancestors: Polymer also adds
 * the owning component's tag as a class (`style-scope ytd-app`), which is noise.
 */
function stableClasses(el: Element, scope: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const name of el.classList) {
    if (isStableClass(name) && !scope.has(name)) out.push(ident(name, 40));
    if (out.length === MAX_CLASSES) break;
  }
  return out;
}

function describe(el: Element, scope: ReadonlySet<string>): { label: string; signature: string; plain: boolean } {
  const tag = el.localName;
  const classes = stableClasses(el, scope);
  const role = el.getAttribute('role');
  const aria = el.getAttribute('aria-label');
  const testId = el.getAttribute('data-testid');
  const id = el.id ? ident(el.id, 40) : '';

  const classPart = classes.map((c) => `.${c}`).join('');
  const rolePart = role ? `[role=${quote(ident(role, 20))}]` : '';
  // The id is part of the signature: siblings with different ids are different
  // things (`div#header`, `div#contents`) even when their classes match.
  const signature = `${tag}${id ? `#${id}` : ''}${classPart}${rolePart}`;
  let label = signature;
  if (aria) label += `[aria-label=${quote(cleanText(aria, LABEL_CHARS))}]`;
  if (testId) label += `[data-testid=${quote(ident(testId, 40))}]`;

  const plain = WRAPPER_TAGS.has(tag) && !id && classes.length === 0 && !role && !aria && !testId;
  return { label, signature, plain };
}

/** Selector-like name of one element, e.g. `nav#top.menu[role="navigation"]`. */
export function describeElement(el: Element): string {
  return describe(el, new Set()).label;
}

/** Computed-style check, for the real page. */
export function isHiddenByStyle(el: Element): boolean {
  if (el.hasAttribute('hidden')) return true;
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  const style = view.getComputedStyle(el);
  return style.display === 'none' || style.visibility === 'hidden';
}

/** Walk the page into a tree. Pure apart from reading the DOM. */
export function buildSummaryTree(root: Element, isHidden: (el: Element) => boolean = isHiddenByStyle): SummaryNode {
  let budget = MAX_NODES;

  const walk = (el: Element, depth: number, parentScope: ReadonlySet<string>): SummaryNode => {
    budget -= 1;
    const { label, signature } = describe(el, parentScope);
    const node: SummaryNode = { label, signature, shape: signature, text: ownText(el), count: 1, children: [], more: 0 };
    if (depth >= MAX_DEPTH || LEAF_TAGS.has(el.localName)) return node;
    const scope = el.localName.includes('-') ? new Set([...parentScope, el.localName]) : parentScope;

    for (const child of el.children) {
      if (budget <= 0) break;
      if (SKIP_TAGS.has(child.localName) || child.id.startsWith('drip-')) continue;
      if (isHidden(child)) continue;

      // Fold anonymous single-child wrappers (`div > div > div`) into their
      // child: they add depth without giving the model anything to select.
      let target = child;
      while (describe(target, scope).plain && target.children.length === 1 && ownText(target) === '') {
        const next = target.children[0];
        if (!next || SKIP_TAGS.has(next.localName) || isHidden(next)) break;
        target = next;
      }

      if (node.children.length >= MAX_CHILDREN) {
        node.more += 1;
        continue;
      }
      const childNode = walk(target, depth + 1, scope);
      const prev = node.children[node.children.length - 1];
      // Repeated siblings (list items, cards) are shown once with a count.
      // Matching shape, not just tag, so that different sections that happen
      // to be bare <div>s are not merged into one.
      if (prev && prev.shape === childNode.shape) {
        prev.count += 1;
        if (!prev.text && childNode.text) prev.text = childNode.text;
        continue;
      }
      node.children.push(childNode);
    }
    node.shape = `${signature}{${[...new Set(node.children.map((c) => c.signature))].join(',')}}`;
    return node;
  };

  return walk(root, 0, new Set());
}

function render(node: SummaryNode, maxDepth: number): string[] {
  const lines: string[] = [];
  const visit = (n: SummaryNode, depth: number) => {
    let line = INDENT.repeat(depth) + n.label;
    if (n.count > 1) line += ` ×${n.count}`;
    if (n.text) line += ` ${quote(n.text)}`;
    if (depth >= maxDepth && n.children.length > 0) line += ' …';
    lines.push(line);
    if (depth >= maxDepth) return;
    for (const c of n.children) visit(c, depth + 1);
    if (n.more > 0) lines.push(`${INDENT.repeat(depth + 1)}… ${n.more} more`);
  };
  visit(node, 0);
  return lines;
}

function maxTreeDepth(node: SummaryNode): number {
  let deepest = 0;
  for (const c of node.children) deepest = Math.max(deepest, maxTreeDepth(c) + 1);
  return deepest;
}

/** Render the tree, cutting the deepest levels first until it fits. */
export function renderSummary(tree: SummaryNode, header: string, maxChars = SUMMARY_MAX_CHARS): PageSummary {
  const budget = maxChars - header.length - 1;
  let depth = maxTreeDepth(tree);
  let lines = render(tree, depth);
  let size = lines.join('\n').length;
  while (size > budget && depth > MIN_DEPTH) {
    depth -= 1;
    lines = render(tree, depth);
    size = lines.join('\n').length;
  }

  let truncated = false;
  if (size > budget) {
    // Still too big at the minimum depth: keep lines from the top.
    truncated = true;
    const kept: string[] = [];
    let used = 0;
    const marker = '… (outline truncated)';
    for (const line of lines) {
      if (used + line.length + 1 + marker.length > budget) break;
      kept.push(line);
      used += line.length + 1;
    }
    kept.push(marker);
    lines = kept;
  }

  const text = `${header}\n${lines.join('\n')}`;
  return { text, tokens: Math.ceil(text.length / 4), depth, truncated };
}

/** Outline of one element's subtree, for a picked target. */
export function summarizeElement(el: Element, maxChars = 6_000, options: SummaryOptions = {}): string {
  const tree = buildSummaryTree(el, options.isHidden);
  return renderSummary(tree, '', maxChars).text.replace(/^\n/, '');
}

/** Summarise a document. Only origin and path go in the header: queries can hold tokens. */
export function summarizePage(doc: Document, options: SummaryOptions = {}): PageSummary {
  const url = doc.defaultView?.location;
  const where = url ? `${url.origin}${url.pathname}` : '';
  const header = `Page ${quote(cleanText(doc.title, 80))} at ${quote(cleanText(where, 200))}`;
  const root = doc.body ?? doc.documentElement;
  const tree = buildSummaryTree(root, options.isHidden);
  return renderSummary(tree, header, options.maxChars);
}
