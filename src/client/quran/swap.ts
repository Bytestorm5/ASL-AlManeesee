/* Moving on to another sūrah without leaving the page.

   A sūrah's page (src/pages/quran/[n].astro) is one document per sūrah, but
   it reads as one book: its strip of pages runs on into the sūrahs either
   side, and the other sūrahs' lines on its pages can be read and tapped. When
   the reader turns onto a page with none of the sūrah on it (pager.ts says
   so with 'qr:cross'), taps another sūrah's āyah, or its band, that sūrah's
   page is fetched (ahead of time, as its pages come near) and its part of
   the page (#qrMain) put in place of this one's, on the same page of the
   muṣḥaf, at the same place on the screen. The address, the title and the
   top bar follow. A tapped āyah then has its menu open, as if tapped there.

   The player (player.ts) also brings in the next sūrah this way when a
   recitation runs on. A sūrah of the other kind (recited where this one is
   not, or the other way about) is opened as a page of its own instead. */
import * as pager from './pager.ts';

/** A move to sūrah s, on page pg: turned onto, or a tap on its text (an
    āyah, at x, y on the screen, or its band). */
export interface Cross { s: number; pg: number; tap?: boolean; a?: number; x?: number; y?: number }

const docs = new Map<number, Promise<Document | null>>();
let busy = false;

/** Sūrah n's page, fetched once (and kept for a few moves). */
export function surahDoc(n: number): Promise<Document | null> {
  let p = docs.get(n);
  if (!p) {
    p = fetch(`/quran/${n}`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((html) => new DOMParser().parseFromString(html, 'text/html'))
      .catch(() => { docs.delete(n); return null; });
    docs.set(n, p);
    for (const k of docs.keys()) if (docs.size > 4 && k !== n) docs.delete(k);
  }
  return p;
}

/** Fetch sūrah n's page ahead of a move to it. */
export function prefetch(n: number): void {
  if (n >= 1 && n <= 114 && n !== Number(document.getElementById('qrMain')?.dataset.s)) void surahDoc(n);
}

/** Put sūrah n's part of the page (from its page, `doc`) in place of the one
    showing, with its address, title and name in the top bar. */
export function replaceMain(doc: Document, n: number, hash = ''): HTMLElement | null {
  const old = document.getElementById('qrMain');
  const fresh = doc.getElementById('qrMain');
  if (!old || !fresh) return null;
  const main = document.importNode(fresh, true);
  old.replaceWith(main);
  document.title = doc.title;
  history.replaceState(null, '', `/quran/${n}${hash}`);
  const root = document.querySelector<HTMLElement>('.qr');
  if (root) root.dataset.s = String(n);
  const bar = document.getElementById('qrBarT');
  if (bar) bar.textContent = doc.getElementById('qrBarT')?.textContent ?? bar.textContent;
  return main;
}

export interface CrossOptions {
  /** Whether this page plays the recitation. */
  recited: boolean;
  /** Whether a move by turning may happen now (not while the recitation plays). */
  may: () => boolean;
  /** Set up the sūrah brought in, its strip on page pg. */
  bind: (main: HTMLElement, c: Cross) => void;
}

/** Listen for moves to another sūrah, and make them. Once per page. */
export function wireCrossing(o: CrossOptions): void {
  document.addEventListener('qr:cross', (e) => {
    if (o.may()) void cross((e as CustomEvent<Cross>).detail, o);
  });
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const t = e.target as Element;
    const x = t.closest<HTMLElement>('.qr-x');
    if (!x || !t.closest('#qrMain')) return;
    const band = t.closest<HTMLElement>('a.qr-band');
    const ay = t.closest<HTMLElement>('.ax');
    if (!band && !ay) return;
    const sel = getSelection();
    if (ay && sel && !sel.isCollapsed && sel.toString().trim()) return; // selecting text, not tapping
    e.preventDefault();
    const pg = Number(pager.sheetOf(x)?.dataset.pg) || 0;
    void cross({ s: Number(x.dataset.s), pg, tap: true, a: ay ? Number(ay.dataset.a) : undefined, x: e.clientX, y: e.clientY }, o);
  });
}

async function cross(c: Cross, o: CrossOptions): Promise<void> {
  if (busy || !c.s) return;
  busy = true;
  const doc = await surahDoc(c.s);
  busy = false;
  const away = `/quran/${c.s}` + (c.a ? `#a${c.a}` : c.pg ? `#p${c.pg}` : '');
  if (!doc) { if (c.tap) location.href = away; return; } // offline: the page turned to can still be read
  if (!c.tap) {
    // still on a page of that sūrah, and still free to move
    const t = pager.crossTarget();
    if (!t || t.s !== c.s || !o.may()) return;
    c = { ...c, pg: t.pg };
  }
  if (!!doc.getElementById('qrData') !== o.recited) { location.href = away; return; }
  const top = pager.stripRect()?.top ?? 0;
  const main = replaceMain(doc, c.s);
  if (!main) return;
  o.bind(main, c);
  holdStrip(main, top);
  if (c.a) {
    main.querySelector<HTMLElement>(`#a${c.a}`)?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: c.x, clientY: c.y, detail: 1 }));
  }
}

/* The strip is kept where it was on the screen, whatever the new sūrah's
   heading above it, including as that heading settles (its save button shows
   once the device has been asked), until the reader scrolls. */
function holdStrip(main: HTMLElement, top: number): void {
  const keep = () => {
    const now = pager.stripRect()?.top ?? top;
    if (Math.abs(now - top) > 0.5) window.scrollBy(0, now - top);
  };
  keep();
  const head = main.querySelector('.qr-head');
  if (!head || !('ResizeObserver' in window)) return;
  const ro = new ResizeObserver(keep);
  ro.observe(head);
  const stop = () => {
    ro.disconnect();
    for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) removeEventListener(ev, stop, true);
  };
  for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(ev, stop, { capture: true, passive: true });
  setTimeout(stop, 3000);
}
