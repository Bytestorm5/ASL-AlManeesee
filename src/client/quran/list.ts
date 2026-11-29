/* The list of sūrahs (src/pages/quran.astro): "continue listening" from
   where the reader left off, a search box (by number or name, in English or
   Arabic, with or without its vowels), and a mark on the sūrahs saved for
   offline. */
import { esc } from '../page.ts';
import { getLast, lastHref } from './store.ts';
import { savedSet } from './offline.ts';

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
