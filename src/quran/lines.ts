/* The muṣḥaf's lines, read at build time only. The King Fahd Complex's
   document breaks its text into the lines of its 15-line muṣḥaf (fifteen to a
   page, eight on the first two; a sūrah's title and its basmalah a line
   each), and content/quran/kfgqpc-hafs.json keeps, for each sūrah, where each
   of its lines begins: [āyah, word], the word counted from 0 in the āyah's
   text split at its spaces (tools/quran-text/kfgqpc.py). Here those become the
   lines a sūrah's page sets, each the run of āyah pieces it holds. */
import { arabicDigits } from './surahs.ts';
import { PAGE_STARTS, surahText } from './text.ts';

/** Part of one āyah on one line. */
export interface Piece {
  a: number;
  /** Its words, as the text writes them. */
  text: string;
  /** The āyah's first words: the line that holds them is where it begins. */
  first: boolean;
  /** The āyah's last words, which its number follows. */
  last: boolean;
}

export interface Line {
  /** The page of the Complex's 604 the line is on. */
  page: number;
  pieces: Piece[];
}

/** The page āyah a of sūrah n is on (a page never breaks inside an āyah). */
export function pageOf(n: number, a: number): number {
  let lo = 0, hi = PAGE_STARTS.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const [s, pa] = PAGE_STARTS[mid]!;
    if (s < n || (s === n && pa <= a)) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** Sūrah n's lines, in order, as its page sets them. */
export function surahLines(n: number): Line[] {
  const t = surahText(n);
  const starts = t.lines;
  const words = t.ayat.map((x) => x.split(' '));
  return starts.map(([a0, w0], i) => {
    const [a1, w1] = starts[i + 1] ?? [t.ayat.length + 1, 0];
    const pieces: Piece[] = [];
    for (let a = a0, w = w0; a < a1 || (a === a1 && w < w1);) {
      const all = words[a - 1]!;
      const end = a === a1 ? w1 : all.length;
      pieces.push({ a, text: all.slice(w, end).join(' '), first: w === 0, last: end === all.length });
      if (end === all.length) { a++; w = 0; } else w = end;
    }
    return { page: pageOf(n, a0), pieces };
  });
}

/** A line's text exactly as the document sets it: each āyah closed by a
    no-break space, ۝ and its number. What tools/quran-text/line-widths.ts
    measures, and what the page shows. */
export function lineText(line: Line): string {
  return line.pieces.map((p) => p.text + (p.last ? ' ۝' + arabicDigits(p.a) : '')).join(' ');
}
