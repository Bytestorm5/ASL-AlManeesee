/* The recitation player of a sūrah's page (src/pages/quran/[n].astro).

   The page carries the sūrah's timings (#qrData): where each āyah's recitation
   starts and ends in the sūrah's one audio file. As the Shaykh recites, the
   āyah he is on is lit and kept in view; tapping an āyah offers to play from
   it or repeat it. For memorising, an āyah can be heard several times before
   the next, a stretch of āyāt can loop, and a silence can follow each āyah to
   recite it back. Lock-screen and headset controls go through the Media
   Session API; at a sūrah's end the next one is loaded into the same page,
   so listening carries on with the screen off. Turned onto another sūrah's
   pages while the recitation is not playing, the page moves on into that
   sūrah (swap.ts), and its recitation is ready to play from the page.

   Only the timings decide what is lit: the audio element's clock is read on
   every frame while the page is visible, and on its own timeupdate events
   (and a timer for the next boundary) while it is not.

   Keeping the āyah in view means turning to its page (pager.ts; every page
   of this muṣḥaf begins with an āyah, so none runs over onto the next); in
   large print, where the pages stack, it means scrolling. */
import { esc } from '../page.ts';
import { EACH, RATES, clearPosition, getPrefs, setLast, setPosition, setPrefs, type QuranPrefs } from './store.ts';
import { wireAyahMenu } from './ayah-menu.ts';
import { ayahBox, ayahPieces, toggleAll } from './ayat.ts';
import * as pager from './pager.ts';
import { wireBookmarkMenu } from './bookmark-menu.ts';
import { resumeAyah, showAyah, trackReading } from './position.ts';
import * as offline from './offline.ts';
import { replaceMain, surahDoc, wireCrossing, type Cross } from './swap.ts';
import { wireGoto } from './goto.ts';

interface SurahData {
  s: number;
  en: string;
  ar: string;
  ayat: number;
  reciter: string;
  src: string;
  bytes: number;
  dur: number;
  intro: [number, number] | null;
  starts: number[];
  ends: number[];
  next: { n: number; en: string } | null;
}

/** The highlight moves this long before his voice, so it never trails it. */
const LEAD = 0.12;
/** After an āyah's last sound, this much of its silence is kept before a repeat or a pause. */
const TAIL = 0.25;


function fmt(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec % 60), m = Math.floor(sec / 60) % 60, h = Math.floor(sec / 3600);
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0');
}

export function init(): void {
  const root = document.querySelector<HTMLElement>('.qr');
  if (!root) return;
  const prefs = getPrefs();
  root.dataset.size = prefs.size;
  wireTextSize(root, prefs);

  const player = document.getElementById('qrPlayer');
  if (!player || !document.getElementById('qrData')) { textOnly(); return; } // a sūrah not recited yet
  new Player(root, player, prefs).start();
}

/** A sūrah with no recitation yet: its menu (bookmark, copy) and its kept
    place; turned on into another such sūrah, the same for that one. */
function textOnly(): void {
  let main = document.getElementById('qrMain');
  if (!main) return;
  const root = document.querySelector<HTMLElement>('.qr')!;
  let s = 0;
  const bind = (m: HTMLElement, pg?: number) => {
    main = m;
    s = Number(m.dataset.s);
    pager.bind(root, m, pg);
    wireAyahMenu(m, { s, en: document.getElementById('qrBarT')?.textContent?.trim() || '' });
  };
  bind(main);
  const goTo = (a: number) => { history.replaceState(null, '', `#a${a}`); showAyah(main!, a); };
  wireBookmarkMenu({ current: () => s, goTo });
  wireGoto({ current: () => s, goAyah: goTo, goPage: (pg) => pager.showPage(pg) });
  const r = resumeAyah(s);
  if (r?.from === 'kept') showAyah(main, r.a);
  trackReading(() => ({ main: main!, s }), () => false);
  wireCrossing({ recited: false, may: () => true, bind: (m, c) => bind(m, c.pg) });
}

/** The "Aa" button: the muṣḥaf's lines, sized to the screen, or large print
    that runs on; kept on the device. */
function wireTextSize(root: HTMLElement, prefs: QuranPrefs): void {
  const btn = document.getElementById('qrAa');
  if (!btn) return;
  const label = () => {
    btn.setAttribute('aria-pressed', String(prefs.size === 'l'));
    btn.title = prefs.size === 'l' ? 'Large print (tap for the muṣḥaf’s lines)' : 'The muṣḥaf’s lines (tap for large print)';
  };
  label();
  btn.addEventListener('click', () => {
    // keep the reader's place: the sūrah's first āyah on the pages showing, or the āyah at the top of the screen
    const anchor = pager.paged()
      ? pager.shownAyah()
      : [...document.querySelectorAll<HTMLElement>('#qrMain .ay')].find((el) => el.getBoundingClientRect().bottom > 80);
    const before = anchor?.getBoundingClientRect().top ?? 0;
    prefs.size = prefs.size === 'm' ? 'l' : 'm';
    root.dataset.size = prefs.size;
    setPrefs({ ...getPrefs(), size: prefs.size });
    label();
    pager.resized();
    if (!anchor) return;
    if (pager.paged()) { pager.turnTo(pager.sheetOf(anchor), false); pager.alignPages(false); }
    else window.scrollBy(0, anchor.getBoundingClientRect().top - before);
  });
}

