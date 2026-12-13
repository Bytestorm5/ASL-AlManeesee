/* Upload the Qurʾān recitation's files to the site, sūrah by sūrah.

     QURAN_UPLOAD_TOKEN=… node scripts/quran-upload.ts --audio <encoded folder>
                                                     [--origin https://almenesi.al-asl.com] [--only 1,2,3]

   Sends every sūrah that content/quran/recitation.json has timings for and
   the site does not serve yet, to the folder that file names (`audio`). Each
   local file must be the very one that was timed: its size is checked
   against the recitation's record first. Files already on the site are
   skipped, so the script can be run again after a failure. The token is the
   worker's QURAN_UPLOAD_TOKEN secret (or the admin password). */
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { SITE } from '../src/config/site.ts';
import type { Recitation } from '../src/quran/types.ts';

const { values } = parseArgs({
  options: {
    audio: { type: 'string' },
    origin: { type: 'string', default: SITE.url },
    only: { type: 'string' },
    recitation: { type: 'string', default: path.join(import.meta.dirname, '../content/quran/recitation.json') },
  },
});
const token = process.env.QURAN_UPLOAD_TOKEN || process.env.ASL_PASSWORD;
if (!values.audio || !token) {
  console.error('usage: QURAN_UPLOAD_TOKEN=… node scripts/quran-upload.ts --audio <folder> [--origin URL] [--only 1,2]');
  process.exit(2);
}
const origin = values.origin!.replace(/\/$/, '');
const rec = JSON.parse(await readFile(values.recitation!, 'utf8')) as Recitation;
const only = values.only ? new Set(values.only.split(',').map((x) => +x.trim())) : null;
const folder = rec.audio.replace(/^\/media\//, '');

let sent = 0, skipped = 0;
const problems: string[] = [];
for (const [n, a] of Object.entries(rec.surahs)) {
  if (only && !only.has(+n)) continue;
  const file = path.join(values.audio!, a.file);
  const size = await stat(file).then((s) => s.size).catch(() => -1);
  if (size < 0) { problems.push(`sūrah ${n}: no ${a.file} in ${values.audio}`); continue; }
  if (size !== a.bytes) { problems.push(`sūrah ${n}: ${a.file} is ${size} bytes, but the timed file was ${a.bytes}`); continue; }
  const head = await fetch(`${origin}${rec.audio}${a.file}`, { method: 'HEAD' });
  if (head.ok && Number(head.headers.get('content-length')) === size) { skipped++; continue; }
  let done = false;
  for (let attempt = 1; attempt <= 3 && !done; attempt++) {
    const body = await readFile(file);
    const res = await fetch(`${origin}/api/quran-audio/${folder}${a.file}`, {
      method: 'PUT', body,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'audio/mp4', 'content-length': String(body.byteLength) },
    });
    const out = await res.json().catch(() => ({})) as { error?: string };
    if (res.ok) { done = true; sent++; console.log(`sent    ${a.file} (${(size / 1048576).toFixed(1)} MB)`); }
    else if (res.status === 409) { done = true; problems.push(`sūrah ${n}: a different ${a.file} is already stored; a new encoding needs a new folder`); }
    else if (res.status < 500 && res.status !== 400) { done = true; problems.push(`sūrah ${n}: ${res.status} ${out.error ?? ''}`); }
    else if (attempt === 3) problems.push(`sūrah ${n}: ${res.status} ${out.error ?? ''}`);
  }
}
for (const p of problems) console.error('✗ ' + p);
console.log(`${sent} sent, ${skipped} already on the site, ${problems.length} problem(s)`);
if (problems.length) process.exit(1);
