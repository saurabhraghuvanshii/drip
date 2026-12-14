import { isSafeDataUrl } from '@/lib/css-escape';

// Per file. Each one is also inlined into the page's CSS on every visit,
// so very large files slow page loads even within the 100 MB total.
export const MAX_ASSET_BYTES = 10 * 1024 * 1024;

const FONT_TYPES: Record<string, string> = {
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the file.'));
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(blob);
  });
}

function checkSize(blob: Blob): void {
  if (blob.size > MAX_ASSET_BYTES) {
    const mb = (blob.size / 1024 / 1024).toFixed(1);
    throw new Error(`That file is ${mb} MB; the limit is ${MAX_ASSET_BYTES / 1024 / 1024} MB.`);
  }
}

export async function imageToDataUrl(blob: Blob): Promise<string> {
  checkSize(blob);
  const dataUrl = await readAsDataUrl(blob);
  if (!isSafeDataUrl(dataUrl)) throw new Error('Use a PNG, JPEG, GIF, WebP, AVIF, BMP or SVG image.');
  return dataUrl;
}

/**
 * Download an image in the panel and inline it, so the page itself never
 * requests a remote URL.
 */
export async function fetchImageAsDataUrl(url: string): Promise<{ name: string; dataUrl: string }> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('That is not a valid URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Use an http(s) URL.');
  const response = await fetch(parsed);
  if (!response.ok) throw new Error(`Download failed (HTTP ${response.status}).`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('That URL is not an image.');
  const name = parsed.pathname.split('/').pop() || parsed.hostname;
  return { name, dataUrl: await imageToDataUrl(blob) };
}

/** Browsers report font files inconsistently, so trust the extension instead. */
export async function fontToDataUrl(file: File): Promise<string> {
  checkSize(file);
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const type = FONT_TYPES[ext];
  if (!type) throw new Error('Use a .ttf, .otf, .woff or .woff2 font file.');
  const raw = await readAsDataUrl(file);
  const base64 = raw.slice(raw.indexOf(',') + 1);
  return `data:${type};base64,${base64}`;
}
