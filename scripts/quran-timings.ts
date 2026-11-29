/* Write the recitation's timings into content/quran/recitation.json from the
   aligner's output (tools/quran-align), sūrah by sūrah.

     node scripts/quran-timings.ts --timings <aligner output folder> --audio <encoded folder>
                                   [--out content/quran/recitation.json] [--check]

   <aligner output folder> holds NNN.json as batch_align.py writes them;
   <encoded folder> holds the files the app plays (001.m4a …, as
   tools/quran-align/encode.sh writes them), which must be the very files
   that were aligned and that are uploaded. Every sūrah found in both is
   written (replacing its old entry); the rest of the file is kept as it is.
   --check validates and reports without writing. */
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { SURAHS } from '../src/quran/surahs.ts';
import type { Recitation, SurahAudio } from '../src/quran/types.ts';

interface Aligned {
  surah: number;
  duration: number;
  intro?: { start: number; end: number } | null;
  ayahs: { ayah: number; start: number; end: number }[];
}

const { values } = parseArgs({
  options: {
    timings: { type: 'string' },
    audio: { type: 'string' },
    out: { type: 'string', default: path.join(import.meta.dirname, '../content/quran/recitation.json') },
    check: { type: 'boolean', default: false },
  },
});
if (!values.timings || !values.audio) {
  console.error('usage: node scripts/quran-timings.ts --timings <folder> --audio <folder> [--out file] [--check]');
  process.exit(2);
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const rec = JSON.parse(await readFile(values.out, 'utf8')) as Recitation;
const audioFiles = new Map<number, string>();
for (const f of await readdir(values.audio)) {
  const m = /^(\d{3})\.(m4a|mp3)$/.exec(f);
  if (m) audioFiles.set(+m[1]!, f);
}

const problems: string[] = [];
let written = 0;
for (const f of (await readdir(values.timings)).sort()) {
  const m = /^(\d{3})\.json$/.exec(f);
  if (!m) continue;
  const n = +m[1]!;
  const s = SURAHS[n - 1];
  const file = audioFiles.get(n);
  if (!s) { problems.push(`${f}: no sūrah ${n}`); continue; }
  if (!file) { problems.push(`${f}: no ${String(n).padStart(3, '0')}.m4a in ${values.audio}`); continue; }
  const a = JSON.parse(await readFile(path.join(values.timings, f), 'utf8')) as Aligned;
  if (a.surah !== n) { problems.push(`${f}: says sūrah ${a.surah}`); continue; }
  if (a.ayahs.length !== s.ayat) { problems.push(`${f}: ${a.ayahs.length} āyāt, sūrah ${n} has ${s.ayat}`); continue; }
  const ayat: [number, number][] = a.ayahs.map((x) => [r2(x.start), r2(x.end)]);
  // starts must rise, and each āyah must end after it starts
  const bad = ayat.findIndex(([st, en], i) => !(en > st) || (i > 0 && !(st >= ayat[i - 1]![0])));
  if (bad >= 0) { problems.push(`${f}: āyah ${bad + 1} is out of order (${ayat[bad]})`); continue; }
  const entry: SurahAudio = {
    file,
    bytes: (await stat(path.join(values.audio, file))).size,
    dur: r2(a.duration),
    intro: a.intro ? [r2(a.intro.start), r2(a.intro.end)] : null,
    ayat,
  };
  rec.surahs[String(n)] = entry;
  written++;
}

// keep the sūrahs in order, so the file diffs cleanly
rec.surahs = Object.fromEntries(Object.entries(rec.surahs).sort((x, y) => +x[0] - +y[0]));
for (const p of problems) console.error('✗ ' + p);
const have = Object.keys(rec.surahs).length;
console.log(`${written} sūrah(s) read; the recitation now has ${have} of 114`);
if (!values.check && written) {
  /* one sūrah per line, its āyāt on the same line: about 100 KB for the khatmah */
  const lines = Object.entries(rec.surahs).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const head = { ...rec, surahs: undefined };
  const body = JSON.stringify(head, null, 2).replace(/\n}$/, '');
  await writeFile(values.out, `${body},\n  "surahs": {\n${lines.join(',\n')}\n  }\n}\n`);
  console.log(`wrote ${values.out}`);
}
if (problems.length) process.exit(1);