class Player {
  private d!: SurahData;
  private main!: HTMLElement;
  /** Each āyah's pieces, one on each line it runs over (ayat.ts). */
  private ayEls: HTMLElement[][] = [];
  private basmalah: HTMLElement | null = null;
  private readonly audio = new Audio();
  private loaded = false;
  /** The āyah lit: 1…n, or 0 before āyah 1 (the opening). */
  private cur = -1;
  /** How many times the current āyah has been heard in a row. */
  private heard = 1;
  /** A stretch of āyāt to loop, inclusive. */
  private loop: { from: number; to: number } | null = null;
  private saveBtn: HTMLButtonElement | null = null;
  /** The āyah whose end has been dealt with, so it is acted on once. */
  private handled = -1;
  private gapTimer = 0;
  private boundaryTimer = 0;
  private raf = 0;
  private userScrolledAt = 0;
  private pendingStart: number | null = null;
  private seeking = false;
  private lastSaved = 0;
  /** The āyah the clock was in at the last tick, to notice an āyah's end passed by. */
  private lastTickA = -1;
  /** When the page was last scrolled for the reader, so one scroll is not cut short by the next. */
  private lastReadScroll = 0;

  private readonly els: {
    now: HTMLElement; time: HTMLElement; seek: HTMLInputElement; msg: HTMLElement; follow: HTMLElement;
    loopBtn: HTMLElement; loopBadge: HTMLElement; rate: HTMLElement; main: HTMLElement;
  };

  private readonly root: HTMLElement;
  private readonly player: HTMLElement;
  private readonly prefs: QuranPrefs;

  constructor(root: HTMLElement, player: HTMLElement, prefs: QuranPrefs) {
    this.root = root;
    this.player = player;
    this.prefs = prefs;
    const $ = (id: string) => document.getElementById(id)!;
    this.els = {
      now: $('qpNow'), time: $('qpTime'), seek: $('qpSeek') as HTMLInputElement, msg: $('qpMsg'), follow: $('qrFollow'),
      loopBtn: player.querySelector<HTMLElement>('[data-act="loop"]')!, loopBadge: player.querySelector<HTMLElement>('.qp-badge')!,
      rate: $('qpRate'), main: player.querySelector<HTMLElement>('.qp-main')!,
    };
  }

  start(): void {
    this.bindSurah();
    this.player.hidden = false;
    document.body.classList.add('qp-on');
    this.audio.preload = 'none';
    this.audio.playbackRate = this.prefs.rate;
    this.wireAudio();
    this.wireControls();
    this.wireScrollWatch();
    this.wireMediaSession();
    this.showRate();
    this.paint(0);
    // #a12, the page a #p106 names, or where the reader stopped: ready to play from there
    const r = resumeAyah(this.d.s);
    if (r?.from === 'page') this.readyAt(r.a);
    else if (r) {
      this.cue(Math.min(r.a, this.d.ayat), false);
      if (r.from === 'kept') this.offerRestart(r.a);
    }
    trackReading(() => ({ main: this.main, s: this.d.s }), () => this.loaded);
    wireBookmarkMenu({ current: () => this.d.s, goTo: (a) => { this.say(''); this.cue(a, !this.audio.paused); } });
    wireGoto({
      current: () => this.d.s,
      goAyah: (a) => { this.say(''); this.cue(a, !this.audio.paused); },
      goPage: (pg) => {
        if (!pager.showPage(pg)) return false;
        const first = Number(pager.sheetOf(document.querySelector(`.qr-sheet[data-pg="${pg}"]`))?.querySelector<HTMLElement>('.ay')?.dataset.a);
        if (first && this.audio.paused && !this.gapTimer) { this.say(''); this.readyAt(first); }
        return true;
      },
    });
    wireCrossing({ recited: true, may: () => this.audio.paused && !this.gapTimer, bind: (_, c) => this.crossed(c) });
  }

  /** Another sūrah has been brought into the page (swap.ts), on page c.pg:
      its recitation, ready to play from the first of its āyāt there. */
  private crossed(c: Cross): void {
    this.pause();
    this.bindSurah(c.pg);
    this.loaded = false;
    this.pendingStart = null;
    this.say('');
    this.readyAt(c.a ?? (Number(pager.shownAyah()?.dataset.a) || 1));
  }

