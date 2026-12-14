import { describe, expect, it } from 'vitest';
import { AYAT_TOTAL, JUZ_STARTS, SURAHS, arabicDigits, surahHref } from '../src/quran/surahs.ts';
import { PAGE_STARTS, TEXT_SOURCE, surahText } from '../src/quran/text.ts';
import { lineText, surahLines } from '../src/quran/lines.ts';
import { MEASURE, setLines } from '../src/quran/fit.ts';
import { QUARTER_SURAHS, quarterAt, quarterName, quarterStarts } from '../src/quran/quarters.ts';
import { PAGES, mushafPage, stripPages, surahPages } from '../src/quran/pages.ts';
import lineWidths from '../content/quran/line-widths.json';
import fontUrl from '../public/fonts/quran/KFGQPC-Hafs-V30.ttf?inline';
import { parseQuranKey } from '../src/shared/media.ts';
import shaykh from '../content/quran/recitation.json';
import fixture from '../fixtures/quran-recitation.json';
import type { Recitation } from '../src/quran/types.ts';

describe('the Qurʾān text', () => {
  it('has the 114 sūrahs and their 6,236 āyāt', () => {
    expect(SURAHS.length).toBe(114);
    expect(AYAT_TOTAL).toBe(6236);
    for (const s of SURAHS) expect(surahText(s.n).ayat.length, `sūrah ${s.n}`).toBe(s.ayat);
  });
  it('is the King Fahd Complex’s text, as its document has it', () => {
    expect(TEXT_SOURCE.name).toBe('King Fahd Glorious Qurʾān Printing Complex');
    // al-Fātiḥah 1: bi-smi llāhi r-raḥmāni r-raḥīm, mark for mark (the Complex puts the shaddah before its vowel)
    expect(surahText(1).ayat[0]).toBe('\u0628\u0650\u0633\u06e1\u0645\u0650 \u0671\u0644\u0644\u0651\u064e\u0647\u0650 \u0671\u0644\u0631\u0651\u064e\u062d\u06e1\u0645\u064e\u0670\u0646\u0650 \u0671\u0644\u0631\u0651\u064e\u062d\u0650\u064a\u0645\u0650');
    // āyat al-Kursī opens Allāhu lā ilāha illā huwa l-ḥayy
    expect(surahText(2).ayat[254]!.startsWith('\u0671\u0644\u0644\u0651\u064e\u0647\u064f \u0644\u064e\u0627\u0653 \u0625\u0650\u0644\u064e\u0670\u0647\u064e \u0625\u0650\u0644\u0651\u064e\u0627 \u0647\u064f\u0648\u064e \u0671\u0644\u06e1\u062d\u064e\u064a\u0651\u064f')).toBe(true);
    // al-Nās 6: mina l-jinnati wa-n-nās
    expect(surahText(114).ayat[5]).toBe('\u0645\u0650\u0646\u064e \u0671\u0644\u06e1\u062c\u0650\u0646\u0651\u064e\u0629\u0650 \u0648\u064e\u0671\u0644\u0646\u0651\u064e\u0627\u0633\u0650');
  });
  it('sets the basmalah apart, except in al-Fātiḥah (its āyah 1) and al-Tawbah (none)', () => {
    expect(surahText(1).basmalah).toBeNull();
    expect(surahText(9).basmalah).toBeNull();
    expect(surahText(2).basmalah).toBe(surahText(1).ayat[0]);
    expect(surahText(2).ayat[0]).toBe('الٓمٓ');
    // after a sūrah ending on a bāʾ, the bāʾ of the basmalah takes a shaddah, the two joined in waṣl
    expect(surahText(95).basmalah?.startsWith('\u0628\u0651')).toBe(true);
    expect(surahText(97).basmalah?.startsWith('\u0628\u0651')).toBe(true);
    for (const s of SURAHS) expect(surahText(s.n).ayat.every((a) => a.length > 0 && a === a.trim()), `sūrah ${s.n}`).toBe(true);
  });
  it('knows where each juzʾ and each page of the muṣḥaf begins', () => {
    expect(JUZ_STARTS.length).toBe(30);
    expect(PAGE_STARTS.length).toBe(604);
    expect(PAGE_STARTS[0]).toEqual([1, 1]);
    // each page begins with an āyah that exists, and after the page before it
    PAGE_STARTS.forEach(([s, a], i) => {
      expect(a >= 1 && a <= SURAHS[s - 1]!.ayat, `page ${i + 1}`).toBe(true);
      const prev = PAGE_STARTS[i - 1];
      if (prev) expect(s > prev[0] || (s === prev[0] && a > prev[1]), `page ${i + 1}`).toBe(true);
    });
    // each juzʾ begins at a rubʿ sign (۞) of the text, or at a sūrah's first āyah
    JUZ_STARTS.forEach(([s, a], i) => {
      if (i) expect(a === 1 || surahText(s).ayat[a - 1]!.startsWith('۞'), `juzʾ ${i + 1} at ${s}:${a}`).toBe(true);
    });
    // and each sūrah's juzʾ is the one its first āyah falls in
    for (const s of SURAHS) {
      const j = JUZ_STARTS.filter(([js, ja]) => js < s.n || (js === s.n && ja === 1)).length;
      expect(s.juz, `sūrah ${s.n}`).toBe(j);
    }
  });
  it('knows the muṣḥaf’s 240 quarters: its ۞ signs and the sūrahs that begin one, eight to a juzʾ', () => {
    const q = quarterStarts();
    expect(q.length).toBe(240);
    expect([...QUARTER_SURAHS].sort((x, y) => x - y)).toEqual([...new Set(QUARTER_SURAHS)]);
    // a sūrah listed is one whose first āyah the text does not already mark
    for (const s of QUARTER_SURAHS) expect(surahText(s).ayat[0]!.startsWith('۞'), `sūrah ${s}`).toBe(false);
    // every juzʾ is eight quarters, beginning one
    JUZ_STARTS.forEach(([s, a], k) => expect(q[8 * k], `juzʾ ${k + 1}`).toEqual([s, a]));
    // and the margin names them as the print does
    expect(quarterName(quarterAt(2, 26)!)).toBe('ربع الحزب ١');
    expect(quarterName(quarterAt(2, 60)!)).toBe('ثلاثة أرباع الحزب ١');
    expect(quarterName(quarterAt(2, 75)!)).toBe('الحزب ٢');
    expect(quarterName(quarterAt(4, 1)!)).toBe('نصف الحزب ٨');
    expect(quarterName(quarterAt(15, 49)!)).toBe('ربع الحزب ٢٧');
    expect(quarterName(quarterAt(100, 9)!)).toBe('ثلاثة أرباع الحزب ٦٠');
    expect(quarterAt(2, 61)).toBeUndefined();
  });
  it('keeps the muṣḥaf’s lines: fifteen to a page, eight on the first two, a sūrah’s title and basmalah a line each', () => {
    const perPage = new Array<number>(605).fill(0);
    for (const s of SURAHS) {
      const t = surahText(s.n);
      const lines = surahLines(s.n);
      perPage[lines[0]!.page]! += t.basmalah ? 2 : 1; // the title and basmalah, on the page the text begins
      for (const l of lines) perPage[l.page]!++;
      // the lines hold the whole sūrah, every word once and in order
      const pieces = lines.flatMap((l) => l.pieces);
      const rebuilt = t.ayat.map((_, i) => pieces.filter((p) => p.a === i + 1).map((p) => p.text).join(' '));
      expect(rebuilt, `sūrah ${s.n}`).toEqual(t.ayat);
      expect(pieces.filter((p) => p.first).map((p) => p.a), `sūrah ${s.n}`).toEqual(t.ayat.map((_, i) => i + 1));
    }
    expect(perPage.slice(1)).toEqual([8, 8, ...new Array<number>(602).fill(15)]);
  });
  it('sets the 604 pages whole, a sūrah beginning part way down a page under the end of the one before', () => {
    expect(PAGES).toBe(604);
    for (let p = 1; p <= PAGES; p++) {
      const pg = mushafPage(p);
      const lines = pg.blocks.reduce((n, b) => n + b.lines.length + (b.head ? (surahText(b.s).basmalah ? 2 : 1) : 0), 0);
      expect(lines, `page ${p}`).toBe(p <= 2 ? 8 : 15);
      expect(pg.blocks.map((b) => b.s), `page ${p}`).toEqual([...pg.blocks.map((b) => b.s)].sort((x, y) => x - y));
    }
    // al-Māʾidah begins on page 106, under the end of an-Nisāʾ, as printed
    expect(mushafPage(106).blocks.map((b) => [b.s, b.head])).toEqual([[4, false], [5, true]]);
    expect(mushafPage(604).blocks.map((b) => b.s)).toEqual([112, 113, 114]);
    // a juzʾ is headed on the page it begins on, at its top (juzʾ 2, 2:142) or part way down (juzʾ 4, at 3:93's ۞)
    expect([mushafPage(22).juz, mushafPage(22).begins]).toEqual([2, { juz: 2, top: true }]);
    expect([mushafPage(61).juz, mushafPage(62).juz, mushafPage(62).begins]).toEqual([3, 4, { juz: 4, top: false }]);
    // a sūrah's page sets its pages and a pair of facing pages either side, whole pairs, odd pages on the right
    for (const s of SURAHS) {
      const [first, last] = surahPages(s.n);
      const [from, to] = stripPages(s.n);
      expect(from % 2, `sūrah ${s.n}`).toBe(1);
      expect(to % 2, `sūrah ${s.n}`).toBe(0);
      expect(from <= Math.max(1, first - 2) && to >= Math.min(PAGES, last + 1), `sūrah ${s.n}`).toBe(true);
    }
    expect(stripPages(5)).toEqual([103, 130]);
    expect(stripPages(1)).toEqual([1, 4]);
    expect(stripPages(114)).toEqual([601, 604]);
  });
  it('breaks its lines where the print does', () => {
    // al-Baqarah's page 9 (2:58–61): its first line ends at shiʾtum, its third begins at khaṭāyākum
    const p9 = surahLines(2).filter((l) => l.page === 9);
    expect(p9.length).toBe(15);
    expect(surahText(2).lines.filter(([a]) => a === 58)).toEqual([[58, 0], [58, 9], [58, 17]]);
    expect(lineText(p9.at(-1)!).endsWith('\u00a0۝٦١')).toBe(true);
    // al-Ikhlāṣ: āyāt 1–3 on one line, āyah 4 on the next
    expect(surahText(112).lines).toEqual([[1, 0], [4, 0]]);
  });
  it('begins every page with an āyah, so the recitation turns a page only between āyāt', () => {
    for (const s of SURAHS) {
      let pg = 0;
      for (const l of surahLines(s.n)) {
        if (l.page !== pg) expect(l.pieces[0]!.first, `page ${l.page}`).toBe(true);
        pg = l.page;
      }
    }
  });
  it('measured each line in the typeface the page sets it in, and fills every line to the measure', async () => {
    // tests run in workerd, with no files to read: the font comes in through Vite as a data: URL
    const font = Uint8Array.from(atob(fontUrl.slice(fontUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', font))].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(lineWidths.font.sha256, 'the typeface changed: run tools/quran-text/line-widths.ts').toBe(sha);
    for (const s of SURAHS) {
      const w = lineWidths.surahs[s.n - 1]!;
      setLines(s.n).forEach((l, i) => {
        if (!l.fit) return;
        const spaces = lineText(l).match(/[ \u00a0]/g)?.length ?? 0;
        const width = l.fit.s * (w[i]! + l.fit.ws * spaces);
        expect(Math.abs(width - MEASURE * 0.99), `${s.n}, line ${i + 1}`).toBeLessThan(0.01);
        expect(l.fit.ws, `${s.n}, line ${i + 1}`).toBeGreaterThanOrEqual(-0.11);
        expect(l.fit.s, `${s.n}, line ${i + 1}`).toBeGreaterThan(0.85);
      });
    }
  });
  it('writes āyah numbers and links as the pages do', () => {
    expect(arabicDigits(286)).toBe('٢٨٦');
    expect(surahHref(2)).toBe('/quran/2');
    expect(surahHref(2, 255)).toBe('/quran/2#a255');
  });
});

describe('recitation timings', () => {
  const check = (r: Recitation) => {
    const problems: string[] = [];
    if (!/^\/media\/quran\/[a-z0-9-]+\/v\d+\/$/.test(r.audio)) problems.push(`audio folder ${r.audio}`);
    for (const [k, a] of Object.entries(r.surahs)) {
      const s = SURAHS[+k - 1];
      if (!s) { problems.push(`no sūrah ${k}`); continue; }
      if (a.file !== `${String(s.n).padStart(3, '0')}.m4a` && a.file !== `${String(s.n).padStart(3, '0')}.mp3`) problems.push(`${k}: file ${a.file}`);
      if (!parseQuranKey(r.audio.replace(/^\/media\//, '') + a.file)) problems.push(`${k}: not a servable key`);
      if (a.ayat.length !== s.ayat) problems.push(`${k}: ${a.ayat.length} timings for ${s.ayat} āyāt`);
      a.ayat.forEach(([st, en], i) => {
        if (!(en > st)) problems.push(`${k}:${i + 1} ends before it starts`);
        if (i && st < a.ayat[i - 1]![0]) problems.push(`${k}:${i + 1} starts before the āyah before it`);
        if (en > a.dur + 0.5) problems.push(`${k}:${i + 1} ends after the file`);
      });
    }
    return problems;
  };
  it('the Shaykh’s are whole and in order', () => expect(check(shaykh as unknown as Recitation)).toEqual([]));
  it('the development fixture’s are whole and in order', () => expect(check(fixture as unknown as Recitation)).toEqual([]));
});
