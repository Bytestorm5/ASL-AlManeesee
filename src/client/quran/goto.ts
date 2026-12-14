/* "Go to": a sūrah, an āyah, a juzʾ or a page of the muṣḥaf, from the
   Qurʾān's list or any sūrah's page: the magnifier in the top bar, or
   Ctrl K (⌘ K on a Mac). One list at a time behind a switch, as everywhere
   on the site: the sūrahs; the sūrahs beside the āyāt of the one picked; the
   thirty juzʾ; the 604 pages, each with where it begins. The box above the
   list narrows it, and "2:255" (or "2 255") goes straight to that āyah from
   any of them.

   Its data rides in the page (src/components/QuranGoto.astro). A place in
   the sūrah on the page is gone to in place (the player cues an āyah, the
   pages turn to a page); anywhere else opens that sūrah's page there. */
import { esc } from '../page.ts';
import { fold } from './fold.ts';

interface Data {
  /** Each sūrah: [English name, Arabic name, meaning, āyāt]. */
  s: [string, string, string, number][];
  /** Where each page begins, flat: [sūrah, āyah, sūrah, āyah, …]. */
  p: number[];
  /** Where each juzʾ begins, flat as the pages. */
  j: number[];
}

export interface GotoOptions {
  /** The sūrah on the page, if any. */
  current?: () => number;
  /** Go to āyah a of the sūrah on the page. */
  goAyah?: (a: number) => void;
  /** Turn to page pg, if it is one of the sūrah on the page's; false if not. */
  goPage?: (pg: number) => boolean;
}

type Tab = 'surah' | 'ayah' | 'juz' | 'page';
const TABS: [Tab, string, string][] = [
  ['surah', 'Sūrah', 'A sūrah’s name or number, or 2:255'],
  ['ayah', 'Āyah', 'A sūrah, then its āyah, or 2:255'],
  ['juz', 'Juzʾ', 'A juzʾ, 1 to 30'],
  ['page', 'Page', 'A page of the muṣḥaf, 1 to 604'],
];

const ICON_GO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

let data: Data | null = null;
function load(): Data | null {
  if (data) return data;
  try { data = JSON.parse(document.getElementById('qgData')?.textContent || 'null') as Data | null; } catch { data = null; }
  return data;
}

/** The page āyah a of sūrah s is on. */
function pageOf(d: Data, s: number, a: number): number {
  let lo = 0, hi = d.p.length / 2 - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const ps = d.p[mid * 2]!, pa = d.p[mid * 2 + 1]!;
    if (ps < s || (ps === s && pa <= a)) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
}

/** "2:255", "2 255", "2.255": a sūrah and an āyah in it. */
function ayahRef(d: Data, q: string): { s: number; a: number } | null {
  const m = /^\s*(\d{1,3})\s*[:.\s/]\s*(\d{1,3})\s*$/.exec(q);
  if (!m) return null;
  const s = +m[1]!, a = +m[2]!;
  const row = d.s[s - 1];
  return row && a >= 1 && a <= row[3] ? { s, a } : null;
}

const ayahHref = (s: number, a: number) => `/quran/${s}#a${a}`;
const pageHref = (d: Data, pg: number) => `/quran/${d.p[(pg - 1) * 2]}#p${pg}`;

