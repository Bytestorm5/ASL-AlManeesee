/* The Qurʾān recitation's files.

   PUT /api/quran-audio/<key>   raw audio body → {ok, key, url, size}

   Adds one sūrah's file under quran/<recitation>/v<k>/NNN.m4a (src/shared/
   media.ts). Create-only: a served file is cached as immutable, so a file is
   never replaced in place; a new encoding goes to a new v<k> folder. Its
   length must be declared, and is checked once stored.

   Its client is scripts/quran-upload.ts, not a page. It takes the
   QURAN_UPLOAD_TOKEN secret (or the admin password) as a bearer token; with
   neither set, it refuses everything. */
import { Hono } from 'hono';
import type { AppEnv } from '../env.ts';
import { isAuthed, passwordOk } from '../auth.ts';
import { QURAN_PREFIX, mediaUrl, parseQuranKey } from '../../shared/media.ts';

export const quran = new Hono<AppEnv>();

/** Al-Baqarah, the longest sūrah, is about 60 MB at 64 kb/s; a Worker takes a body up to 100 MB. */
export const MAX_QURAN_BYTES = 95 * 1024 * 1024;
const TYPES: Record<string, string> = { m4a: 'audio/mp4', mp3: 'audio/mpeg' };

quran.put('/quran-audio/*', async (c) => {
  const bearer = /^Bearer\s+(.+)$/i.exec(c.req.header('authorization') ?? '')?.[1]?.trim();
  if (!(await passwordOk(bearer, c.env.QURAN_UPLOAD_TOKEN)) && !(await isAuthed(c))) return c.json({ error: 'Not allowed' }, 401);

  const key = new URL(c.req.url).pathname.replace(/^\/api\/quran-audio\//, '');
  const parsed = key.startsWith(QURAN_PREFIX) ? parseQuranKey(key) : null;
  if (!parsed) return c.json({ error: 'Not a recitation file: quran/<recitation>/v<k>/NNN.m4a' }, 400);

  const declared = parseInt(c.req.header('content-length') || '', 10);
  if (!declared) return c.json({ error: 'Declare the length (Content-Length)' }, 411);
  if (declared > MAX_QURAN_BYTES) return c.json({ error: 'File too large' }, 413);
  if (!c.req.raw.body) return c.json({ error: 'Empty upload' }, 400);

  const have = await c.env.STORE.head(key);
  if (have) return c.json({ error: 'Already stored', key, size: have.size }, 409);

  try {
    const obj = await c.env.STORE.put(key, c.req.raw.body, { httpMetadata: { contentType: TYPES[parsed.ext] } });
    // a dropped connection can end the stream "normally": never keep half a file
    if (!obj || obj.size !== declared) {
      await c.env.STORE.delete(key);
      return c.json({ error: `Upload incomplete (${obj?.size ?? 0} of ${declared} bytes arrived); try again` }, 400);
    }
    return c.json({ ok: true, key, url: mediaUrl(key), size: obj.size });
  } catch (e) {
    return c.json({ error: 'Storage error: ' + ((e as Error)?.message || 'unknown') }, 500);
  }
});
