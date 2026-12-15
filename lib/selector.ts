// Builds a CSS selector for an element the user picked, for the model to
// scope its CSS to and for Drip to find the element again on a later visit.
// Prefers hooks that survive redeploys (stable ids, data-testid, aria-label,
// stable classes) over position, and always checks the result is unique.

import { isStableClass } from './dom-summary';

// Climb far enough to reach an anchor or <body>; long paths are rare and still exact.
const MAX_DEPTH = 30;

function esc(value: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replace(/[^\w-]/g, (c) => `\\${c}`);
}

function attr(name: string, value: string): string {
  return `[${name}="${value.replace(/["\\]/g, '\\$&').replace(/[\n\r\f]/g, ' ')}"]`;
}

/** Ids like `ember123` or `radix-:r2:` are generated per page load. */
export function isStableId(id: string): boolean {
  return id.length > 0 && id.length <= 60 && isStableClass(id) && !/^(ember|react|radix|headlessui|mui)/i.test(id);
}

function isUnique(doc: Document, selector: string, el: Element): boolean {
  try {
    const found = doc.querySelectorAll(selector);
    return found.length === 1 && found[0] === el;
  } catch {
    return false;
  }
}

/** One step of a path: tag plus stable classes, with :nth-of-type only when siblings share it. */
function step(el: Element): string {
  const classes = [...el.classList].filter(isStableClass).slice(0, 2);
  let part = el.localName + classes.map((c) => `.${esc(c)}`).join('');
  const parent = el.parentElement;
  if (parent) {
    const same = [...parent.children].filter((c) => c.localName === el.localName);
    if (same.length > 1 && same.filter((c) => c.matches(part)).length > 1) {
      part += `:nth-of-type(${same.indexOf(el) + 1})`;
    }
  }
  return part;
}

/** An anchor that identifies an element on its own, if it has one. */
function anchor(doc: Document, el: Element): string | null {
  if (el.id && isStableId(el.id)) {
    const s = `#${esc(el.id)}`;
    if (isUnique(doc, s, el)) return s;
  }
  const testId = el.getAttribute('data-testid');
  if (testId && testId.length <= 80) {
    const s = `${el.localName}${attr('data-testid', testId)}`;
    if (isUnique(doc, s, el)) return s;
  }
  const aria = el.getAttribute('aria-label');
  if (aria && aria.length <= 60) {
    const s = `${el.localName}${attr('aria-label', aria)}`;
    if (isUnique(doc, s, el)) return s;
  }
  return null;
}

export function selectorFor(el: Element): string {
  const doc = el.ownerDocument;
  if (el === doc.body || el === doc.documentElement) return el.localName;
  const own = anchor(doc, el);
  if (own) return own;

  // Walk up until the path is unique or an ancestor anchors it.
  const parts: string[] = [];
  let node: Element | null = el;
  for (let depth = 0; node && depth < MAX_DEPTH; depth += 1) {
    if (node === doc.body) {
      parts.unshift('body');
      break;
    }
    const fixed = depth > 0 ? anchor(doc, node) : null;
    if (fixed) {
      parts.unshift(fixed);
      break;
    }
    parts.unshift(step(node));
    const candidate = parts.join(' > ');
    if (isUnique(doc, candidate, el)) return candidate;
    node = node.parentElement;
  }
  // Not provably unique (e.g. identical siblings deeper than MAX_DEPTH); still the best match.
  return parts.join(' > ');
}
