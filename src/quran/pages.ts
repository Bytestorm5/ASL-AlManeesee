/* The muṣḥaf's 604 pages, whole, read at build time only.

   The King Fahd Complex's muṣḥaf runs its sūrahs on from one to the next: a
   sūrah that begins part way down a page has its band and its basmalah there,
   under the end of the sūrah before (al-Māʾidah on page 106, under the end of
   an-Nisāʾ), and the last page holds three sūrahs. Every page is fifteen
   lines, a band and a basmalah a line each (eight on the first two pages);
   tests/quran.test.ts checks that the document's lines make it so.

   A sūrah's page (src/pages/quran/[n].astro) sets the whole of every page its
   sūrah is on, the other sūrahs' lines too, and the facing pages on either
   side, so the book can be turned on into the next sūrah or back into the one
   before (src/client/quran/pager.ts). */
import { JUZ_STARTS } from './surahs.ts';
import { PAGE_STARTS, surahText } from './text.ts';
import { pageOf } from './lines.ts';
import { setLines, type SetLine } from './fit.ts';

/** The muṣḥaf's pages. */
export const PAGES = PAGE_STARTS.length;

/** One sūrah's part of a page. */
export interface Block {
  s: number;
  /** The sūrah begins on this page: its band (and its basmalah) come first. */
  head: boolean;
  lines: SetLine[];
}

export interface MushafPage {
  page: number;
  /** The sūrahs on the page, in order. */
  blocks: Block[];
  /** The juzʾ the page begins in. */
  juz: number;
  /** A juzʾ that begins on the page, and whether it begins at its top. */
  begins?: { juz: number; top: boolean };
}

let pages: MushafPage[] | null = null;

function build(): MushafPage[] {
  const out: MushafPage[] = PAGE_STARTS.map((_, i) => ({ page: i + 1, blocks: [], juz: 1 }));
  for (let n = 1; n <= 114; n++) {
    setLines(n).forEach((line, i) => {
      const pg = out[line.page - 1]!;
      const last = pg.blocks.at(-1);
      if (last?.s === n) last.lines.push(line);
      else pg.blocks.push({ s: n, head: i === 0, lines: [line] });
    });
  }
  JUZ_STARTS.forEach(([s, a], k) => {
    const p = pageOf(s, a);
    const [ps, pa] = PAGE_STARTS[p - 1]!;
    out[p - 1]!.begins = { juz: k + 1, top: ps === s && pa === a };
    for (let q = p; q <= out.length; q++) out[q - 1]!.juz = k + 1;
  });
  return out;
}

/** Page p (1–604), whole. */
export function mushafPage(p: number): MushafPage {
  pages ??= build();
  const pg = pages[p - 1];
  if (!pg) throw new Error(`no page ${p}`);
  return pg;
}

/** The first and last pages sūrah n is on. */
export function surahPages(n: number): [number, number] {
  return [pageOf(n, 1), pageOf(n, surahText(n).ayat.length)];
}

/** The right-hand (odd) page of the pair page p faces in. */
export const spreadOf = (p: number): number => (p % 2 ? p : p - 1);

/** The pages sūrah n's page sets: every page the sūrah is on, filled out to
    whole pairs of facing pages, and one more pair on either side (fewer at
    the book's ends), on which the reader turns into the next sūrah or back. */
export function stripPages(n: number): [number, number] {
  const [first, last] = surahPages(n);
  return [Math.max(1, spreadOf(first) - 2), Math.min(PAGES, spreadOf(last) + 3)];
}
