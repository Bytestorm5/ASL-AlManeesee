/* What the Qurʾān pages keep on the device: where the reader last listened,
   and how they like to listen. Both live in localStorage, like the rest of
   the reader's progress; nothing leaves the device. */
import { lsJSON, lsSet } from '../page.ts';

/** Where the reader last was: sūrah (and its name), āyah, and when. */
export interface QuranLast { s: number; en?: string; a: number; at: number }
const LAST_KEY = 'asl-quran-last';

export function getLast(): QuranLast | null {
  const v = lsJSON<QuranLast>(LAST_KEY);
  return v && Number.isInteger(v.s) && v.s >= 1 && v.s <= 114 && Number.isInteger(v.a) && v.a >= 1 ? v : null;
}
export function setLast(s: number, a: number, en?: string): void {
  lsSet(LAST_KEY, JSON.stringify({ s, en, a: Math.max(1, a), at: Date.now() }));
}
/** The link back to it. */
export function lastHref(l: QuranLast): string {
  return `/quran/${l.s}` + (l.a > 1 ? `#a${l.a}` : '');
}

/** How the reader listens. */
export interface QuranPrefs {
  /** Playback speed. */
  rate: number;
  /** How many times each āyah is heard before the next. */
  each: number;
  /** A silence after each āyah, to recite it back: none, 3 s, or as long as the āyah itself. */
  gap: 'off' | '3' | 'len';
  /** Keep the āyah being recited in view. */
  follow: boolean;
  /** At a sūrah's end, go on to the next. */
  cont: boolean;
  /** The text size. */
  size: 's' | 'm' | 'l';
}
const PREFS_KEY = 'asl-quran-prefs';
const DEFAULTS: QuranPrefs = { rate: 1, each: 1, gap: 'off', follow: true, cont: true, size: 'm' };
export const RATES = [0.75, 1, 1.25, 1.5] as const;
export const EACH = [1, 2, 3, 5, 10] as const;

export function getPrefs(): QuranPrefs {
  const v = lsJSON<Partial<QuranPrefs>>(PREFS_KEY) || {};
  const p: QuranPrefs = { ...DEFAULTS, ...v };
  if (!(RATES as readonly number[]).includes(p.rate)) p.rate = 1;
  if (!(EACH as readonly number[]).includes(p.each)) p.each = 1;
  if (!['off', '3', 'len'].includes(p.gap)) p.gap = 'off';
  if (!['s', 'm', 'l'].includes(p.size)) p.size = 'm';
  p.follow = p.follow !== false;
  p.cont = p.cont !== false;
  return p;
}
export function setPrefs(p: QuranPrefs): void {
  lsSet(PREFS_KEY, JSON.stringify(p));
}
