// Helpers that turn user-chosen values into CSS that cannot break out of the
// declaration it is placed in.

const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function isHexColor(value: string | null): value is string {
  return value !== null && HEX_COLOR.test(value);
}

export function cssString(value: string): string {
  return `"${value.replace(/[\\"]/g, '\\$&').replace(/[\n\r\f]/g, ' ')}"`;
}

const DATA_URL =
  /^data:(?:image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml)|font\/(?:ttf|otf|woff2?));base64,[A-Za-z0-9+/]+=*$/;

export function isSafeDataUrl(value: string): boolean {
  return DATA_URL.test(value);
}

/** `url("data:…")`, or null when the value is not an allowed inline asset. */
export function cssDataUrl(value: string): string | null {
  return isSafeDataUrl(value) ? `url("${value}")` : null;
}

/** Selectors come from the user; braces would let them end the rule early. */
export function stripBraces(value: string): string {
  return value.replace(/[{};]/g, '');
}
