/* The muṣḥaf's pages, turned like a book's: right to left, a page at a time
   (two facing pages on a screen wide and tall enough), by swiping, by the
   buttons at the page's lower corners, or by the arrow keys.

   The strip of pages (.qr-text) is a horizontal scroller. Without this
   script it scrolls and snaps on its own; with it, the turning is done here,
   so it is soft: a drag follows the finger and, let go, the page settles
   with an easing that carries on from the finger's speed; a button or a key
   slides the page across, under way at once but gently and landing softly; a jump of more than a pair
   fades out and in, as does every turn when the reader prefers less motion.
   A page turned to shows from its top (a small phone may have scrolled down
   to finish the last).

   A sūrah's page holds the whole of the muṣḥaf's pages it is on, and the
   pair of facing pages either side (src/pages/quran/[n].astro): turned onto
   a page with none of the sūrah on it, the strip says so ('qr:cross'), and
   the page moves on into that sūrah (swap.ts), unless the recitation is
   playing. The pages either side are shown only once the strip has been
   turned to the sūrah, so the page never opens on them.

   This module also tells the player and the reading position which page
   shows, sizes the page to the space between the top bar and the player,
   and decides when two pages face each other.

   Large print (.qr[data-size="l"]) stacks the sūrah's own pages instead;
   then nothing here turns anything, and paged() is false. */
import { prefetch } from './swap.ts';

/** The strip's state for the sūrah on the page; rebound when another sūrah
    is brought into the page. */
let root: HTMLElement | null = null;
let strip: HTMLElement | null = null;
let sheets: HTMLElement[] = [];
let surah = 0;
let shownKey = '';
let sayTimer = 0;
let settleTimer = 0;
let wired = false;
/** A turn in progress (its frame, or -1 while fading), and the page it is going to. */
let anim = 0;
let animTo: HTMLElement | null = null;
/** A finger dragging the strip. */
let drag: {
  x0: number; y0: number; s0: number; from: HTMLElement | null;
  axis: '' | 'x' | 'y'; pts: { t: number; x: number }[];
} | null = null;

/** A turn by button, key or the recitation, in ms: the text on view fades
    out, the page turns beneath it, and the next page's text fades in. The
    page's frame stays where it is, so nothing sweeps across the eye; only a
    finger slides the pages, since they follow it. */
const FADE_OUT = 170, FADE_IN = 320;
/** What changes from one page to the next: its head, its text, its number. */
const TEXT = '.qr-run, .qr-ls, .qr-folio span';
/** The fade under way: fading out to turn, or in on the new page. */
let phase: '' | 'out' | 'in' = '';
let fading: Animation[] = [];
let pend = { user: false };

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A page let go: on at the finger's speed, slowing to rest. */
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Pages turn (rather than stack): the muṣḥaf's lines, not large print. */
export function paged(): boolean {
  return !!strip && root?.dataset.size !== 'l';
}

const spread = () => root?.dataset.spread !== undefined;
const isOwn = (sh: Element | null | undefined) => !!sh && !sh.classList.contains('qr-br');

/** The page an element is on. */
export function sheetOf(el: Element | null | undefined): HTMLElement | null {
  return el?.closest<HTMLElement>('.qr-sheet') ?? null;
}

/** The pages showing now (one, or two facing), right-hand first. */
export function shownSheets(): HTMLElement[] {
  if (!strip) return [];
  const box = strip.getBoundingClientRect();
  return sheets.filter((sh) => {
    const r = sh.getBoundingClientRect();
    return r.width > 0 && Math.min(r.right, box.right) - Math.max(r.left, box.left) > r.width / 2;
  });
}

/** Whether a page is showing. */
export function sheetShown(sheet: HTMLElement | null): boolean {
  return !!sheet && (!paged() || shownSheets().includes(sheet));
}

/** The page the reader is on: the right-hand one of a pair. */
export function currentSheet(): HTMLElement | null {
  return shownSheets()[0] ?? null;
}