  /** Ready to play from āyah a, without lighting it: the reader has only
      turned to its page. */
  private readyAt(a: number): void {
    a = Math.max(1, Math.min(a, this.d.ayat));
    this.clearGap();
    this.heard = 1;
    this.handled = -1;
    if (this.cur > 0) toggleAll(this.ayEls[this.cur - 1] ?? [], 'on', false);
    this.basmalah?.classList.remove('on');
    this.cur = -2;
    const t = this.startOf(a);
    if (this.loaded) this.setTime(t); else this.pendingStart = t;
    this.els.now.innerHTML = `${esc(this.d.en)} · Ready, from āyah ${a}`;
    this.els.time.textContent = fmt(t) + ' / ' + fmt(this.d.dur);
    this.els.seek.value = String(Math.round((t / this.d.dur) * 1000));
  }

  /** "You stopped at āyah 45 · From the beginning". */
  private offerRestart(a: number): void {
    this.els.msg.innerHTML = `You stopped at āyah ${a} · <button type="button" class="qp-link" data-act="restart">From the beginning</button>`;
    this.els.msg.classList.add('calm');
    this.els.msg.hidden = false;
  }
  private restart(): void {
    clearPosition(this.d.s);
    this.say('');
    this.cue(this.d.intro || this.basmalah ? 0 : 1, !this.audio.paused);
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  /* ── the sūrah in the page ───────────────────────────────────────────── */
  private bindSurah(pg?: number): void {
    this.main = document.getElementById('qrMain')!;
    this.d = JSON.parse(document.getElementById('qrData')!.textContent || '{}') as SurahData;
    this.ayEls = ayahPieces(this.main);
    pager.bind(this.root, this.main, pg);
    this.basmalah = this.main.querySelector<HTMLElement>('.qr-basmalah[data-a="0"]');
    this.cur = -1;
    this.heard = 1;
    this.handled = -1;
    this.loop = null;
    this.updateLoopBtn();
    wireAyahMenu(this.main, {
      s: this.d.s,
      en: this.d.en,
      onPlay: (a) => { this.loop = null; this.updateLoopBtn(); this.cue(a, true); },
      onRepeat: (a) => { this.loop = { from: a, to: a }; this.updateLoopBtn(); this.cue(a, true); },
      bottomInset: () => this.player.offsetHeight || 0,
    });
    this.wireSave();
  }

  /** Where āyah a is played from: a hair inside the point where it is lit,
      so a seek that lands a frame early still lands in it. */
  private startOf(a: number): number {
    if (a <= 0) return this.d.intro ? Math.max(0, this.d.intro[0] - LEAD) : 0;
    return Math.max(0, this.d.starts[a - 1]! - LEAD + 0.03);
  }
  /** Where acting on āyah a's end belongs: just after his voice stops, and
      before the next āyah is lit (when two are joined, just before it). */
  private endOf(a: number): number {
    const nextLit = a < this.d.ayat ? this.d.starts[a]! - LEAD : this.d.dur - 0.05;
    return Math.max(this.d.starts[a - 1]!, Math.min(this.d.ends[a - 1]! + TAIL, nextLit - 0.03));
  }
  /** The āyah being recited at time t. */
  private ayahAt(t: number): number {
    const st = this.d.starts;
    let lo = 0, hi = st.length - 1, k = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (st[mid]! - LEAD <= t) { k = mid + 1; lo = mid + 1; } else hi = mid - 1;
    }
    return k;
  }

  /* ── playing ────────────────────────────────────────────────────────── */
  private ensureLoaded(): void {
    if (this.loaded) return;
    this.audio.src = this.d.src;
    this.loaded = true;
  }
  play(): void {
    this.ensureLoaded();
    this.clearGap();
    if (this.pendingStart != null) { this.setTime(this.pendingStart); this.pendingStart = null; }
    else if (this.audio.ended || this.audio.currentTime >= this.d.dur - 0.05) this.setTime(this.startOf(this.d.intro ? 0 : 1));
    this.audio.playbackRate = this.prefs.rate;
    const p = this.audio.play();
    p?.catch((err: unknown) => {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      this.say('Tap play to start the recitation.', true);
    });
  }
  pause(): void {
    this.clearGap();
    this.audio.pause();
  }
  toggle(): void {
    // during a pause after an āyah the button shows "pause": it stops there
    if (this.gapTimer) { this.clearGap(); this.paintState(); return; }
    if (this.audio.paused) this.play(); else this.pause();
  }
  private setTime(t: number): void {
    this.lastTickA = -1; // a jump, not playing on from one āyah into the next
    try { this.audio.currentTime = Math.max(0, Math.min(t, this.d.dur)); } catch { /* not seekable yet */ }
  }
  /** Go to āyah a, playing on if `play`. */
  cue(a: number, play: boolean): void {
    a = Math.max(this.d.intro || this.basmalah ? 0 : 1, Math.min(a, this.d.ayat));
    this.heard = 1;
    this.handled = -1;
    this.clearGap();
    const t = this.startOf(a);
    if (!this.loaded && !play) {
      this.pendingStart = t;
      this.paint(t);
      this.scrollToAyah(a, true);
      return;
    }
    this.ensureLoaded();
    this.setTime(t);
    this.paint(t);
    this.scrollToAyah(a, true);
    if (play) this.play();
  }
  private step(dir: -1 | 1): void {
    const t = this.now();
    let a = this.ayahAt(t);
    // back: to the start of this āyah, unless already near its start
    if (dir < 0 && a >= 1 && t - this.startOf(a) > 1.5) { this.cue(a, !this.audio.paused); return; }
    a += dir;
    this.cue(a, !this.audio.paused || !!this.gapTimer);
  }
  private now(): number {
    return this.pendingStart ?? (this.loaded ? this.audio.currentTime : 0);
  }

