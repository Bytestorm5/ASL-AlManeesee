/* Tapping an āyah of a sūrah's page opens a small menu: play from it and
   repeat it (where the sūrah is recited), bookmark it, copy it. A bookmarked
   āyah's end sign is highlighted (.ay.bm in quran.css); nothing is added to
   the text itself. An āyah over several lines is a piece on each (ayat.ts):
   it is picked, marked and copied whole. Used by the player
   (src/client/quran/player.ts) and, on a sūrah with no recitation yet, on
   its own (src/client/quran/position.ts). */
import { esc } from '../page.ts';
import { addBookmark, isBookmarked, openingWords, removeBookmark } from './store.ts';
import { piecesOf, toggleAll } from './ayat.ts';

const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  loop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></svg>',
  mark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z"/></svg>',
  marked: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z" fill="currentColor"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

/** The āyah's own words, from all its pieces, without its number. */
export function ayahText(els: readonly HTMLElement[]): string {
  return els.map((el) => {
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.an').forEach((x) => x.remove());
    return (clone.textContent || '').replace(/ /g, ' ').trim();
  }).join(' ');
}

/** Mark one āyah as bookmarked, or not: its end sign is highlighted. */
export function showMark(el: HTMLElement, on: boolean): void {
  el.classList.toggle('bm', on);
  const sign = el.querySelector('.an');
  if (on) sign?.setAttribute('title', 'Bookmarked');
  else sign?.removeAttribute('title');
}

export interface AyahMenuOptions {
  s: number;
  en: string;
  /** Play from this āyah; absent where the sūrah is not recited. */
  onPlay?: (a: number) => void;
  /** Repeat this āyah; absent where the sūrah is not recited. */
  onRepeat?: (a: number) => void;
  /** How much of the bottom of the screen is covered (the player). */
  bottomInset?: () => number;
}

/** Wire one sūrah's text: its bookmarks now, and its menu on every tap. */
export function wireAyahMenu(main: HTMLElement, o: AyahMenuOptions): void {
  for (const el of main.querySelectorAll<HTMLElement>('.ay')) showMark(el, isBookmarked(o.s, Number(el.dataset.a)));
  let pop: HTMLElement | null = null;
  let away: ((ev: Event) => void) | null = null;

  const close = () => {
    pop?.remove();
    pop = null;
    main.querySelectorAll('.ay.pick').forEach((x) => x.classList.remove('pick'));
    if (away) {
      removeEventListener('pointerdown', away, true);
      removeEventListener('keydown', away, true);
      removeEventListener('scroll', away, true);
      away = null;
    }
  };

  const open = (a: number, x: number, y: number, byKeyboard: boolean) => {
    close();
    const els = piecesOf(main, a);
    toggleAll(els, 'pick', true);
    const marked = isBookmarked(o.s, a);
    pop = document.createElement('div');
    pop.className = 'qr-pop';
    pop.setAttribute('role', 'menu');
    pop.innerHTML = `<div class="qr-pop-t">${esc(o.en)} ${o.s}:${a}</div>`
      + (o.onPlay ? `<button type="button" role="menuitem" data-p="play">${ICONS.play}Play from here</button>` : '')
      + (o.onRepeat ? `<button type="button" role="menuitem" data-p="loop">${ICONS.loop}Repeat this āyah</button>` : '')
      + `<button type="button" role="menuitem" data-p="mark">${marked ? ICONS.marked + 'Remove the bookmark' : ICONS.mark + 'Bookmark this āyah'}</button>`
      + `<button type="button" role="menuitem" data-p="copy">${ICONS.copy}Copy the āyah</button>`;
    document.body.appendChild(pop);
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.max(10, Math.min(x - w / 2, innerWidth - w - 10));
    const below = y + 18 + h < innerHeight - (o.bottomInset?.() ?? 0);
    pop.style.left = left + scrollX + 'px';
    pop.style.top = (below ? y + 18 : y - h - 18) + scrollY + 'px';
    if (byKeyboard) pop.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    pop.addEventListener('click', (ev) => {
      const b = (ev.target as Element).closest<HTMLElement>('[data-p]');
      if (!b) return;
      ev.stopPropagation();
      const what = b.dataset.p;
      if (what === 'play') { close(); o.onPlay?.(a); }
      else if (what === 'loop') { close(); o.onRepeat?.(a); }
      else if (what === 'mark') {
        if (marked) removeBookmark(o.s, a);
        else addBookmark({ s: o.s, a, en: o.en, text: openingWords(ayahText(els)) });
        for (const el of els) showMark(el, !marked);
        b.innerHTML = marked ? ICONS.mark + 'Bookmark removed' : ICONS.marked + 'Bookmarked';
        setTimeout(close, 700);
      } else if (what === 'copy') void copy(els, a, b);
    });
    away = (ev: Event) => {
      if (pop && ev.target instanceof Node && pop.contains(ev.target)) return;
      if (ev.type === 'keydown' && (ev as KeyboardEvent).key !== 'Escape') return;
      close();
    };
    const armed = away;
    setTimeout(() => {
      if (away !== armed) return;
      addEventListener('pointerdown', armed, true);
      addEventListener('keydown', armed, true);
      addEventListener('scroll', armed, true);
    }, 0);
  };

  const copy = async (els: HTMLElement[], a: number, btn: HTMLElement) => {
    const line = `${ayahText(els)} ﴿${a}﴾\n— ${o.en} ${o.s}:${a}`;
    try {
      await navigator.clipboard.writeText(line);
      btn.innerHTML = ICONS.check + 'Copied';
    } catch {
      btn.textContent = 'Could not copy';
    }
    setTimeout(close, 900);
  };

  main.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('.ay');
    if (!el || !main.contains(el)) return;
    const sel = getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim()) return; // selecting text, not tapping
    const a = Number(el.dataset.a);
    if (a) open(a, e.clientX, e.clientY, e.detail === 0);
  });

  // a pointer over any piece of an āyah shows the whole āyah
  if (matchMedia('(hover: hover)').matches) {
    let over = 0;
    const hover = (a: number) => {
      if (a === over) return;
      if (over) toggleAll(piecesOf(main, over), 'hov', false);
      over = a;
      if (a) toggleAll(piecesOf(main, a), 'hov', true);
    };
    main.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      hover(Number((e.target as Element).closest<HTMLElement>('.ay')?.dataset.a) || 0);
    });
    main.addEventListener('pointerleave', () => hover(0));
  }
}
