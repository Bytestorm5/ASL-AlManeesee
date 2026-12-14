/* The Qurʾān text, read at build time only (the pages import it; no client
   bundle does): the King Fahd Glorious Qurʾān Printing Complex's Ḥafṣ text,
   version 3.0, with its pause marks, rubʿ and sajdah signs, kept verbatim in
   content/quran/kfgqpc-hafs.json (made from the Complex's own document by
   tools/quran-text/kfgqpc.py, which only cuts it into āyāt and reads where
   its pages and lines break). It is set in the Complex's own typeface, which
   it is written for (src/styles/quran.css).

   The document sets the basmalah on a line of its own above every sūrah but
   al-Fātiḥah (where it is āyah 1) and al-Tawbah (which has none), as the
   muṣḥaf does, and so do the pages. */
import data from '../../content/quran/kfgqpc-hafs.json';
import { SURAHS } from './surahs.ts';

export interface SurahText {
  /** The basmalah above the sūrah, when it has one apart from its āyāt. */
  basmalah: string | null;
  /** The āyāt, in order: ayat[0] is āyah 1. */
  ayat: string[];
  /** Where each of the sūrah's lines in the muṣḥaf begins: [āyah, word],
      the word counted from 0 in the āyah split at its spaces (src/quran/lines.ts). */
  lines: [number, number][];
}

interface Source {
  source: { name: string; url: string; version: string; file: string; sha256: string };
  surahs: SurahText[];
  pages: [number, number][];
}
const SOURCE = data as unknown as Source;

/** Where the text comes from, shown wherever the text is. */
export const TEXT_SOURCE = {
  name: SOURCE.source.name,
  url: SOURCE.source.url,
  version: SOURCE.source.version,
};

let checked = false;

function check(): void {
  if (SOURCE.surahs.length !== SURAHS.length) throw new Error(`kfgqpc-hafs.json: ${SOURCE.surahs.length} sūrahs`);
  SURAHS.forEach((s, i) => {
    const t = SOURCE.surahs[i]!;
    if (t.ayat.length !== s.ayat) throw new Error(`kfgqpc-hafs.json: sūrah ${s.n} has ${t.ayat.length} āyāt, expected ${s.ayat}`);
    if ((t.basmalah === null) !== (s.n === 1 || s.n === 9)) throw new Error(`kfgqpc-hafs.json: sūrah ${s.n}'s basmalah`);
    if (t.lines[0]?.[0] !== 1 || t.lines[0][1] !== 0) throw new Error(`kfgqpc-hafs.json: sūrah ${s.n}'s lines`);
  });
  checked = true;
}

/** The text of sūrah n (1–114). */
export function surahText(n: number): SurahText {
  if (!checked) check();
  const t = SOURCE.surahs[n - 1];
  if (!t) throw new Error(`no sūrah ${n}`);
  return t;
}

/* The muṣḥaf's pages (the Complex's 604): where each one begins. The reading
   page sets each one in a page of its own, line for line (lines.ts), so a
   reader who memorises by the page finds the same pages and lines. */
export const PAGE_STARTS: readonly (readonly [number, number])[] = SOURCE.pages;