  /* ── repeats, loops and pauses: decided at each āyah's end ─────────────── */
  private needsBoundaries(): boolean {
    return !!this.loop || this.prefs.each > 1 || this.prefs.gap !== 'off';
  }
  private checkBoundary(t: number): void {
    const a = this.ayahAt(t);
    const before = this.lastTickA;
    this.lastTickA = a;
    // played on into a new āyah (a jump resets `lastTickA`): it is heard for the first time
    const playedOn = before >= 0 && a !== before && !this.seeking;
    if (!this.needsBoundaries() || this.audio.paused || this.seeking) { if (playedOn) this.heard = 1; return; }
    // played on into the next āyah before the last one's end was acted on
    // (a coarse clock with the screen off): act on it now
    if (before >= 1 && a === before + 1 && this.handled !== before) {
      this.handled = before;
      this.atAyahEnd(before);
      if (this.lastTickA === a && !this.gapTimer) this.heard = 1; // nothing sent it back: the next āyah starts afresh
      return;
    }
    if (playedOn) this.heard = 1;
    if (a < 1 || a === this.handled) return;
    if (t < this.endOf(a)) return;
    this.handled = a;
    this.atAyahEnd(a);
  }
  private atAyahEnd(a: number): void {
    const again = () => { this.heard++; this.handled = -1; this.setTime(this.startOf(a)); };
    if (this.heard < this.prefs.each) { this.afterGap(a, again); return; }
    if (this.loop && a === this.loop.to) {
      const from = this.loop.from;
      this.afterGap(a, () => { this.heard = 1; this.handled = -1; this.setTime(this.startOf(from)); });
      return;
    }
    if (this.prefs.gap !== 'off' && a < this.d.ayat) this.afterGap(a, () => { this.heard = 1; this.handled = -1; this.setTime(this.startOf(a + 1)); });
  }
  /** Run `then` after the chosen silence (none, 3 s, or the āyah's own length). */
  private afterGap(a: number, then: () => void): void {
    if (this.prefs.gap === 'off') { then(); return; }
    const secs = this.prefs.gap === '3' ? 3 : Math.max(2, (this.d.ends[a - 1]! - this.d.starts[a - 1]!) / this.prefs.rate);
    this.audio.pause();
    this.player.classList.add('gap');
    this.say('Your turn: recite it back…', false, true);
    this.gapTimer = window.setTimeout(() => {
      this.gapTimer = 0;
      this.player.classList.remove('gap');
      this.say('');
      then();
      void this.audio.play().catch(() => undefined);
    }, secs * 1000);
    this.paintState();
  }
  private clearGap(): void {
    if (!this.gapTimer) return;
    clearTimeout(this.gapTimer);
    this.gapTimer = 0;
    this.player.classList.remove('gap');
    this.say('');
  }
  /** A timer for the next āyah end that needs acting on, for when frames do not run (screen off). */
  private armBoundary(): void {
    clearTimeout(this.boundaryTimer);
    if (!this.needsBoundaries() || this.audio.paused) return;
    const t = this.audio.currentTime;
    let a = this.ayahAt(t);
    if (a < 1) a = 1;
    if (a === this.handled) a++;
    if (a > this.d.ayat) return;
    const wait = (this.endOf(a) - t) / (this.audio.playbackRate || 1);
    this.boundaryTimer = window.setTimeout(() => { this.tick(); this.armBoundary(); }, Math.max(0, wait * 1000 + 15));
  }

  /* ── the sūrah's end ───────────────────────────────────────────────── */
  private onEnded(): void {
    const last = this.d.ayat;
    if (this.gapTimer) return; // the pause after the last āyah is running
    if (this.needsBoundaries() && this.handled !== last) {
      this.handled = last;
      this.atAyahEnd(last);
      if (this.gapTimer) return;
      if (this.audio.currentTime < this.d.dur - 0.1) { void this.audio.play().catch(() => undefined); return; }
    }
    clearPosition(this.d.s); // heard to its end: next time it starts from the beginning
    if (this.prefs.cont && this.d.next) { void this.goNext(); return; }
    this.paintState();
  }

