// "Pick an element" mode in the page. Hovering highlights the element under
// the pointer; ArrowUp / ArrowDown move the highlight to the parent / back
// down (big containers are often fully covered by their children); clicking
// chooses the highlighted element; Escape cancels. While picking, clicks and
// presses are swallowed so the page does not follow links or open menus.
//
// Only DOM: a highlight box and a cursor style, both ignored by the page
// outline (ids start with "drip-") and removed when picking ends.

const BOX_ID = 'drip-picker-box';
const LABEL_ID = 'drip-picker-label';

/** Events the page must not see while the user is choosing. */
const SWALLOW = ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'auxclick'] as const;

function styleBox(box: HTMLElement): void {
  Object.assign(box.style, {
    position: 'fixed',
    zIndex: '2147483647',
    pointerEvents: 'none',
    border: '2px solid #a855f7',
    background: 'rgba(168, 85, 247, 0.15)',
    borderRadius: '3px',
    boxSizing: 'border-box',
    display: 'none',
  });
}

function styleLabel(label: HTMLElement): void {
  Object.assign(label.style, {
    position: 'fixed',
    zIndex: '2147483647',
    pointerEvents: 'none',
    background: '#6d28d9',
    color: '#fff',
    font: '12px/1.4 system-ui, sans-serif',
    padding: '2px 6px',
    borderRadius: '4px',
    maxWidth: '60vw',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    display: 'none',
  });
}

export type PickerHandlers = {
  onPick: (el: Element) => void;
  onCancel: () => void;
  /** Short name shown next to the highlight, e.g. `nav.menu`. */
  describe: (el: Element) => string;
};

/** Start picking. Returns a function that stops without picking. */
export function startPicker(doc: Document, handlers: PickerHandlers): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  const box = doc.createElement('div');
  box.id = BOX_ID;
  styleBox(box);
  const label = doc.createElement('div');
  label.id = LABEL_ID;
  styleLabel(label);
  const cursor = doc.createElement('style');
  // Not "drip-…": syncStyleTags owns those ids and would remove this.
  cursor.dataset.dripPicker = '';
  cursor.textContent = '* { cursor: crosshair !important; }';
  doc.documentElement.append(box, label, cursor);

  let current: Element | null = null;
  // Elements walked through with ArrowUp, to come back down with ArrowDown.
  let trail: Element[] = [];
  // The element actually under the pointer, to tell a real move from a jiggle.
  let hovered: Element | null = null;

  const elementAt = (x: number, y: number): Element | null => {
    const el = doc.elementFromPoint(x, y);
    if (!el || el === box || el === label || el === doc.documentElement) return null;
    return el;
  };

  const show = (el: Element | null) => {
    current = el;
    if (!el) {
      box.style.display = 'none';
      label.style.display = 'none';
      return;
    }
    const r = el.getBoundingClientRect();
    Object.assign(box.style, {
      display: 'block',
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
    label.textContent = handlers.describe(el);
    Object.assign(label.style, {
      display: 'block',
      left: `${Math.max(0, r.left)}px`,
      top: `${r.top > 24 ? r.top - 22 : r.bottom + 4}px`,
    });
  };

  const onMove = (e: MouseEvent) => {
    const el = elementAt(e.clientX, e.clientY);
    if (el === hovered) return;
    hovered = el;
    trail = [];
    show(el);
  };
  const onScroll = () => show(current);
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const onClick = (e: MouseEvent) => {
    swallow(e);
    // The highlight may have been moved up with the arrow keys; pick what is shown.
    const el = current ?? elementAt(e.clientX, e.clientY);
    stop();
    if (el) handlers.onPick(el);
    else handlers.onCancel();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp' && current) {
      swallow(e);
      const parent = current.parentElement;
      if (parent && parent !== doc.documentElement) {
        trail.push(current);
        show(parent);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      swallow(e);
      const child = trail.pop();
      if (child) show(child);
      return;
    }
    if (e.key !== 'Escape') return;
    swallow(e);
    stop();
    handlers.onCancel();
  };

  // Capture phase on window: we see events before any page handler.
  const opts = { capture: true } as const;
  win.addEventListener('mousemove', onMove, opts);
  win.addEventListener('scroll', onScroll, opts);
  win.addEventListener('click', onClick, opts);
  win.addEventListener('keydown', onKey, opts);
  for (const type of SWALLOW) win.addEventListener(type, swallow, opts);

  let stopped = false;
  function stop(): void {
    if (stopped) return;
    stopped = true;
    win?.removeEventListener('mousemove', onMove, opts);
    win?.removeEventListener('scroll', onScroll, opts);
    win?.removeEventListener('click', onClick, opts);
    win?.removeEventListener('keydown', onKey, opts);
    for (const type of SWALLOW) win?.removeEventListener(type, swallow, opts);
    box.remove();
    label.remove();
    cursor.remove();
  }
  return stop;
}
