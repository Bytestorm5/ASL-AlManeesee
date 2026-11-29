/* Saving a sūrah for offline listening: its audio and its page go into a
   cache of their own ('asl-quran'), which the service worker answers from
   (src/sw/sw.ts) and keeps across updates. A sūrah's audio URL never changes
   its bytes (a new encoding gets a new folder), so a saved copy is never
   stale. */
export const QURAN_CACHE = 'asl-quran';

export function canSave(): boolean {
  return 'caches' in window && 'serviceWorker' in navigator;
}

const abs = (u: string) => new URL(u, location.href).href;

/** The audio URLs saved on this device. */
export async function savedSet(): Promise<Set<string>> {
  try {
    const c = await caches.open(QURAN_CACHE);
    return new Set((await c.keys()).map((r) => abs(r.url)));
  } catch { return new Set(); }
}

export async function isSaved(src: string): Promise<boolean> {
  return (await savedSet()).has(abs(src));
}

/** Save a sūrah: its audio (reporting progress, 0–1) and then its page. */
export async function save(src: string, page: string, onProgress: (f: number) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(src, { cache: 'reload', signal });
  if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.byteLength;
    if (total) onProgress(Math.min(1, got / total));
  }
  if (total && got !== total) throw new Error('incomplete');
  const type = res.headers.get('content-type') || 'audio/mp4';
  const blob = new Blob(parts as BlobPart[], { type });
  const cache = await caches.open(QURAN_CACHE);
  await cache.put(src, new Response(blob, { headers: { 'Content-Type': type, 'Content-Length': String(blob.size) } }));
  // the page too, so the sūrah opens with no connection
  try {
    const p = await fetch(page, { cache: 'reload' });
    if (p.ok) await cache.put(page, p);
  } catch { /* the audio is what matters */ }
}

export async function remove(src: string, page: string): Promise<void> {
  const cache = await caches.open(QURAN_CACHE);
  await cache.delete(src);
  await cache.delete(page);
}