  /** Where the reader is: the last sūrah overall, and this sūrah's place. */
  private keepPlace(a: number): void {
    setLast(this.d.s, a, this.d.en);
    setPosition(this.d.s, a);
  }
  /** Load the next sūrah into this page and carry on. */
  private async goNext(): Promise<void> {
    const next = this.d.next!;
    this.say(`Opening ${next.en}…`, false, true);
    const doc = await surahDoc(next.n);
    if (!doc) {
      this.say(`Could not open the next sūrah. Check your connection, or open it from the list.`, true);
      this.paintState();
      return;
    }
    if (!doc.getElementById('qrData') || !replaceMain(doc, next.n)) { location.href = `/quran/${next.n}`; return; }
    this.bindSurah();
    this.loaded = false;
    this.pendingStart = null;
    window.scrollTo({ top: 0 });
    this.say('');
    this.paint(0);
    this.play();
  }

  /* ── painting ───────────────────────────────────────────────────────── */
  private tick = (): void => {
    const t = this.now();
    this.paint(t);
    this.checkBoundary(t);
  };
  private loopFrame = (): void => {
    this.tick();
    this.raf = this.audio.paused || document.hidden ? 0 : requestAnimationFrame(this.loopFrame);
  };
  private startFrames(): void {
    if (!this.raf && !document.hidden) this.raf = requestAnimationFrame(this.loopFrame);
  }

  /** Light the āyah at time t, and move the bar's clock and slider. */
  private paint(t: number): void {
    const a = this.ayahAt(t);
    const opening = a === 0 && !!this.d.intro && t >= this.d.intro[0] - LEAD;
    const key = a === 0 ? (opening ? 0 : -2) : a;
    if (key !== this.cur) {
      const prevA = this.cur;
      if (prevA > 0) toggleAll(this.ayEls[prevA - 1] ?? [], 'on', false);
      this.basmalah?.classList.remove('on');
      if (a > 0) toggleAll(this.ayEls[a - 1] ?? [], 'on', true);
      else if (opening) this.basmalah?.classList.add('on');
      this.cur = key;
      this.els.now.innerHTML = a > 0
        ? `${esc(this.d.en)} · <b>Āyah ${a}</b> <span class="qp-of">of ${this.d.ayat}</span>`
        : `${esc(this.d.en)} · ${opening ? 'The opening' : 'Ready'}`;
      this.updateLoopBtn();
      if (a > 0 && !this.audio.paused) { this.follow(a); this.updateMediaMeta(a); }
      if (a > 0 && this.loaded && Date.now() - this.lastSaved > 1500) { this.keepPlace(a); this.lastSaved = Date.now(); }
    } else if (a > 0) this.keepReadingPoint(t);
    this.els.time.textContent = fmt(t) + ' / ' + fmt(this.d.dur);
    if (!this.seekDragging) this.els.seek.value = String(Math.round((t / this.d.dur) * 1000));
  }
  private paintState(): void {
    const playing = !this.audio.paused && !this.audio.ended;
    this.player.classList.toggle('playing', playing || !!this.gapTimer);
    this.els.main.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }
  private say(text: string, isError = false, calm = false): void {
    this.els.msg.textContent = text;
    this.els.msg.hidden = !text;
    this.els.msg.classList.toggle('calm', calm || !isError);
  }
  private showRate(): void {
    this.els.rate.hidden = this.prefs.rate === 1;
    this.els.rate.textContent = this.prefs.rate + '×';
  }
  private updateLoopBtn(): void {
    const on = !!this.loop;
    this.els.loopBtn.setAttribute('aria-pressed', String(on));
    const label = !on ? 'Repeat this āyah' : this.loop!.from === this.loop!.to ? `Repeating āyah ${this.loop!.from}; tap to stop` : `Repeating āyāt ${this.loop!.from}–${this.loop!.to}; tap to stop`;
    this.els.loopBtn.setAttribute('aria-label', label);
    this.els.loopBtn.title = label;
    this.els.loopBadge.hidden = !on && this.prefs.each <= 1;
    this.els.loopBadge.textContent = on ? (this.loop!.from === this.loop!.to ? String(this.loop!.from) : '∞') : this.prefs.each + '×';
  }

