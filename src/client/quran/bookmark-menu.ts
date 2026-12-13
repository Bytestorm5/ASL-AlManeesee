/* The ribbon button in the Qurʾān's top bar, as on a matn's reading page: it
   counts the reader's Qurʾān bookmarks and opens a list of every one, in
   the order of the muṣḥaf, each with its opening words. A bookmark in the
   sūrah on the page is gone to in place (the player cues it); any other
   opens its sūrah there. The Qurʾān page's Bookmarks tab is where they are
   removed. */
import { esc } from '../page.ts';
import { BOOKMARKS_CHANGED, bookmarkHref, getBookmarks } from './store.ts';

export interface BookmarkMenuOptions {
  /** The sūrah on the page, if any. */
  current?: () => number;
  /** Go to āyah a of the sūrah on the page. */
  goTo?: (a: number) => void;
}

export function wireBookmarkMenu(o: BookmarkMenuOptions = {}): void {
  const btn = document.getElementById('qrBmBtn');
  const badge = document.getElementById('qrBmN');
  if (!btn) return;
  const count = () => {
    const n = getBookmarks().length;
    if (badge) { badge.textContent = String(n); badge.hidden = !n; }
    btn.setAttribute('aria-label', n ? `Your bookmarks: ${n}` : 'Your bookmarks');
  };
  count();
  document.addEventListener(BOOKMARKS_CHANGED, count);

  let pop: HTMLElement | null = null;
  const close = (refocus = false) => {
    if (!pop) return;
    pop.remove();
    pop = null;
    btn.setAttribute('aria-expanded', 'false');
    removeEventListener('pointerdown', onAway, true);
    removeEventListener('keydown', onKey, true);
    removeEventListener('resize', place);
    if (refocus) btn.focus();
  };
  const onAway = (e: Event) => {
    if (pop && e.target instanceof Node && (pop.contains(e.target) || btn.contains(e.target))) return;
    close();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(true); };
  const place = () => {
    if (!pop) return;
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth;
    // under the button, its right edge with the button's, but always on screen
    pop.style.top = r.bottom + 8 + 'px';
    pop.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  };

  const open = (byKeyboard: boolean) => {
    const marks = getBookmarks();
    const here = o.current?.() ?? 0;
    pop = document.createElement('div');
    pop.className = 'qb-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Your bookmarks');
    pop.innerHTML = '<div class="qb-head">Your bookmarks</div>'
      + (marks.length
        ? '<div class="qb-list">' + marks.map((b) =>
          `<a class="qb-row${b.s === here ? ' here' : ''}" href="${bookmarkHref(b)}" data-s="${b.s}" data-a="${b.a}">`
          + `<span class="qb-n">${b.a}</span>`
          + `<span class="qb-t"><span class="qb-en"><b>${esc(b.en)}</b> · āyah ${b.a}${b.s === here ? ' <i>this sūrah</i>' : ''}</span>`
          + `<span class="qb-snip" lang="ar" dir="rtl">${esc(b.text)}</span></span></a>`).join('') + '</div>'
        : '<p class="qb-empty">No bookmarks yet. Tap an āyah and choose <b>Bookmark this āyah</b>.</p>')
      + (marks.length ? '<a class="qb-all" href="/quran#bookmarks">Manage your bookmarks →</a>' : '');
    document.body.appendChild(pop);
    place();
    btn.setAttribute('aria-expanded', 'true');
    pop.addEventListener('click', (e) => {
      const row = (e.target as Element).closest<HTMLAnchorElement>('.qb-row');
      if (!row || !o.goTo || Number(row.dataset.s) !== o.current?.()) {
        // the Bookmarks tab, when already on the Qurʾān page
        if ((e.target as Element).closest('.qb-all') && location.pathname === '/quran') {
          e.preventDefault(); close(); location.hash = 'bookmarks'; document.getElementById('qiTabMarks')?.click();
        }
        return;
      }
      e.preventDefault();
      close();
      o.goTo(Number(row.dataset.a));
    });
    setTimeout(() => {
      addEventListener('pointerdown', onAway, true);
      addEventListener('keydown', onKey, true);
      addEventListener('resize', place);
    }, 0);
    if (byKeyboard) pop.querySelector<HTMLElement>('a')?.focus();
  };

  btn.addEventListener('click', (e) => {
    if (pop) close(); else open((e as MouseEvent).detail === 0);
  });
}
