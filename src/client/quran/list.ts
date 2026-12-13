/* The Qurʾān page (src/pages/quran.astro): "continue listening" from where
   the reader left off, and a switch between two lists, one at a time: the
   sūrahs, with a search box (by number or name, in English or Arabic, with or
   without its vowels), where each was left off and whether it is saved for
   offline; and the reader's bookmarks. */
import { esc } from '../page.ts';
import { bookmarkHref, getBookmarks, getLast, getPositions, lastHref, removeBookmark } from './store.ts';
import { savedSet } from './offline.ts';
import { BOOKMARKS_CHANGED } from './store.ts';
import { wireBookmarkMenu } from './bookmark-menu.ts';

/** Lower case, without diacritics or vowel marks, so "baqara" finds al-Baqarah and بقره finds البَقَرَة. */
export function fold(s: string): string {
  return s.normalize('NFD')
    .replace(/[̀-ًͯ-ٰٟۖ-ۭـʿʾ'’‘-]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .toLowerCase().replace(/^(al|al-|ال)\s*/, '').replace(/\s+/g, ' ').trim();
}

export function init(): void {
  const list = document.querySelector<HTMLElement>('.qi-list');
  if (!list) return;
  const rows = [...list.querySelectorAll<HTMLElement>('.qi-row')];

  // continue listening
  const cont = document.getElementById('qiCont');
  const last = getLast();
  if (cont && last) {
    const row = rows.find((r) => r.dataset.n === String(last.s));
    const name = row?.dataset.en;
    if (name) {
      cont.innerHTML = `<a class="qr-btn" href="${lastHref(last)}">`
        + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>'
        + `<span>Continue: ${esc(name)}, āyah ${last.a}</span></a>`;
      cont.hidden = false;
    }
  }

  // where the reader stopped in each sūrah
  const pos = getPositions();
  for (const r of rows) {
    const p = pos[r.dataset.n || ''];
    const at = r.querySelector<HTMLElement>('.qi-at');
    if (p && at) { at.textContent = ` · stopped at āyah ${p.a}`; at.hidden = false; }
  }

  wireTabs();
  drawBookmarks();
  wireBookmarkMenu();
  document.addEventListener(BOOKMARKS_CHANGED, drawBookmarks);

  // saved for offline
  void savedSet().then((have) => {
    for (const r of rows) {
      const src = r.dataset.src;
      if (src && have.has(new URL(src, location.href).href)) r.querySelector('.qi-saved')?.removeAttribute('hidden');
    }
  });

  // search
  const input = document.getElementById('qiFind') as HTMLInputElement | null;
  const none = document.getElementById('qiNone');
  const heads = [...list.querySelectorAll<HTMLElement>('.qi-juz')];
  const keys = rows.map((r) => ({ n: r.dataset.n || '', en: fold(r.dataset.en || ''), ar: fold(r.dataset.ar || ''), mean: fold(r.dataset.mean || '') }));
  input?.addEventListener('input', () => {
    const q = fold(input.value);
    let shown = 0;
    rows.forEach((r, i) => {
      const { n, en, ar, mean } = keys[i]!;
      const hit = !q || (/^\d+$/.test(q) ? n.startsWith(q) : en.includes(q) || ar.includes(q) || mean.includes(q));
      r.hidden = !hit;
      if (hit) shown++;
    });
    // a juzʾ heading shows only with a sūrah under it, and not at all while searching
    for (const h of heads) h.hidden = !!q;
    if (none) none.hidden = shown > 0;
  });
}

/* The switch: Sūrahs or Bookmarks, one list at a time. /quran#bookmarks opens on the bookmarks. */
function wireTabs(): void {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('.qi-tabs [role="tab"]')];
  const show = (name: string, focus = false) => {
    for (const t of tabs) {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
      const panel = document.getElementById(t.getAttribute('aria-controls') || '');
      if (panel) panel.hidden = !on;
    }
  };
  for (const t of tabs) t.addEventListener('click', () => show(t.dataset.tab || 'surahs'));
  document.querySelector('.qi-tabs')?.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight') return;
    e.preventDefault();
    const at = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    show(tabs[(at + 1) % tabs.length]!.dataset.tab || 'surahs', true);
  });
  if (location.hash === '#bookmarks') show('marks');
}

function drawBookmarks(): void {
  const list = document.getElementById('qiMarkList');
  const none = document.getElementById('qiMarksNone');
  const count = document.getElementById('qiMarkCount');
  if (!list) return;
  const marks = getBookmarks();
  if (count) { count.textContent = String(marks.length); count.hidden = !marks.length; }
  if (none) none.hidden = marks.length > 0;
  list.innerHTML = marks.map((b) =>
    `<li class="qi-mark"><a href="${bookmarkHref(b)}">`
    + `<span class="qi-n">${b.a}</span>`
    + `<span class="qi-t"><span class="qi-en">${esc(b.en)} · āyah ${b.a}</span>`
    + `<span class="qi-snip" lang="ar" dir="rtl">${esc(b.text)}</span></span></a>`
    + `<button type="button" class="qi-unmark" data-s="${b.s}" data-a="${b.a}" aria-label="Remove the bookmark of ${esc(b.en)} ${b.s}:${b.a}">`
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></li>').join('');
  list.querySelectorAll<HTMLButtonElement>('.qi-unmark').forEach((btn) => btn.addEventListener('click', () => {
    removeBookmark(Number(btn.dataset.s), Number(btn.dataset.a));
    document.getElementById('qiTabMarks')?.focus();
  }));
}
