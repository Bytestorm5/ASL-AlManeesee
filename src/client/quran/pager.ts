/* The muṣḥaf's pages, turned like a book's: right to left, a page at a time
   (two facing pages on a wide screen), by swiping, by the buttons at the
   page's lower corners, or by the arrow keys. The strip of pages is a
   horizontal scroller with snapping (src/styles/quran.css), so a swipe is
   the browser's own; this module turns it from buttons and keys, tells the
   player and the reading position which page shows, sizes the page to the
   space between the top bar and the player, and decides when two pages fit
   side by side.

   Large print (.qr[data-size="l"]) stacks the pages instead; then nothing
   here turns anything, and paged() is false. */

/** The strip's state for the sūrah on the page; rebound when the player
    brings the next sūrah into the page. */
let root: HTMLElement | null = null;
let strip: HTMLElement | null = null;
let sheets: HTMLElement[] = [];
let shownKey = '';
let sayTimer = 0;
let wired = false;
/** When the reader last swiped the strip (or scrolled it sideways), whether
    a finger is on it, and whether a page turned under that finger. */
let gestureAt = 0;
let touching = false;
let turnedUnder = false;
let keyAtTouch = '';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Pages turn (rather than stack): the muṣḥaf's lines, not large print. */
export function paged(): boolean {
  return !!strip && root?.dataset.size !== 'l';
}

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
    return Math.min(r.right, box.right) - Math.max(r.left, box.left) > r.width / 2;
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

/** The strip on screen. */
export function stripRect(): DOMRect | null {
  return strip?.getBoundingClientRect() ?? null;
}

/** Bring a page into the strip: its pair's right-hand page to the right edge. */
export function turnTo(sheet: HTMLElement | null, smooth: boolean): void {
  if (!strip || !sheet || !paged()) return;
  let at: Element = sheet;
  if (root?.dataset.spread !== undefined && !sheet.classList.contains('odd')) at = sheet.previousElementSibling ?? sheet; // its facing (odd) page, or the gap
  const by = at.getBoundingClientRect().right - strip.getBoundingClientRect().right;
  if (Math.abs(by) < 1) return;
  strip.scrollBy({ left: by, behavior: smooth && !reduce() && !document.hidden ? 'smooth' : 'auto' });
}

/** Turn a page (or a pair) forward (+1, leftward) or back (-1). */
function step(dir: 1 | -1): void {
  const shown = shownSheets();
  if (!shown.length) return;
  const i = dir > 0 ? sheets.indexOf(shown.at(-1)!) + 1 : sheets.indexOf(shown[0]!) - 1;
  const to = sheets[i];
  if (!to) return;
  turnTo(to, true);
  userTurned();
  alignPages(true);
}