export function wireGoto(o: GotoOptions = {}): void {
  const btns = [...document.querySelectorAll<HTMLElement>('[data-goto]')];
  let ov: HTMLElement | null = null;
  let opener: HTMLElement | null = null;
  let tab: Tab = 'surah';
  let picked = 0; // the sūrah whose āyāt show, on the Āyah tab

  const close = () => {
    if (!ov) return;
    ov.remove();
    ov = null;
    removeEventListener('keydown', onDocKey, true);
    btns.forEach((b) => b.setAttribute('aria-expanded', 'false'));
    opener?.focus({ preventScroll: true });
  };

  /** Go where a row (or the box's 2:255) points. */
  const go = (s: number, a: number, pg: number, href: string) => {
    const here = o.current?.() ?? 0;
    if (pg && o.goPage?.(pg)) { close(); return; }
    if (s === here && a && o.goAyah) { close(); o.goAyah(a); return; }
    close();
    location.href = href;
  };

  const open = (from: HTMLElement | null, byKeyboard: boolean) => {
    const d = load();
    if (!d || ov) return;
    opener = from ?? (document.activeElement as HTMLElement | null);
    picked = o.current?.() || picked || 1;
    ov = document.createElement('div');
    ov.className = 'qg-ov';
    ov.innerHTML = `<section class="qg" role="dialog" aria-modal="true" aria-labelledby="qgT">
      <div class="qg-head"><h2 id="qgT">Go to</h2><kbd class="qg-kbd" aria-hidden="true">${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
        <button type="button" class="qg-x" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <div class="qg-tabs" role="tablist" aria-label="Go to">${TABS.map(([k, label]) =>
        `<button type="button" role="tab" id="qgTab-${k}" aria-controls="qgBody" data-tab="${k}">${label}</button>`).join('')}</div>
      <input class="qg-in" type="search" autocomplete="off" spellcheck="false" enterkeyhint="go" aria-controls="qgBody">
      <div class="qg-body" id="qgBody" role="tabpanel"></div>
    </section>`;
    document.body.appendChild(ov);
    btns.forEach((b) => b.setAttribute('aria-expanded', 'true'));
    const input = ov.querySelector<HTMLInputElement>('.qg-in')!;
    const body = ov.querySelector<HTMLElement>('.qg-body')!;

    const draw = () => {
      const q = input.value;
      const f = fold(q);
      const num = /^\d+$/.test(q.trim()) ? q.trim() : '';
      const ref = ayahRef(d, q);
      let html = ref
        ? row('direct', `<b>${esc(d.s[ref.s - 1]![0])} ${ref.s}:${ref.a}</b>`, `Go to this āyah · page ${pageOf(d, ref.s, ref.a)}`, ayahHref(ref.s, ref.a), ref.s, ref.a, 0, String(ref.s))
        : '';
      if (tab === 'surah' || tab === 'ayah') {
        const rows = d.s.map((x, i) => ({ x, n: i + 1 })).filter(({ x, n }) => ref ? n === ref.s
          : !f || (num ? String(n).startsWith(num) : fold(x[0]).includes(f) || fold(x[1]).includes(f) || fold(x[2]).includes(f)));
        if (tab === 'ayah' && rows.length && !rows.some((r) => r.n === picked)) picked = rows[0]!.n;
        const list = rows.map(({ x, n }) => row(tab === 'ayah' && n === picked ? 'here' : '', `${esc(x[0])}${x[2] !== x[0] ? ` <i>${esc(x[2])}</i>` : ''}`,
          `${x[3]} āyāt · page ${pageOf(d, n, 1)}`, `/quran/${n}`, n, tab === 'ayah' ? 0 : 1, 0, String(n), x[1])).join('');
        if (tab === 'surah') html += list || none('No sūrah by that name or number.');
        else {
          const ayat = d.s[picked - 1]![3];
          html = (ref ? `<ul class="qg-list">${html}</ul>` : '') + `<div class="qg-two"><ul class="qg-list qg-ss" aria-label="Sūrahs">${list || none('No sūrah by that name.')}</ul>`
            + `<div class="qg-aa" aria-label="Āyāt of ${esc(d.s[picked - 1]![0])}"><div class="qg-aa-h">${esc(d.s[picked - 1]![0])}</div>`
            + `<div class="qg-grid">${Array.from({ length: ayat }, (_, i) => `<a href="${ayahHref(picked, i + 1)}" data-s="${picked}" data-a="${i + 1}"${ref && ref.a === i + 1 ? ' class="here"' : ''}>${i + 1}</a>`).join('')}</div></div></div>`;
          body.innerHTML = html;
          body.querySelector('.qg-grid a.here')?.scrollIntoView({ block: 'nearest' });
          return;
        }
      } else if (tab === 'juz') {
        for (let k = 1; k <= 30; k++) {
          if (num && !String(k).startsWith(num)) continue;
          const s = d.j[(k - 1) * 2]!, a = d.j[(k - 1) * 2 + 1]!;
          html += row('', `Juzʾ ${k}`, `${esc(d.s[s - 1]![0])} ${s}:${a} · page ${pageOf(d, s, a)}`, ayahHref(s, a), s, a, 0, String(k));
        }
        if (!html) html = none('There are thirty juzʾ: 1 to 30.');
      } else {
        const pages = d.p.length / 2;
        for (let pg = 1; pg <= pages; pg++) {
          if (num && !String(pg).startsWith(num)) continue;
          const s = d.p[(pg - 1) * 2]!, a = d.p[(pg - 1) * 2 + 1]!;
          html += row('', `Page ${pg}`, `${esc(d.s[s - 1]![0])} ${s}:${a}`, pageHref(d, pg), s, 0, pg, String(pg));
        }
        if (!html) html = none(`The muṣḥaf has ${pages} pages.`);
      }
      body.innerHTML = `<ul class="qg-list">${html}</ul>`;
    };
    const none = (t: string) => `<li class="qg-none">${t}</li>`;
    function row(cls: string, title: string, sub: string, href: string, s: number, a: number, pg: number, n: string, ar = ''): string {
      return `<li><a class="qg-row${cls ? ' ' + cls : ''}" href="${href}" data-s="${s}" data-a="${a}" data-pg="${pg}">`
        + `<span class="qg-n">${cls === 'direct' ? ICON_GO : esc(n)}</span><span class="qg-t"><span class="qg-tt">${title}</span><span class="qg-sub">${sub}</span></span>`
        + (ar ? `<span class="qg-ar" lang="ar" dir="rtl">${esc(ar)}</span>` : '') + '</a></li>';
    }

    const setTab = (k: Tab, focus = false) => {
      tab = k;
      for (const b of ov!.querySelectorAll<HTMLButtonElement>('.qg-tabs [role="tab"]')) {
        const on = b.dataset.tab === k;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      }
      body.setAttribute('aria-labelledby', `qgTab-${k}`);
      const t = TABS.find(([x]) => x === k)!;
      input.placeholder = t[2];
      input.setAttribute('aria-label', t[2]);
      input.inputMode = k === 'juz' || k === 'page' ? 'numeric' : 'text';
      draw();
      body.scrollTop = 0;
    };

    ov.addEventListener('click', (e) => {
      const t = e.target as Element;
      if (t === ov || t.closest('.qg-x')) { close(); return; }
      const tb = t.closest<HTMLButtonElement>('.qg-tabs [role="tab"]');
      if (tb) { setTab(tb.dataset.tab as Tab); input.focus(); return; }
      const a = t.closest<HTMLAnchorElement>('a[data-s]');
      if (!a || (e as MouseEvent).metaKey || (e as MouseEvent).ctrlKey || (e as MouseEvent).shiftKey) return;
      const s = Number(a.dataset.s), ay = Number(a.dataset.a), pg = Number(a.dataset.pg) || 0;
      // on the Āyah tab a sūrah is picked, and its āyāt shown, rather than gone to
      if (tab === 'ayah' && !ay && !pg) { e.preventDefault(); picked = s; draw(); body.querySelector<HTMLElement>(`.qg-ss a[data-s="${s}"]`)?.focus(); return; }
      e.preventDefault();
      go(s, ay, pg, a.href);
    });
    ov.querySelector('.qg-tabs')!.addEventListener('keydown', (e) => {
      const k = (e as KeyboardEvent).key;
      if (k !== 'ArrowLeft' && k !== 'ArrowRight') return;
      e.preventDefault();
      const i = TABS.findIndex(([x]) => x === tab);
      setTab(TABS[(i + (k === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]![0], true);
    });
    input.addEventListener('input', () => { draw(); body.scrollTop = 0; });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = body.querySelector<HTMLAnchorElement>(tab === 'ayah' && !ayahRef(d, input.value) ? '.qg-grid a.here, .qg-grid a' : 'a[data-s]');
        first?.click();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        body.querySelector<HTMLElement>('a')?.focus();
      }
    });
    // up and down the list (and across the āyāt) by the arrow keys
    body.addEventListener('keydown', (e) => {
      const cur = e.target as HTMLElement;
      if (!(cur instanceof HTMLAnchorElement)) return;
      const grid = cur.closest('.qg-grid');
      const links = [...(grid ?? cur.closest('ul') ?? body).querySelectorAll<HTMLAnchorElement>('a')];
      const i = links.indexOf(cur as HTMLAnchorElement);
      const across = grid ? Math.max(1, Math.round(grid.clientWidth / Math.max(1, cur.offsetWidth))) : 1;
      let to = -1;
      if (e.key === 'ArrowDown') to = i + across;
      else if (e.key === 'ArrowUp') to = i - across;
      else if (grid && e.key === 'ArrowRight') to = i - 1;
      else if (grid && e.key === 'ArrowLeft') to = i + 1;
      else return;
      e.preventDefault();
      if (to < 0 && !grid) { input.focus(); return; }
      links[Math.max(0, Math.min(links.length - 1, to))]?.focus();
    });
    addEventListener('keydown', onDocKey, true);
    setTab(tab);
    input.focus({ preventScroll: true });
    if (!byKeyboard && matchMedia('(pointer: coarse)').matches) input.blur(); // a phone: the list, not the keyboard, first
  };

  /** Escape closes; Tab stays within the dialog. */
  function onDocKey(e: KeyboardEvent): void {
    if (!ov) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...ov.querySelectorAll<HTMLElement>('button, input, a[href]')].filter((x) => x.offsetParent !== null && x.tabIndex >= 0);
    if (!f.length) return;
    const first = f[0]!, last = f.at(-1)!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  for (const b of btns) {
    b.addEventListener('click', (e) => {
      const want = b.dataset.goto as Tab | '';
      if (want) tab = want;
      if (ov) close(); else open(b, (e as MouseEvent).detail === 0);
    });
  }
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (ov) close(); else open(btns[0] ?? null, true);
  });
}