/** The first of the sūrah's own āyāt on the pages showing. */
export function shownAyah(): HTMLElement | null {
  for (const sh of shownSheets()) {
    const el = sh.querySelector<HTMLElement>('.ay');
    if (el) return el;
  }
  return null;
}

/** The strip on screen. */
export function stripRect(): DOMRect | null {
  return strip?.getBoundingClientRect() ?? null;
}

/** The pages a turn stops at: every page, or with facing pages the
    right-hand (odd) ones. */
function anchors(): HTMLElement[] {
  return spread() ? sheets.filter((sh) => sh.classList.contains('odd')) : sheets;
}

/** The page a sheet is shown with at the strip's right edge: itself, or
    with facing pages its right-hand page. */
function anchorOf(sheet: HTMLElement): HTMLElement {
  if (spread() && !sheet.classList.contains('odd')) return (sheet.previousElementSibling as HTMLElement | null) ?? sheet;
  return sheet;
}

/** How far the strip is from showing a sheet at its right edge, in px. */
function offsetTo(sheet: HTMLElement): number {
  return sheet.getBoundingClientRect().right - strip!.getBoundingClientRect().right;
}

/** The turning stop nearest the strip's right edge. */
function nearest(): HTMLElement | null {
  let best: HTMLElement | null = null, d = Infinity;
  for (const a of anchors()) {
    const x = Math.abs(offsetTo(a));
    if (x < d) { d = x; best = a; }
  }
  return best;
}

function stopAnim(): void {
  if (anim > 0) cancelAnimationFrame(anim);
  anim = 0;
  animTo = null;
  if (phase === 'out') {
    fading.forEach((a) => a.cancel());
    fading = [];
    phase = '';
  }
}

function textOf(shown: HTMLElement[]): HTMLElement[] {
  return shown.flatMap((sh) => [...sh.querySelectorAll<HTMLElement>(TEXT)]);
}

/** How far the fade under way has brought the text in (1: fully shown). */
function shownBy(): number {
  if (!fading.length) return 1;
  const p = Number(fading[0]!.effect?.getComputedTiming().progress ?? 1);
  return phase === 'out' ? 1 - p : p;
}

/** Fade the new page's text in, from o (0: unseen) over what is left. */
function fadeIn(o: number): void {
  const ms = (reduce() ? FADE_IN / 2 : FADE_IN) * (1 - o);
  const ins = ms > 0 ? textOf(shownSheets()).map((e) => e.animate([{ opacity: o }, { opacity: 1 }], { duration: ms, easing: 'cubic-bezier(0, 0, .2, 1)' })) : [];
  fading = ins;
  phase = ins.length ? 'in' : '';
  const done = () => { if (fading === ins) { fading = []; phase = ''; } };
  if (ins[0]) ins[0].onfinish = done;
}

/** Slide the strip by dx (and the window by dy) over ms, then settle. */
function slide(dx: number, dy: number, ms: number, ease: (t: number) => number, to: HTMLElement, user: boolean): void {
  stopAnim();
  if (!strip) return;
  const el = strip;
  const x0 = el.scrollLeft, y0 = scrollY, t0 = performance.now();
  animTo = to;
  const frame = (now: number) => {
    const f = Math.min(1, (now - t0) / ms), e = ease(f);
    el.scrollLeft = x0 + dx * e;
    if (dy) window.scrollTo(scrollX, y0 + dy * e);
    if (f < 1) { anim = requestAnimationFrame(frame); return; }
    anim = 0;
    animTo = null;
    settled(user);
  };
  anim = requestAnimationFrame(frame);
}

/** Turn softly to a sheet: its text fades out where it is, the strip moves
    while nothing is shown, and the new page's text fades in. Pressed again
    while the text is fading out, the turn just goes on to the new page. */
