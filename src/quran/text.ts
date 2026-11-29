/* The Qurʾān text, read at build time only (the pages import it; no client
   bundle does): Tanzil's Uthmani text with its pause marks, rubʿ and sajdah
   signs, kept verbatim in content/quran/quran-uthmani.txt with its notice.

   Tanzil writes the basmalah at the head of the first āyah of every sūrah
   but al-Fātiḥah (where it is āyah 1) and al-Tawbah (which has none). The
   muṣḥaf sets it on a line of its own above the sūrah, and so do the pages:
   it is split off here, the āyah's own words left as they are. */
import raw from '../../content/quran/quran-uthmani.txt?raw';
import pages from '../../content/quran/pages.json';
import { SURAHS } from './surahs.ts';

export interface SurahText {
  /** The basmalah above the sūrah, when it has one apart from its āyāt. */
  basmalah: string | null;
  /** The āyāt, in order: ayat[0] is āyah 1. */
  ayat: string[];
}

/** Tanzil's source line and terms of use, shown wherever the text is. */
export const TEXT_SOURCE = {
  name: 'Tanzil Project',
  url: 'https://tanzil.net',
  version: 'Tanzil Quran Text (Uthmani, Version 1.1)',
  license: 'Creative Commons Attribution 3.0',
};

let parsed: SurahText[] | null = null;

function parse(): SurahText[] {
  const bySurah: string[][] = SURAHS.map(() => []);
  for (const line of raw.split('\n')) {
    const m = /^(\d+)\|(\d+)\|(.+)$/.exec(line.trim());
    if (!m) continue;
    const s = +m[1]!, a = +m[2]!;
    const list = bySurah[s - 1];
    if (!list || a !== list.length + 1) throw new Error(`quran-uthmani.txt: unexpected ${s}:${a}`);
    list.push(m[3]!);
  }
  const fatihah1 = bySurah[0]?.[0];
  if (!fatihah1) throw new Error('quran-uthmani.txt: no text');
  return SURAHS.map((s, i) => {
    const ayat = bySurah[i]!;
    if (ayat.length !== s.ayat) throw new Error(`quran-uthmani.txt: sūrah ${s.n} has ${ayat.length} āyāt, expected ${s.ayat}`);
    if (s.n === 1 || s.n === 9) return { basmalah: null, ayat };
    /* the basmalah's four words, as this sūrah writes them: after a sūrah that
       ends on a bāʾ (al-Sharḥ, al-ʿAlaq) Tanzil marks the bāʾ of بِسْمِ with a
       shaddah, for the two joined in waṣl */
    const words = ayat[0]!.split(' ');
    const basmalah = words.slice(0, 4).join(' ');
    if (basmalah.replace(/\u0651/g, '') !== fatihah1.replace(/\u0651/g, '')) throw new Error(`quran-uthmani.txt: sūrah ${s.n} does not open with the basmalah`);
    return { basmalah, ayat: [words.slice(4).join(' '), ...ayat.slice(1)] };
  });
}

/** The text of sūrah n (1–114). */
export function surahText(n: number): SurahText {
  parsed ??= parse();
  const t = parsed[n - 1];
  if (!t) throw new Error(`no sūrah ${n}`);
  return t;
}

/* The muṣḥaf's pages (the Madinah muṣḥaf's 604, from Tanzil's metadata):
   where each one begins. The reading page breaks its text into paragraphs
   there, so a reader who memorises by the page finds the same breaks. */
export const PAGE_STARTS: readonly (readonly [number, number])[] = pages as [number, number][];