/** Tell the player and the reading position the reader turned the page. */
function userTurned(): void {
  document.dispatchEvent(new CustomEvent('qr:turn'));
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

/** Bring the strip of pages wholly into view, if it is not; a page taller
    than the space shows from its top, as a turned page is read. */
export function alignPages(smooth: boolean): void {
  if (!strip) return;
  const { top, bottom } = area();
  const r = strip.getBoundingClientRect();
  if (r.top >= top - 1 && r.bottom <= bottom + 1) return;
  window.scrollTo({ top: scrollY + r.top - top, behavior: smooth && !reduce() ? 'smooth' : 'auto' });
}

/** Measure the top bar and the player for the page's size, and decide on
    facing pages: when the screen is wide for its height, two pages fit
    side by side at the size one would have. */
function layout(): void {
  if (!root || !strip) return;
  const bar = document.querySelector<HTMLElement>('.gbar');
  const player = document.getElementById('qrPlayer');
  const top = bar?.offsetHeight ?? 0;
  const bot = player && !player.hidden ? player.offsetHeight : 0;
  root.style.setProperty('--qr-top', top + 'px');
  root.style.setProperty('--qr-bot', bot + 'px');
  const w = strip.parentElement!.clientWidth;
  const spread = paged() && w >= 900 && w / Math.max(1, innerHeight - top - bot) >= 1.2;
  if (spread !== (root.dataset.spread !== undefined)) {
    const keep = currentSheet();
    root.toggleAttribute('data-spread', spread);
    turnTo(keep, false);
  }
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
  // a page the reader swiped to shows from its top (on a small phone they may
  // have scrolled down to finish the last one), once the finger lifts
  if (performance.now() - gestureAt < 1500) {
    if (touching) turnedUnder = true;
    else alignPages(true);
  }
  clearTimeout(sayTimer);
  sayTimer = window.setTimeout(() => {
    const say = document.getElementById('qrPageSay');
    if (say) say.textContent = shown.length > 1 ? `Pages ${shown.map((s) => s.dataset.pg).join(' and ')}` : `Page ${pg}`;
  }, 400);
}

/* A browser may set the typeface a little wider than the browser its lines
   were measured in (tools/quran-text/line-widths.ts); a line that comes out
   wider than its page is made that much smaller, so none runs over. Done
   once the typeface has loaded, and only for the muṣḥaf's lines. */
async function fitLines(text: HTMLElement): Promise<void> {
  if (text.dataset.fit !== undefined) return;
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

function onKey(e: KeyboardEvent): void {
  if (!paged() || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const t = e.target as HTMLElement | null;
  if (t?.closest('input, textarea, select, [contenteditable], .qr-pop, .qo-ov, .qb-pop')) return;
  e.preventDefault();
  step(e.key === 'ArrowLeft' ? 1 : -1); // the next page is to the left
}

/** Set up the strip of pages in the sūrah's part of the page. */
export function bind(qr: HTMLElement, main: HTMLElement): void {
  root = qr;
  strip = main.querySelector<HTMLElement>('.qr-text');
  sheets = strip ? [...strip.querySelectorAll<HTMLElement>('.qr-sheet')] : [];
  shownKey = '';
  if (!strip) return;
  let pending = 0;
  strip.addEventListener('scroll', () => {
    if (pending) return;
    pending = requestAnimationFrame(() => { pending = 0; noteShown(); });
  }, { passive: true });
  strip.addEventListener('touchstart', () => { touching = true; turnedUnder = false; keyAtTouch = shownKey; gestureAt = performance.now(); }, { passive: true });
  const lift = (): void => {
    if (!touching) return;
    touching = false;
    gestureAt = performance.now();
    if (turnedUnder && shownKey !== keyAtTouch) alignPages(true);
    turnedUnder = false;
  };
  strip.addEventListener('touchend', lift, { passive: true });
  strip.addEventListener('touchcancel', lift, { passive: true });
  strip.addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) gestureAt = performance.now(); }, { passive: true });
  strip.parentElement!.querySelectorAll<HTMLButtonElement>('.qr-turn').forEach((b) => {
    b.addEventListener('click', () => step(b.dataset.turn === '1' ? 1 : -1));
  });
  layout();
  noteShown();
  holdAddressedPage();
  if (paged()) void fitLines(strip);
  if (!wired) {
    wired = true;
    addEventListener('keydown', onKey);
    addEventListener('hashchange', holdAddressedPage);
    let t = 0;
    addEventListener('resize', () => { clearTimeout(t); t = window.setTimeout(layout, 120); });
    const ro = 'ResizeObserver' in window ? new ResizeObserver(() => layout()) : null;
    const bar = document.querySelector('.gbar');
    const player = document.getElementById('qrPlayer');
    if (bar) ro?.observe(bar);
    if (player) ro?.observe(player);
  }
}

/* An address to an āyah or a juzʾ (#a61, #juz4), opened or followed within
   the page, opens the page it is on.
   The browser's own jump to the address scrolls the strip only until the
   āyah shows, which with facing pages can leave it on the left of the pair
   before; so the page is turned to again as the page finishes loading,
   until the reader does anything. */
function holdAddressedPage(): void {
  const m = /^#(a|juz)\d+$/.exec(location.hash);
  const target = m ? document.getElementById(location.hash.slice(1)) : null;
  const sheet = sheetOf(target);
  if (!sheet) return;
  let held = true;
  const release = () => { held = false; };
  for (const ev of ['pointerdown', 'wheel', 'touchstart', 'keydown']) addEventListener(ev, release, { once: true, passive: true });
  document.addEventListener('qr:turn', release, { once: true });
  const again = () => {
    if (!held || !paged() || !sheet.isConnected) return;
    turnTo(sheet, false);
    if (pageFits()) alignPages(false);
  };
  again();
  requestAnimationFrame(again);
  if (document.readyState !== 'complete') addEventListener('load', () => { again(); setTimeout(again, 150); }, { once: true });
  void document.fonts?.ready.then(again);
  setTimeout(release, 4000);
}

/** After the text size changes: re-decide facing pages, fit the lines. */
export function resized(): void {
  layout();
  if (strip && paged()) void fitLines(strip);
  noteShown();
}
