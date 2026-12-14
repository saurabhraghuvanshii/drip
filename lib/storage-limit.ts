// unlimitedStorage lifts Chrome's 10 MB cap entirely; this is our own ceiling
// so a pile of GIFs cannot grow without bound.
export const STORAGE_LIMIT_BYTES = 100 * 1024 * 1024;

export class StorageLimitError extends Error {
  constructor(needed: number, limit: number) {
    const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);
    super(
      `Saving would use ${mb(needed)} MB, over Drip's ${mb(limit)} MB limit. ` +
        'Remove some images or rules (Rules tab) and try again.',
    );
    this.name = 'StorageLimitError';
  }
}

/** Chrome counts an entry as its key plus its JSON-serialised value. */
export function entryBytes(key: string, value: unknown): number {
  return new TextEncoder().encode(key + JSON.stringify(value)).length;
}

/**
 * Usage after replacing some entries. `current` is total usage now,
 * `replaced` is what the entries being overwritten or removed use now.
 */
export function projectedBytes(current: number, replaced: number, written: number): number {
  return Math.max(0, current - replaced) + written;
}

/** Writes that only shrink usage are always allowed, even when already over. */
export function exceedsLimit(current: number, projected: number, limit = STORAGE_LIMIT_BYTES): boolean {
  return projected > limit && projected > current;
}
