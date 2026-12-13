import { describe, expect, it } from 'vitest';
import { AYAT_TOTAL, JUZ_STARTS, SURAHS, arabicDigits, surahHref } from '../src/quran/surahs.ts';
import { PAGE_STARTS, TEXT_SOURCE, surahText } from '../src/quran/text.ts';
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
