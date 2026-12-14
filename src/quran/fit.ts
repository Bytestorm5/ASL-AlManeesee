/* Setting the muṣḥaf's lines to one length, read at build time only.

   The printed muṣḥaf fills every line by stretching its letters (kashīdah);
   a browser cannot, and the typeface's lines run from about 13 to 22 em, so a
   sūrah's page (src/pages/quran/[n].astro) fills each line to MEASURE em
   another way, worked out here from each line's natural width
   (content/quran/line-widths.json, tools/quran-text/line-widths.ts):
   - the line's letters may grow or shrink by up to NUDGE, too little to see,
     to take up part of the difference;
   - its word spaces take up the rest (a line too long for that is shrunk
     further, never so far that its words touch);
   - a sūrah's last line when it is short, and the lines of the muṣḥaf's
     first two pages (set narrow in the print), are centred instead.
   The page's CSS sizes the text so MEASURE em is the page's width. */
import widths from '../../content/quran/line-widths.json';
import { lineText, surahLines, type Line } from './lines.ts';

/** A line's length, in em of the text. */
export const MEASURE = 19;
/** How far a line's letters may grow or shrink to fill it. */
const NUDGE = 0.03;
/** The least a word space may become, in em (the typeface's space is 0.22 em). */
const MIN_SPACE = -0.11;
/** A sūrah's last line shorter than this share of the measure is centred. */
const SHORT = 0.75;
/** Aim a hair short: text-align-last: justify takes up what is left, so a
    browser that sets the line a little wider than Chromium did still fits it. */
const AIM = 0.99;

export interface Fit {
  /** The line's size, relative to the page's text. */
  s: number;
  /** What each word space gains (or loses), in em of the line. */
  ws: number;
}

export interface SetLine extends Line {
  /** How the line is filled; null: centred. */
  fit: Fit | null;
}

const W = (widths as unknown as { surahs: number[][] }).surahs;

/** Fill one line of natural width w (em) with this many word spaces. */
export function fitLine(w: number, spaces: number): Fit {
  const target = MEASURE * AIM;
  let s = Math.min(1 + NUDGE, Math.max(1 - NUDGE, target / w));
  let ws = spaces ? (target / s - w) / spaces : 0;
  if (ws < MIN_SPACE) {
    s = target / (w + MIN_SPACE * spaces);
    ws = MIN_SPACE;
  }
  return { s: Math.round(s * 1000) / 1000, ws: Math.round(ws * 1000) / 1000 };
}

/** The word spaces in a line, which word-spacing widens: between its words,
    before each āyah's number and after a rubʿ sign (both no-break spaces). */
function spaces(line: Line): number {
  return lineText(line).match(/[ \u00a0]/g)?.length ?? 0;
}

/** Sūrah n's lines, each with how it is filled. */
export function setLines(n: number): SetLine[] {
  const lines = surahLines(n);
  const w = W[n - 1];
  if (!w || w.length !== lines.length) throw new Error(`line-widths.json: sūrah ${n} has ${w?.length} widths for ${lines.length} lines; run tools/quran-text/line-widths.ts`);
  return lines.map((line, i) => {
    const k = spaces(line);
    const centred = line.page <= 2 || k === 0 || (i === lines.length - 1 && w[i]! < MEASURE * SHORT);
    return { ...line, fit: centred ? null : fitLine(w[i]!, k) };
  });
}
