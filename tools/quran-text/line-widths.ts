/* How long each of the muṣḥaf's lines is in the Complex's typeface →
   content/quran/line-widths.json, so a sūrah's page can set every line to the
   same length (src/quran/fit.ts) with nothing measured in the reader's browser.

     node tools/quran-text/line-widths.ts

   Each line (src/quran/lines.ts) is set in public/fonts/quran/KFGQPC-Hafs-V30.ttf
   on one line in Chromium, as the page sets it, and its natural width is kept
   in em. Run it again whenever the text, its lines or the typeface change:
   tests/quran.test.ts checks the file still matches all three. */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = path.join(import.meta.dirname, '../..');
const fontPath = path.join(root, 'public/fonts/quran/KFGQPC-Hafs-V30.ttf');
const outPath = path.join(root, 'content/quran/line-widths.json');

// the lines, through Vite so the JSON the modules import loads as the site's build loads it
const vite = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
const { surahLines, lineText } = await vite.ssrLoadModule('/src/quran/lines.ts') as typeof import('../../src/quran/lines.ts');
const texts: string[][] = [];
for (let n = 1; n <= 114; n++) texts.push(surahLines(n).map(lineText));
await vite.close();

const font = await readFile(fontPath);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Q;src:url(data:font/ttf;base64,${font.toString('base64')}) format("truetype")}
body{font-family:Q;font-size:100px;font-feature-settings:normal} span{white-space:pre}
</style><body dir="rtl" lang="ar"></body>`);
const widths = await page.evaluate(async (texts) => {
  await document.fonts.load('100px Q');
  const span = document.body.appendChild(document.createElement('span'));
  return texts.map((lines) => lines.map((t) => { span.textContent = t; return Math.round(span.getBoundingClientRect().width * 10) / 1000; }));
}, texts);
const engine = `Chromium ${browser.version()}`;
await browser.close();

const data = {
  about: 'The natural width, in em, of each line of each sūrah in the Complex’s typeface (tools/quran-text/line-widths.ts).',
  font: { file: path.relative(root, fontPath), sha256: createHash('sha256').update(font).digest('hex') },
  engine,
  surahs: widths,
};
await writeFile(outPath, JSON.stringify(data).replace('"surahs":[', '"surahs":[\n').replace(/\],\[/g, '],\n[') + '\n');
console.log(`${widths.flat().length} lines measured in ${engine} → ${path.relative(root, outPath)}`);