function soft(sheet: HTMLElement, dy: number, user: boolean): void {
  if (!strip) return;
  // the window glides to show the whole page while the text fades
  if (dy) window.scrollTo({ top: scrollY + dy, behavior: reduce() ? 'auto' : 'smooth' });
  if (phase === 'out') {
    animTo = sheet;
    pend = { user };
    return;
  }
  const o = shownBy();
  fading.forEach((a) => a.cancel());
  stopAnim();
  const el = strip;
  animTo = sheet;
  anim = -1;
  pend = { user };
  const ms = (reduce() ? FADE_OUT / 2 : FADE_OUT) * o;
  const outs = textOf(shownSheets()).map((e) => e.animate([{ opacity: o }, { opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' }));
  fading = outs;
  phase = 'out';
  const turned = () => {
    if (phase !== 'out' || fading !== outs) return; // stopped meanwhile
    const to = animTo;
    if (to && strip === el) el.scrollLeft += offsetTo(to);
    outs.forEach((a) => a.cancel());
    anim = 0;
    animTo = null;
    fadeIn(0);
    settled(pend.user);
  };
  if (outs[0]) outs[0].onfinish = turned;
  else turned();
}

/** How far the window should move for the strip to show whole, or from
    its top when it is taller than the space it has. */
function alignBy(): number {
  if (!strip) return 0;
  const { top, bottom } = area();
  const r = strip.getBoundingClientRect();
  return r.top >= top - 1 && r.bottom <= bottom + 1 ? 0 : r.top - top;
}

/** Bring a page into the strip: its pair's right-hand page to the right edge. */
export function turnTo(sheet: HTMLElement | null, smooth: boolean): void {
  if (!strip || !sheet || !paged()) return;
  go(sheet, smooth, false);
}

function go(sheet: HTMLElement, smooth: boolean, user: boolean): void {
  const at = anchorOf(sheet);
  const by = offsetTo(at);
  const dy = user ? alignBy() : 0;
  if (Math.abs(by) < 1) {
    if (phase === 'out') { soft(at, dy, user); return; } // back where it was: fade back in
    if (anim && animTo !== at) stopAnim();
    if (dy) window.scrollTo({ top: scrollY + dy, behavior: smooth && !reduce() ? 'smooth' : 'auto' });
    if (user) settled(true);
    return;
  }
  if (!smooth || document.hidden) {
    stopAnim();
    strip!.scrollLeft += by;
    if (dy) window.scrollTo(scrollX, scrollY + dy);
    if (user) settled(true);
    return;
  }
  soft(at, dy, user);
}

/** Turn a page (or a pair) forward (+1, leftward) or back (-1). */
function step(dir: 1 | -1): void {
  const all = anchors();
  const from = animTo ?? nearest();
  const to = from ? all[all.indexOf(from) + dir] : undefined;
  if (!to) return;
  userTurned();
  go(to, true, true);
}

/** Tell the player and the reading position the reader turned the page. */
function userTurned(): void {
  document.dispatchEvent(new CustomEvent('qr:turn'));
}

/* ── a finger on the strip ── */
function onTouchStart(e: TouchEvent): void {
  if (!paged() || e.touches.length !== 1 || zoomed()) { drag = null; return; } // zoomed in, a finger moves about the page instead

  const t = e.touches[0]!;
  const from = animTo ?? nearest();
  if (anim > 0 || phase === 'out') stopAnim(); // a page still sliding is caught where it is
  drag = { x0: t.clientX, y0: t.clientY, s0: strip!.scrollLeft, from, axis: '', pts: [{ t: e.timeStamp, x: t.clientX }] };
}

function onTouchMove(e: TouchEvent): void {
  if (!drag || !strip) return;
  if (e.touches.length !== 1) { release(); return; }
  const t = e.touches[0]!;
  const dx = t.clientX - drag.x0, dy = t.clientY - drag.y0;
  if (!drag.axis) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
  }
  if (drag.axis !== 'x') return;
  if (e.cancelable) e.preventDefault(); // the page is being turned, not scrolled
  strip.scrollLeft = drag.s0 - dx;
  // at either end of the strip the page gives a little, and no more
  const over = drag.s0 - dx - strip.scrollLeft;
  strip.style.transform = Math.abs(over) > 0.5 ? `translateX(${(-over * 0.22).toFixed(1)}px)` : '';
  drag.pts.push({ t: e.timeStamp, x: t.clientX });
  if (drag.pts.length > 6) drag.pts.shift();
}

function release(): void {
  const d = drag;
  drag = null;
  if (!d || d.axis !== 'x' || !strip) return;
  if (strip.style.transform) {
    strip.animate([{ transform: strip.style.transform }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    strip.style.transform = '';
  }
  // the finger's speed as it let go, in px/ms (rightward: towards the next page)
  const last = d.pts.at(-1)!;
  const first = d.pts.find((p) => last.t - p.t <= 90) ?? d.pts[0]!;
  const v = last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
  const moved = last.x - d.x0;
  const all = anchors();
  const from = d.from && all.includes(d.from) ? d.from : nearest();
  if (!from) return;
  const w = strip.clientWidth || 1;
  let i = all.indexOf(from);
  if (v > 0.3 || (moved > w * 0.18 && v > -0.1)) i++;
  else if (v < -0.3 || (moved < -w * 0.18 && v < 0.1)) i--;
  const to = all[Math.max(0, Math.min(all.length - 1, i))]!;
  const turned = to !== from;
  if (turned) userTurned();
  const by = offsetTo(to);
  const dy = turned ? alignBy() : 0;
  if (Math.abs(by) < 1) { if (dy) window.scrollTo(scrollX, scrollY + dy); settled(turned); return; }
  const ms = reduce() ? 120 : Math.max(240, Math.min(560, (3 * Math.abs(by)) / Math.max(0.45, Math.abs(v))));
  slide(by, dy, ms, reduce() ? (t) => t : easeOut, to, turned);
}

/* ── a trackpad's sideways swipe: a page for each swipe ── */
let wheelSum = 0, wheelLocked = false, wheelQuiet = 0;
function onWheel(e: WheelEvent): void {
  if (!paged() || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
  e.preventDefault();
  wheelSum += e.deltaX;
  clearTimeout(wheelQuiet);
  wheelQuiet = window.setTimeout(() => { wheelSum = 0; wheelLocked = false; }, 220);
  if (wheelLocked || Math.abs(wheelSum) < 40) return;
  wheelLocked = true; // the rest of this swipe (and its momentum) turns nothing more
  step(wheelSum < 0 ? 1 : -1);
}

/** The space the text shows in: below the top bar, above the player. */
function area(): { top: number; bottom: number } {
  const bar = document.querySelector('.gbar')?.getBoundingClientRect().bottom ?? 0;
  const player = document.getElementById('qrPlayer');
  const pl = player && !player.hidden ? player.getBoundingClientRect().top : innerHeight;
  return { top: Math.max(0, bar), bottom: Math.min(innerHeight, pl) };
}

/** A whole page fits in that space (on a small or sideways phone it may not). */
export function pageFits(): boolean {
  if (!strip || !paged()) return false;
  const { top, bottom } = area();
  return strip.getBoundingClientRect().height <= bottom - top + 1;
}

/** Pinch-zoomed in: the screen shows part of the page, magnified. */
function zoomed(): boolean {
  return (window.visualViewport?.scale ?? 1) > 1.01;
}

/** While the reader has pinched in (html.qr-zoomed, quran.css), a finger
    moves about the magnified page, any way, rather than turning it, and the
    page no longer holds still; pinched back out, both come back. */
function noteZoom(): void {
  const z = zoomed();
  const html = document.documentElement;
  if (z === html.classList.contains('qr-zoomed')) return;
  html.classList.toggle('qr-zoomed', z);
  if (z) release();
}

/** Hold the muṣḥaf still (html.qr-still, quran.css) while a whole page fits
    between the ribbons: nothing above or below it, and nothing scrolls. A
    page taller than the space, or large print, scrolls as a page does. */
function hold(): void {
  const still = paged() && pageFits();
  const html = document.documentElement;
  if (still === html.classList.contains('qr-still')) return;
  html.classList.toggle('qr-still', still);
  if (still) window.scrollTo(0, 0);
}

/** Bring the strip of pages wholly into view, if it is not; a page taller
    than the space shows from its top, as a turned page is read. */
export function alignPages(smooth: boolean): void {
  const by = alignBy();
  if (by) window.scrollTo({ top: scrollY + by, behavior: smooth && !reduce() ? 'smooth' : 'auto' });
}

/** Measure the top bar and the player for the page's size, and decide on
    facing pages: when the screen is wide for its height, and tall enough
    that a page is not cramped (never a phone, upright or sideways), two
    pages fit side by side at the size one would have. */
function layout(): void {
  if (!root || !strip) return;
  const bar = document.querySelector<HTMLElement>('.gbar');
  const player = document.getElementById('qrPlayer');
  const top = bar?.offsetHeight ?? 0;
  const bot = player && !player.hidden ? player.offsetHeight : 0;
  root.style.setProperty('--qr-top', top + 'px');
  root.style.setProperty('--qr-bot', bot + 'px');
  const w = strip.parentElement!.clientWidth;
  const h = innerHeight - top - bot;
  const two = paged() && w >= 900 && h >= 400 && w / Math.max(1, h) >= 1.2;
  if (two !== spread()) {
    const keep = currentSheet();
    root.toggleAttribute('data-spread', two);
    stopAnim();
    if (keep) turnTo(keep, false);
  }
  refit();
  hold();
}

/** Note the pages showing (telling the player, which may offer to go back
    to the āyah); say them, for a screen reader, once the strip settles. */
function noteShown(): void {
  const shown = shownSheets();
  const pg = Number(shown[0]?.dataset.pg) || 0;
  const turns = strip?.parentElement?.querySelectorAll<HTMLButtonElement>('.qr-turn');
  turns?.forEach((b) => {
    const fwd = b.dataset.turn === '1';
    b.disabled = fwd ? shown.at(-1) === sheets.at(-1) : shown[0] === sheets[0];
  });
  const key = shown.map((s) => s.dataset.pg).join(' ');
  if (key === shownKey) return;
  shownKey = key;
  document.dispatchEvent(new CustomEvent('qr:page', { detail: { pg } }));
  clearTimeout(sayTimer);
  sayTimer = window.setTimeout(() => {
    const say = document.getElementById('qrPageSay');
    if (say) say.textContent = shown.length > 1 ? `Pages ${shown.map((s) => s.dataset.pg).join(' and ')}` : `Page ${pg}`;
  }, 400);
}

/** Where the page should move on to, if the pages showing hold none of the
    sūrah: the sūrah at the top of the right-hand page. */
export function crossTarget(): { s: number; pg: number } | null {
  if (!paged()) return null;
  const shown = shownSheets();
  if (!shown.length || shown.some(isOwn)) return null;
  const s = Number(shown[0]!.dataset.ss?.split(' ')[0]);
  return s && s !== surah ? { s, pg: Number(shown[0]!.dataset.pg) } : null;
}

/** A turn has come to rest: note the pages; after the reader's own turn,
    fetch the sūrah either side when its pages are near, and move on into
    it when they are showing. */
function settled(user: boolean): void {
  noteShown();
  if (!user) return;
  const shown = shownSheets();
  const i0 = sheets.indexOf(shown[0]!), i1 = sheets.indexOf(shown.at(-1)!);
  for (const sh of [sheets[i1 + 1], sheets[i1 + 2], sheets[i0 - 1], sheets[i0 - 2]]) {
    if (sh && !isOwn(sh)) prefetch(Number(sh.dataset.ss?.split(' ')[0]));
  }
  const t = crossTarget();
  if (t) document.dispatchEvent(new CustomEvent('qr:cross', { detail: t }));
}

/** Ask again whether the page should move on (the recitation was paused on
    a page of another sūrah). */
export function recheck(): void {
  if (!anim && !drag) settled(true);
}

/* A scroll that is not a turn (the browser's find, or bringing a focused
   link into view) is brought to rest on a page. */
let notePending = 0;
function onScroll(): void {
  if (!notePending) notePending = requestAnimationFrame(() => { notePending = 0; noteShown(); });
  if (anim || drag) return;
  clearTimeout(settleTimer);
  settleTimer = window.setTimeout(() => {
    if (anim || drag || !paged()) return;
    const a = nearest();
    if (a && Math.abs(offsetTo(a)) >= 1) go(a, true, false);
  }, 200);
}

/* A browser may set the typeface a little wider than the browser its lines
   were measured in (tools/quran-text/line-widths.ts); a line that comes out
   wider than its page is made that much smaller, so none runs over. Done
   once the typeface has loaded, and only for the muṣḥaf's lines; again
   whenever the pages change size (refit, below). A line not on view (width
   0) is left as it is. */
async function fitLines(text: HTMLElement): Promise<void> {
  try {
    await document.fonts.load('20px "KFGQPC Hafs"');
  } catch { /* measured as it stands */ }
  if (!document.fonts.check('20px "KFGQPC Hafs"') || !paged() || !text.isConnected) return;
  const lines = [...text.querySelectorAll<HTMLElement>('.ln')];
  const range = document.createRange();
  const over = lines.map((ln) => {
    range.selectNodeContents(ln);
    const w = ln.getBoundingClientRect().width;
    return w > 0 ? range.getBoundingClientRect().width / w : 0;
  });
  lines.forEach((ln, i) => {
    if (over[i]! <= 1.001) return;
    const s = Number(ln.style.getPropertyValue('--s')) || 1;
    ln.style.setProperty('--s', (s / over[i]! * 0.998).toFixed(4));
  });
  text.dataset.fit = '';
}

/* A line set to fit at one size need not fit at another: where a browser
   places glyphs on whole pixels, a line's width does not scale exactly with
   its size. So the lines are measured again (only ever made smaller, never
   larger) whenever the pages change size or a font finishes loading. */
let refitFrame = 0;
function refit(): void {
  if (refitFrame || !strip) return;
  refitFrame = requestAnimationFrame(() => {
    refitFrame = 0;
    if (strip && paged() && strip.dataset.fit !== undefined) void fitLines(strip);
    hold();
  });
}

function onKey(e: KeyboardEvent): void {
  if (!paged() || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const t = e.target as HTMLElement | null;
  if (t?.closest('input, textarea, select, [contenteditable], .qr-pop, .qo-ov, .qb-pop, .qg-ov')) return;
  e.preventDefault();
  step(e.key === 'ArrowLeft' ? 1 : -1); // right to left, as the buttons: ← on (the next page is to the left), → back
}

/** Set up the strip of pages in the sūrah's part of the page, showing page
    `pg` if given (the page another sūrah was left on), else the page the
    address names, else the sūrah's first page. */
export function bind(qr: HTMLElement, main: HTMLElement, pg?: number): void {
  stopAnim();
  drag = null;
  root = qr;
  surah = Number(main.dataset.s) || 0;
  strip = main.querySelector<HTMLElement>('.qr-text');
  sheets = strip ? [...strip.querySelectorAll<HTMLElement>('.qr-sheet')] : [];
  shownKey = '';
  if (!strip) return;
  strip.addEventListener('scroll', onScroll, { passive: true });
  strip.addEventListener('touchstart', onTouchStart, { passive: true });
  strip.addEventListener('touchmove', onTouchMove, { passive: false });
  strip.addEventListener('touchend', release, { passive: true });
  strip.addEventListener('touchcancel', release, { passive: true });
  strip.addEventListener('wheel', onWheel, { passive: false });
  strip.parentElement!.querySelectorAll<HTMLButtonElement>('.qr-turn').forEach((b) => {
    b.addEventListener('click', () => step(b.dataset.turn === '1' ? 1 : -1));
  });
  strip.toggleAttribute('data-turned', true); // the pages either side show, and turning is done here
  layout();
  const at = pg ? sheets.find((sh) => sh.dataset.pg === String(pg)) : undefined;
  if (at) turnTo(at, false);
  else if (!holdAddressedPage()) turnTo(sheets.find(isOwn) ?? null, false);
  if (phase === 'in') { // turned on into this sūrah: its page goes on fading in
    const o = shownBy();
    fading.forEach((x) => x.cancel());
    fadeIn(o);
  }
  noteShown();
  if (paged()) void fitLines(strip);
  if (!wired) {
    wired = true;
    addEventListener('keydown', onKey);
    addEventListener('hashchange', () => { const sh = addressedSheet(); if (sh && paged()) { userTurned(); go(sh, true, true); } });
    let t = 0;
    addEventListener('resize', () => { clearTimeout(t); t = window.setTimeout(layout, 120); });
    const ro = 'ResizeObserver' in window ? new ResizeObserver(() => layout()) : null;
    const bar = document.querySelector('.gbar');
    const player = document.getElementById('qrPlayer');
    if (bar) ro?.observe(bar);
    if (player) ro?.observe(player);
    document.fonts?.addEventListener?.('loadingdone', refit);
    window.visualViewport?.addEventListener('resize', noteZoom);
    noteZoom();
  }
}

/** Turn to page pg, as the reader's own turn, if it is one of the sūrah's
    (in large print, scroll to it); false if it is not on this sūrah's page. */
export function showPage(pg: number): boolean {
  const sh = sheets.find((x) => x.dataset.pg === String(pg));
  if (!sh || !isOwn(sh)) return false;
  userTurned();
  if (paged()) go(sh, true, true);
  else window.scrollTo({ top: scrollY + sh.getBoundingClientRect().top - area().top - 8, behavior: reduce() ? 'auto' : 'smooth' });
  return true;
}

/** The page an address names: an āyah, a juzʾ or a page (#a61, #juz4, #p106). */
export function addressedSheet(): HTMLElement | null {
  const m = /^#(?:(?:a|juz)\d+|p(\d+))$/.exec(location.hash);
  if (!m) return null;
  if (m[1]) return sheets.find((sh) => sh.dataset.pg === m[1]) ?? null;
  return sheetOf(document.getElementById(location.hash.slice(1)));
}

/* An address opened or followed within the page opens the page it names.
   The browser's own jump to the address scrolls the strip only until the
   āyah shows, which with facing pages can leave it on the left of the pair
   before; so the page is turned to again as the page finishes loading,
   until the reader does anything. */
function holdAddressedPage(): boolean {
  const sheet = addressedSheet();
  if (!sheet) return false;
  let held = true;
  const letGo = () => { held = false; };
  for (const ev of ['pointerdown', 'wheel', 'touchstart', 'keydown']) addEventListener(ev, letGo, { once: true, passive: true });
  document.addEventListener('qr:turn', letGo, { once: true });
  const again = () => {
    if (!held || !paged() || !sheet.isConnected) return;
    turnTo(sheet, false);
    if (pageFits()) alignPages(false);
  };
  again();
  requestAnimationFrame(again);
  if (document.readyState !== 'complete') addEventListener('load', () => { again(); setTimeout(again, 150); }, { once: true });
  void document.fonts?.ready.then(again);
  setTimeout(letGo, 4000);
  return true;
}

/** After the text size changes: re-decide facing pages, fit the lines. */
export function resized(): void {
  layout();
  if (strip && paged()) void fitLines(strip);
  noteShown();
}