  /* ── keeping the āyah in view ─────────────────────────────────────────── */
  private wireScrollWatch(): void {
    const mark = () => { this.userScrolledAt = Date.now(); };
    addEventListener('wheel', mark, { passive: true });
    addEventListener('touchmove', mark, { passive: true });
    addEventListener('keydown', (e) => { if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) mark(); });
    let pending = 0;
    addEventListener('scroll', () => {
      if (pending) return;
      pending = requestAnimationFrame(() => { pending = 0; this.updateFollowChip(); });
    }, { passive: true });
    document.addEventListener('qr:turn', mark);
    document.addEventListener('qr:page', () => this.updateFollowChip());
    this.els.follow.addEventListener('click', () => {
      this.userScrolledAt = 0;
      this.els.follow.hidden = true;
      if (this.cur > 0) this.scrollToAyah(this.cur, true);
    });
  }
  /** The part of the screen the text is seen in: below the top bar, above the player. */
  private area(): { top: number; bottom: number; h: number } {
    const bar = document.querySelector('.gbar')?.getBoundingClientRect().bottom ?? 0;
    const player = this.player.getBoundingClientRect().top || innerHeight;
    const top = Math.max(0, bar) + 8, bottom = Math.min(innerHeight, player) - 8;
    return { top, bottom, h: Math.max(1, bottom - top) };
  }
  /** The whole āyah is in that part, on a page that is showing; one taller
      than it, its start near the top. */
  private inView(els: readonly HTMLElement[]): boolean {
    if (!pager.sheetShown(pager.sheetOf(els[0]))) return false;
    const r = ayahBox(els);
    const { top, bottom, h } = this.area();
    if (r.height > h * 0.82) return r.top >= top - 2 && r.top <= top + h * 0.12;
    return r.top >= top - 2 && r.bottom <= bottom + 2;
  }
  private updateFollowChip(): void {
    const els = this.cur > 0 ? this.ayEls[this.cur - 1] : null;
    const show = !!els && !this.audio.paused && this.prefs.follow && !this.inView(els) && Date.now() - this.userScrolledAt < 8000;
    this.els.follow.hidden = !show;
    if (show) this.els.follow.textContent = `Back to āyah ${this.cur}`;
  }
  private follow(a: number): void {
    if (!this.prefs.follow) return;
    if (Date.now() - this.userScrolledAt < 8000) { this.updateFollowChip(); return; }
    this.scrollToAyah(a, false);
  }
  private smoothScroll(by: number): void {
    if (Math.abs(by) < 2) return;
    this.lastReadScroll = Date.now(); // let it finish before the reading point moves the page again
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: scrollY + by, behavior: reduce || document.hidden ? 'auto' : 'smooth' });
  }
  /** Bring an āyah into view: turning to its page, the whole page shown if
      it fits; otherwise (or in large print) near the top, so what follows it
      shows below. */
  private scrollToAyah(a: number, force: boolean): void {
    const els = a > 0 ? this.ayEls[a - 1] : this.basmalah && [this.basmalah];
    if (!els?.length || (!force && this.inView(els))) return;
    this.els.follow.hidden = true;
    if (pager.paged()) {
      pager.turnTo(pager.sheetOf(els[0]), true);
      this.lastReadScroll = Date.now();
      if (pager.pageFits()) { pager.alignPages(true); return; }
    }
    const r = ayahBox(els);
    const { top, h } = this.area();
    const at = top + Math.max(6, Math.min(h * 0.16, h - r.height - 6));
    this.smoothScroll(r.top - at);
  }
  /* An āyah taller than the screen is read down as he recites it: the point he
     has reached (by time, through the āyah) is kept in the upper part. */
  private keepReadingPoint(t: number): void {
    const a = this.cur;
    if (a < 1 || !this.prefs.follow || this.audio.paused || document.hidden) return;
    if (Date.now() - this.lastReadScroll < 1200 || Date.now() - this.userScrolledAt < 8000) return;
    const els = this.ayEls[a - 1];
    if (!els) return;
    const r = ayahBox(els);
    const { top, h } = this.area();
    if (r.height <= h * 0.82) return;
    const st = this.d.starts[a - 1]!, en = this.d.ends[a - 1]!;
    const f = Math.min(1, Math.max(0, (t - st) / Math.max(0.5, en - st)));
    const y = r.top + f * r.height;
    if (y > top + h * 0.7) this.smoothScroll(y - (top + h * 0.3));
  }

  /* ── events ─────────────────────────────────────────────────────────── */
  private seekDragging = false;
  private wireAudio(): void {
    const au = this.audio;
    au.addEventListener('play', () => {
      this.paintState(); this.startFrames(); this.armBoundary();
      this.updateMediaMeta(Math.max(1, this.ayahAt(this.audio.currentTime)));
      if (this.cur > 0) this.follow(this.cur);
    });
    au.addEventListener('playing', () => { this.player.classList.remove('waiting'); this.paintState(); this.armBoundary(); this.say(''); });
    au.addEventListener('pause', () => {
      this.paintState();
      clearTimeout(this.boundaryTimer);
      if (this.cur > 0 && !this.audio.ended) this.keepPlace(this.cur);
      if (!this.audio.ended) setTimeout(() => { if (this.audio.paused && !this.gapTimer) pager.recheck(); }, 0); // left on another sūrah's page
    });
    au.addEventListener('waiting', () => this.player.classList.add('waiting'));
    au.addEventListener('seeking', () => { this.seeking = true; });
    au.addEventListener('seeked', () => { this.seeking = false; this.tick(); this.armBoundary(); this.updatePosition(); });
    au.addEventListener('ratechange', () => { this.armBoundary(); this.updatePosition(); });
    au.addEventListener('timeupdate', () => { if (!this.raf) this.tick(); });
    au.addEventListener('ended', () => { this.paintState(); this.onEnded(); });
    au.addEventListener('error', () => {
      if (!au.getAttribute('src')) return;
      this.player.classList.remove('waiting');
      this.say(navigator.onLine === false ? 'You are offline, and this sūrah is not saved on this device.' : 'The recitation could not be loaded. Check your connection and try again.', true);
      this.loaded = false;
      au.removeAttribute('src');
      this.paintState();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !au.paused) this.startFrames(); });
  }

  private wireControls(): void {
    this.player.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'toggle') this.toggle();
      else if (act === 'prev') this.step(-1);
      else if (act === 'next') this.step(1);
      else if (act === 'loop') this.toggleLoop();
      else if (act === 'opts') this.openOptions();
      else if (act === 'restart') this.restart();
    });
    const seek = this.els.seek;
    seek.addEventListener('input', () => {
      this.seekDragging = true;
      const t = (+seek.value / 1000) * this.d.dur;
      this.els.time.textContent = fmt(t) + ' / ' + fmt(this.d.dur);
    });
    seek.addEventListener('change', () => {
      this.seekDragging = false;
      const t = (+seek.value / 1000) * this.d.dur;
      this.heard = 1; this.handled = -1; this.clearGap();
      if (!this.loaded) { this.pendingStart = t; this.paint(t); return; }
      this.setTime(t);
      this.paint(t);
      if (this.cur > 0) this.scrollToAyah(this.cur, false);
    });
  }

  private toggleLoop(): void {
    if (this.loop) { this.loop = null; }
    else {
      const a = Math.max(1, this.ayahAt(this.now()));
      this.loop = { from: a, to: a };
      this.handled = -1;
    }
    this.updateLoopBtn();
    this.armBoundary();
  }

  /* ── listening options ───────────────────────────────────────────────── */
  private openOptions(): void {
    const p = this.prefs;
    const seg = (name: string, items: readonly (readonly [string, string])[], cur: string) =>
      `<div class="qo-seg" role="group" data-name="${name}">` + items.map(([v, l]) =>
        `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('') + '</div>';
    const a = Math.max(1, this.cur);
    const loopKind = !this.loop ? 'off' : this.loop.from === this.loop.to ? 'one' : 'range';
    const ov = document.createElement('div');
    ov.className = 'qo-ov';
    ov.innerHTML = `<section class="qo" role="dialog" aria-modal="true" aria-labelledby="qoT">
      <h2 id="qoT">Listening options</h2>
      <div class="qo-row"><span class="qo-l">Speed</span>${seg('rate', RATES.map((r) => [String(r), r + '×'] as const), String(p.rate))}</div>
      <div class="qo-row"><span class="qo-l">Hear each āyah<small>For memorising: each āyah plays this many times before the next.</small></span>${seg('each', EACH.map((n) => [String(n), n === 1 ? 'Once' : n + '×'] as const), String(p.each))}</div>
      <div class="qo-row"><span class="qo-l">Pause after each āyah<small>A silence to recite it back yourself.</small></span>${seg('gap', [['off', 'No pause'], ['3', '3 seconds'], ['len', 'As long as the āyah']], p.gap)}</div>
      <div class="qo-row"><span class="qo-l">Repeat</span>${seg('loop', [['off', 'Off'], ['one', `Āyah ${loopKind === 'one' ? this.loop!.from : a}`], ['range', 'Āyāt…']], loopKind)}
        <div class="qo-range" ${loopKind === 'range' ? '' : 'hidden'}>From <input type="number" inputmode="numeric" min="1" max="${this.d.ayat}" value="${this.loop?.from ?? a}" aria-label="From āyah"> to <input type="number" inputmode="numeric" min="1" max="${this.d.ayat}" value="${this.loop?.to ?? Math.min(this.d.ayat, a + 4)}" aria-label="To āyah"></div></div>
      <div class="qo-row"><label class="qo-sw"><span class="qo-l">Follow the recitation<small>Keep the āyah being recited in view.</small></span><input type="checkbox" data-sw="follow" ${p.follow ? 'checked' : ''}></label></div>
      <div class="qo-row"><label class="qo-sw"><span class="qo-l">Go on to the next sūrah<small>At the end of ${esc(this.d.en)}, carry on with the next.</small></span><input type="checkbox" data-sw="cont" ${p.cont ? 'checked' : ''}></label></div>
      ${this.saveBtn ? `<div class="qo-row"><span class="qo-l">Save for offline<small>Keep ${esc(this.d.en)} on this device, to listen with no connection.</small></span><div class="qo-save"></div></div>` : ''}
      <button type="button" class="qo-done">Done</button>
    </section>`;
    document.body.appendChild(ov);
    if (this.saveBtn) ov.querySelector('.qo-save')?.append(this.saveBtn);
    const range = ov.querySelector<HTMLElement>('.qo-range')!;
    const [fromIn, toIn] = [...range.querySelectorAll('input')] as HTMLInputElement[];
    let loopChoice = loopKind;
    const applyLoop = () => {
      if (loopChoice === 'off') this.loop = null;
      else if (loopChoice === 'one') { const x = this.loop && this.loop.from === this.loop.to ? this.loop.from : a; this.loop = { from: x, to: x }; }
      else {
        let f = Math.round(+fromIn!.value) || 1, t = Math.round(+toIn!.value) || f;
        f = Math.max(1, Math.min(f, this.d.ayat)); t = Math.max(1, Math.min(t, this.d.ayat));
        if (t < f) [f, t] = [t, f];
        this.loop = { from: f, to: t };
      }
      this.handled = -1;
      this.updateLoopBtn();
      this.armBoundary();
    };
    ov.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === ov || t.classList.contains('qo-done')) { applyLoop(); close(); return; }
      const b = t.closest<HTMLElement>('.qo-seg button');
      if (!b) return;
      const group = b.parentElement!;
      group.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      const v = b.dataset.v!;
      const name = group.dataset.name;
      if (name === 'rate') { p.rate = +v; this.audio.playbackRate = p.rate; this.showRate(); }
      else if (name === 'each') { p.each = +v; this.heard = 1; this.updateLoopBtn(); }
      else if (name === 'gap') { p.gap = v as QuranPrefs['gap']; if (v === 'off') this.clearGap(); }
      else if (name === 'loop') { loopChoice = v as typeof loopChoice; range.hidden = v !== 'range'; applyLoop(); }
      setPrefs({ ...getPrefs(), rate: p.rate, each: p.each, gap: p.gap });
      this.armBoundary();
    });
    for (const inp of [fromIn!, toIn!]) inp.addEventListener('change', applyLoop);
    ov.querySelectorAll<HTMLInputElement>('[data-sw]').forEach((inp) => inp.addEventListener('change', () => {
      if (inp.dataset.sw === 'follow') p.follow = inp.checked; else p.cont = inp.checked;
      setPrefs({ ...getPrefs(), follow: p.follow, cont: p.cont });
    }));
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { applyLoop(); close(); } };
    const close = () => { ov.remove(); removeEventListener('keydown', onKey); opener?.focus({ preventScroll: true }); };
    addEventListener('keydown', onKey);
    ov.querySelector<HTMLElement>('.qo-seg button[aria-pressed="true"]')?.focus();
  }

  /* ── lock screen and headset ─────────────────────────────────────────── */
  private wireMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const on = (a: MediaSessionAction, h: MediaSessionActionHandler) => { try { ms.setActionHandler(a, h); } catch { /* unsupported */ } };
    on('play', () => this.play());
    on('pause', () => this.pause());
    on('previoustrack', () => this.step(-1));
    on('nexttrack', () => this.step(1));
    on('seekto', (d) => { if (d.seekTime != null) { this.ensureLoaded(); this.setTime(d.seekTime); this.tick(); } });
  }
  private updateMediaMeta(a: number): void {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `${this.d.en} · Āyah ${a}`,
      artist: this.d.reciter,
      album: 'The Qurʾān',
      artwork: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
    });
    this.updatePosition();
  }
  private updatePosition(): void {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState || !this.loaded) return;
    try {
      navigator.mediaSession.setPositionState({ duration: this.d.dur, playbackRate: this.audio.playbackRate || 1, position: Math.min(this.audio.currentTime, this.d.dur) });
    } catch { /* ignore */ }
  }

  /* ── saving for offline ──────────────────────────────────────────────── */
  /** The sūrah's save button, shown in the listening options: made once for
      each sūrah, so a save goes on (and shows how far it has got) whether
      or not the options are open. */
  private wireSave(): void {
    this.saveBtn = null;
    if (!offline.canSave()) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'qr-btn qr-btn-q';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg><span></span>';
    this.saveBtn = btn;
    const label = btn.querySelector('span')!;
    const mb = (this.d.bytes / 1048576).toFixed(this.d.bytes < 10485760 ? 1 : 0);
    label.textContent = `Save · ${mb} MB`;
    const page = location.pathname;
    const src = this.d.src;
    let busy = false, confirming = false;
    const show = (saved: boolean) => {
      btn.classList.toggle('saved', saved);
      btn.classList.remove('confirm');
      confirming = false;
      label.textContent = saved ? 'Saved on this device' : `Save · ${mb} MB`;
      btn.setAttribute('aria-label', saved ? 'Saved for offline. Tap to delete it from this device' : `Save for offline, ${mb} MB`);
    };
    void offline.isSaved(src).then(show);
    btn.addEventListener('click', async () => {
      if (busy) return;
      if (btn.classList.contains('saved')) {
        if (!confirming) {
          confirming = true;
          btn.classList.add('confirm');
          label.textContent = 'Delete from this device?';
          setTimeout(() => { if (confirming) void offline.isSaved(src).then(show); }, 4000);
          return;
        }
        await offline.remove(src, page);
        show(false);
        return;
      }
      busy = true;
      btn.disabled = true;
      label.textContent = 'Saving… 0%';
      try {
        await offline.save(src, page, (f) => { label.textContent = `Saving… ${Math.round(f * 100)}%`; });
        show(true);
      } catch {
        label.textContent = 'Could not save. Try again';
      } finally {
        busy = false;
        btn.disabled = false;
      }
    });
  }
}
