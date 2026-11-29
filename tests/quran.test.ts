import { describe, expect, it } from 'vitest';
import { AYAT_TOTAL, JUZ_STARTS, SURAHS, arabicDigits, surahHref } from '../src/quran/surahs.ts';
import { PAGE_STARTS, surahText } from '../src/quran/text.ts';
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
  it('sets the basmalah apart, except in al-Fātiḥah (its āyah 1) and al-Tawbah (none)', () => {
    expect(surahText(1).basmalah).toBeNull();
    expect(surahText(1).ayat[0]).toMatch(/^بِسْمِ/);
    expect(surahText(9).basmalah).toBeNull();
    expect(surahText(2).basmalah).toBe(surahText(1).ayat[0]);
    expect(surahText(2).ayat[0]).toBe('الٓمٓ');
    // after a sūrah ending on a bāʾ, Tanzil writes its bāʾ with a shaddah
    expect(surahText(95).basmalah?.startsWith('\u0628\u0651')).toBe(true);
    for (const s of SURAHS) expect(surahText(s.n).ayat.every((a) => a.trim().length > 0), `sūrah ${s.n}`).toBe(true);
  });
  it('knows where each juzʾ and each page of the muṣḥaf begins', () => {
    expect(JUZ_STARTS.length).toBe(30);
    expect(PAGE_STARTS.length).toBe(604);
    expect(PAGE_STARTS[0]).toEqual([1, 1]);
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
