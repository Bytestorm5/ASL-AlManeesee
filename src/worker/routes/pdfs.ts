/* PDFs to download, such as a book's printed edition: kept in R2 under
   pdf/lectures/<lecture id>/v<k>/<Name>.pdf and served from /media/
   (src/worker/media.ts). The editing tools' PDFs page uploads them.

   GET /api/pdfs                           every stored PDF → {ok, files}
   PUT /api/pdfs/<lecture id>/<Name>.pdf   raw PDF body → {ok, key, url, bytes, version}

   A PDF belongs to an entry of src/lectures/registry.ts. Each upload goes to
   that entry's next v<k> folder, so a stored PDF is never replaced and its
   URL can be cached for good; the entry's `pdf` names the one its page
   offers. The length must be declared, and the file must begin as a PDF
   does. Admin password (header, or as a bearer token for a script). */
import { Hono } from 'hono';
import type { AppEnv } from '../env.ts';
import { requireAdmin } from '../auth.ts';
import { listAll } from '../store.ts';
import { LECTURES } from '../../lectures/index.ts';
import { MAX_PDF_BYTES, PDF_PREFIX, mediaUrl, parsePdfKey, pdfFileName, pdfKey } from '../../shared/media.ts';

export const pdfs = new Hono<AppEnv>();

pdfs.get('/pdfs', requireAdmin, async (c) => {
  try {
    const files = (await listAll(c.env.STORE, PDF_PREFIX, { max: 5000 }))
      .flatMap((o) => {
        const k = parsePdfKey(o.key);
        return k ? [{ key: o.key, url: mediaUrl(o.key), bytes: o.size, uploadedAt: o.uploaded.toISOString(), ...k }] : [];
      })
      .sort((a, b) => (a.lecture === b.lecture ? b.version - a.version : a.lecture < b.lecture ? -1 : 1));
    return c.json({ ok: true, files });
  } catch (e) {
    return c.json({ error: 'Storage error: ' + ((e as Error)?.message || 'unknown') }, 500);
  }
});

pdfs.put('/pdfs/:lecture/:file', requireAdmin, async (c) => {
  const lecture = c.req.param('lecture'), file = c.req.param('file');
  if (!LECTURES.some((l) => l.id === lecture)) return c.json({ error: `There is no ${lecture} in the registry (src/lectures/registry.ts)` }, 404);
  if (pdfFileName(file) !== file) return c.json({ error: 'Name it like The-Book-Title.pdf: latin letters, digits, dashes' }, 400);

  const declared = parseInt(c.req.header('content-length') || '', 10);
  if (!declared) return c.json({ error: 'Declare the length (Content-Length)' }, 411);
  if (declared > MAX_PDF_BYTES) return c.json({ error: `A PDF can be up to ${MAX_PDF_BYTES / 1048576} MB` }, 413);
  if (!c.req.raw.body) return c.json({ error: 'Empty upload' }, 400);

  try {
    const stored = await listAll(c.env.STORE, `${PDF_PREFIX}${lecture}/`);
    const version = Math.max(0, ...stored.map((o) => parsePdfKey(o.key)?.version ?? 0)) + 1;
    const key = pdfKey(lecture, version, file);
    const obj = await c.env.STORE.put(key, c.req.raw.body, { httpMetadata: { contentType: 'application/pdf' } });
    // a dropped connection can end the stream "normally": never keep half a file
    if (!obj || obj.size !== declared) {
      await c.env.STORE.delete(key);
      return c.json({ error: `Upload incomplete (${obj?.size ?? 0} of ${declared} bytes arrived); try again` }, 400);
    }
    const start = await c.env.STORE.get(key, { range: { offset: 0, length: 5 } });
    if (!start || new TextDecoder().decode(await start.arrayBuffer()) !== '%PDF-') {
      await c.env.STORE.delete(key);
      return c.json({ error: 'That file is not a PDF' }, 400);
    }
    return c.json({ ok: true, key, url: mediaUrl(key), bytes: obj.size, version });
  } catch (e) {
    return c.json({ error: 'Storage error: ' + ((e as Error)?.message || 'unknown') }, 500);
  }
});
