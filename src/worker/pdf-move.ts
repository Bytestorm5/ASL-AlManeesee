/* One time only: The Ramadan Gatherings' PDF was first shipped as a static
   file, before PDFs were kept in R2. The first request for its R2 key copies
   it there from the deployed assets; once it is in R2, the next deploy
   removes the static file and this module. */
import type { Bindings } from './env.ts';

const FROM_ASSETS: Record<string, string> = {
  'pdf/lectures/al-majalis-al-ramadaniyyah/v1/The-Ramadan-Gatherings.pdf': '/pdf/lectures/The-Ramadan-Gatherings.pdf',
};

export async function moveFromAssets(env: Bindings, key: string, origin: string): Promise<void> {
  const from = FROM_ASSETS[key];
  if (!from || (await env.STORE.head(key))) return;
  const res = await env.ASSETS.fetch(new Request(new URL(from, origin)));
  if (!res.ok) return;
  const bytes = await res.arrayBuffer();
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') return;
  await env.STORE.put(key, bytes, { httpMetadata: { contentType: 'application/pdf' } });
}
