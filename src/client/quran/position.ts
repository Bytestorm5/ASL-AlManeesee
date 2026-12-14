/* Where the reader stopped in a sūrah, and going back there.

   Listening, the player keeps the āyah being recited (player.ts). Reading
   without listening, the āyah at the reading line is kept when the reader
   leaves, provided they scrolled: opening a sūrah and leaving it untouched
   changes nothing. A sūrah opened without an #a<n> address goes back to its
   kept āyah. */
import { getPosition, setPosition } from './store.ts';
import { piecesOf, toggleAll } from './ayat.ts';
import * as pager from './pager.ts';

/** The area the text shows in: below the top bar, above the player. */
function area(): { top: number; bottom: number } {
  const bar = document.querySelector('.gbar')?.getBoundingClientRect().bottom ?? 0;
  const player = document.getElementById('qrPlayer');
  const pl = player && !player.hidden ? player.getBoundingClientRect().top : innerHeight;
  return { top: Math.max(0, bar), bottom: Math.min(innerHeight, pl) };
}

/** The āyah at the reading line, a fifth of the way down the text area;
    turning pages, the sūrah's first on the pages showing. */
export function readingAyah(main: HTMLElement): number {
  if (pager.paged() && pager.pageFits()) return Number(pager.shownAyah()?.dataset.a) || 0;
  const { top, bottom } = area();
  const y = top + (bottom - top) * 0.2;
  const hit = document.elementFromPoint(innerWidth / 2, y)?.closest<HTMLElement>('.ay');
  if (hit && main.contains(hit)) return Number(hit.dataset.a) || 0;
  for (const el of main.querySelectorAll<HTMLElement>('.ay')) {
    if (el.getBoundingClientRect().bottom > y) return Number(el.dataset.a) || 0;
  }
  return 0;
}

/** Bring āyah a into view near the top, outlined for a moment. */
export function showAyah(main: HTMLElement, a: number): void {
  const els = piecesOf(main, a);
  if (!els.length) return;
  pager.turnTo(pager.sheetOf(els[0]), false);
  if (pager.pageFits()) pager.alignPages(false);
  else {
    const { top, bottom } = area();
    window.scrollTo({ top: scrollY + els[0]!.getBoundingClientRect().top - top - (bottom - top) * 0.16 });
  }
  toggleAll(els, 'pick', true);
  setTimeout(() => toggleAll(els, 'pick', false), 2200);
}

/** The āyah to open a sūrah at: its #a<n>; the sūrah's first on the page
    a #p<n> names (the page itself is turned to by pager.ts); else where the
    reader stopped. */
export function resumeAyah(s: number): { a: number; from: 'address' | 'page' | 'kept' } | null {
  const m = /^#a(\d+)$/.exec(location.hash);
  if (m) return { a: +m[1]!, from: 'address' };
  if (/^#p\d+$/.test(location.hash)) {
    const el = pager.addressedSheet()?.querySelector<HTMLElement>('.ay');
    return el ? { a: Number(el.dataset.a), from: 'page' } : null;
  }
  const p = getPosition(s);
  return p && p.a > 1 ? { a: p.a, from: 'kept' } : null;
}

/** Keep the reading position when the reader leaves, unless they listened. */
export function trackReading(current: () => { main: HTMLElement; s: number }, listened: () => boolean): void {
  let scrolled = false;
  const mark = () => { scrolled = true; };
  addEventListener('wheel', mark, { passive: true });
  addEventListener('touchmove', mark, { passive: true });
  document.addEventListener('qr:turn', mark);
  addEventListener('keydown', (e) => { if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(e.key)) mark(); });
  const keep = () => {
    if (!scrolled || listened()) return;
    const { main, s } = current();
    const a = readingAyah(main);
    if (a) setPosition(s, a);
  };
  addEventListener('pagehide', keep);
  document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
}
