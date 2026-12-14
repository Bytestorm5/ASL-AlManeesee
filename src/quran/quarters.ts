/* The muṣḥaf's quarters (arbāʿ al-aḥzāb): each juzʾ is two aḥzāb and each
   ḥizb four quarters, 240 in all. The King Fahd Complex's text marks where a
   quarter begins with the rubʿ sign (۞) at the head of its āyah, 199 of them,
   except where a quarter begins with a sūrah, whose title stands for it. Those
   sūrahs are listed here, from Tanzil's quarter table (tanzil.net,
   quran-data.js), which agrees with every one of the text's signs but one
   (al-Ḥijr 49, where the Complex's text is followed). tests/quran.test.ts
   checks that the two together give 240 quarters, eight to every juzʾ, each
   juzʾ beginning one. The reading page names each quarter in the page's
   outer margin, beside the line it begins on, as the printed muṣḥaf does. */
import { arabicDigits, SURAHS } from './surahs.ts';
import { surahText } from './text.ts';

/** The sūrahs, after al-Fātiḥah, whose first āyah begins a quarter. */
export const QUARTER_SURAHS: readonly number[] = [
  4, 5, 7, 8, 9, 15, 16, 17, 20, 21, 22, 23, 24, 25, 26, 27, 29, 30, 33, 40,
  46, 49, 55, 56, 58, 62, 65, 66, 67, 68, 69, 72, 75, 78, 80, 82, 84, 87, 90, 94,
];

export interface Quarter {
  /** 1–240. */
  n: number;
  /** The ḥizb it is in, 1–60. */
  hizb: number;
  /** Which quarter of it: 0 its start, 1 a quarter in, 2 half, 3 three quarters. */
  part: 0 | 1 | 2 | 3;
}

let starts: [number, number][] | null = null;

/** Every quarter's first [sūrah, āyah], in order. */
export function quarterStarts(): readonly (readonly [number, number])[] {
  if (starts) return starts;
  const at = new Set(QUARTER_SURAHS);
  const out: [number, number][] = [];
  for (const s of SURAHS) {
    surahText(s.n).ayat.forEach((t, i) => {
      if (t.startsWith('۞') || (i === 0 && (s.n === 1 || at.has(s.n)))) out.push([s.n, i + 1]);
    });
  }
  return (starts = out);
}

/** The quarter that begins at āyah a of sūrah s, if one does. */
export function quarterAt(s: number, a: number): Quarter | undefined {
  const i = quarterStarts().findIndex(([qs, qa]) => qs === s && qa === a);
  if (i < 0) return undefined;
  return { n: i + 1, hizb: (i >> 2) + 1, part: (i % 4) as Quarter['part'] };
}

const PARTS = ['الحزب', 'ربع الحزب', 'نصف الحزب', 'ثلاثة أرباع الحزب'] as const;

/** The quarter's name as the muṣḥaf's margin gives it: الحزب ٣ at a ḥizb's
    start, then ربع الحزب ٣, نصف الحزب ٣, ثلاثة أرباع الحزب ٣. */
export function quarterName(q: Quarter): string {
  return `${PARTS[q.part]} ${arabicDigits(q.hizb)}`;
}

/** The same in English, for a screen reader. */
export function quarterNameEn(q: Quarter): string {
  return q.part === 0 ? `Ḥizb ${q.hizb} begins` : `${['', 'A quarter', 'Half', 'Three quarters'][q.part]} of ḥizb ${q.hizb}`;
}
