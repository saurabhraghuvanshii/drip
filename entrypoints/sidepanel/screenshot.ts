/** Wide enough to read a layout, small enough to keep requests and cost down. */
const MAX_WIDTH = 1280;
const QUALITY = 0.7;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('read failed')));
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

/**
 * The visible part of the tab as a downscaled JPEG data URL. Uses the
 * existing <all_urls> host permission; no extra permission is needed.
 */
export async function captureScreenshot(tabId: number): Promise<string> {
  const tab = await browser.tabs.get(tabId);
  const raw = await browser.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 80 });
  const bitmap = await createImageBitmap(await (await fetch(raw)).blob());
  const scale = Math.min(1, MAX_WIDTH / bitmap.width);
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return blobToDataUrl(await canvas.convertToBlob({ type: 'image/jpeg', quality: QUALITY }));
}
