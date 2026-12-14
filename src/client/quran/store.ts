/* What the Qurʾān pages keep on the device: where the reader stopped (the
   last sūrah, and in each sūrah its āyah), the āyāt they bookmarked, and how
   they like to listen. All in localStorage, like the rest of the reader's
   progress; nothing leaves the device. */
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

/* Where the reader stopped in each sūrah: the āyah last heard, or read down
   to. A sūrah opens there again; hearing it to its end clears it. */
export interface QuranPosition { a: number; at: number }
const POS_KEY = 'asl-quran-pos';
export function getPositions(): Record<string, QuranPosition> {
  const v = lsJSON<Record<string, QuranPosition>>(POS_KEY);
  const out: Record<string, QuranPosition> = {};
  if (v && typeof v === 'object') {
    for (const [k, p] of Object.entries(v)) if (p && Number.isInteger(p.a) && p.a >= 1) out[k] = p;
  }
  return out;
}
export function getPosition(s: number): QuranPosition | null {
  return getPositions()[String(s)] ?? null;
}
export function setPosition(s: number, a: number): void {
  const all = getPositions();
  if (a <= 1) delete all[String(s)]; else all[String(s)] = { a, at: Date.now() };
  lsSet(POS_KEY, JSON.stringify(all));
}
export function clearPosition(s: number): void {
  setPosition(s, 0);
}

/* Bookmarked āyāt, in the order of the muṣḥaf. Each keeps its sūrah's name
   and its opening words, so a list can show them without the text. */
export interface QuranBookmark { s: number; a: number; en: string; text: string; at: number }
const BM_KEY = 'asl-quran-bm';
/** Fired on document when a bookmark is added or removed, so counts can follow. */
export const BOOKMARKS_CHANGED = 'asl-quran-bm-changed';
const announce = () => document.dispatchEvent(new Event(BOOKMARKS_CHANGED));
export function getBookmarks(): QuranBookmark[] {
  const v = lsJSON<QuranBookmark[]>(BM_KEY);
  return (Array.isArray(v) ? v : [])
    .filter((b) => b && Number.isInteger(b.s) && b.s >= 1 && b.s <= 114 && Number.isInteger(b.a) && b.a >= 1)
    .sort((x, y) => x.s - y.s || x.a - y.a);
}
export function isBookmarked(s: number, a: number): boolean {
  return getBookmarks().some((b) => b.s === s && b.a === a);
}
export function addBookmark(b: Omit<QuranBookmark, 'at'>): void {
  const all = getBookmarks().filter((x) => !(x.s === b.s && x.a === b.a));
  all.push({ ...b, at: Date.now() });
  lsSet(BM_KEY, JSON.stringify(all));
  announce();
}
export function removeBookmark(s: number, a: number): void {
  lsSet(BM_KEY, JSON.stringify(getBookmarks().filter((x) => !(x.s === s && x.a === a))));
  announce();
}
export function bookmarkHref(b: { s: number; a: number }): string {
  return `/quran/${b.s}#a${b.a}`;
}
/** The opening words of an āyah, for a list: up to `words` words. */
export function openingWords(text: string, words = 7): string {
  const w = text.replace(/\u00A0/g, ' ').trim().split(/\s+/);
  return w.slice(0, words).join(' ') + (w.length > words ? ' …' : '');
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
  /** The text: the muṣḥaf's lines (m) or large print (l). */
  size: 'm' | 'l';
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
  if (!['m', 'l'].includes(p.size)) p.size = 'm'; // an older 's' (small) is the muṣḥaf's lines now
  p.follow = p.follow !== false;
  p.cont = p.cont !== false;
  return p;
}
export function setPrefs(p: QuranPrefs): void {
  lsSet(PREFS_KEY, JSON.stringify(p));
}
