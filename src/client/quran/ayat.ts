/* An āyah on a sūrah's page is set over one or more of the muṣḥaf's lines,
   as a piece on each: .ay elements sharing its data-a, the first with its id
   (src/pages/quran/[n].astro). Whatever lights, marks or measures an āyah
   does so to all its pieces. */

/** Every āyah's pieces, by āyah: pieces[a - 1]. */
export function ayahPieces(main: ParentNode): HTMLElement[][] {
  const by: HTMLElement[][] = [];
  for (const el of main.querySelectorAll<HTMLElement>('.ay')) {
    const a = Number(el.dataset.a);
    if (a > 0) (by[a - 1] ??= []).push(el);
  }
  return by;
}

/** One āyah's pieces. */
export function piecesOf(main: ParentNode, a: number): HTMLElement[] {
  return [...main.querySelectorAll<HTMLElement>(`.ay[data-a="${a}"]`)];
}

/** The box round all of an āyah's pieces, on screen. */
export function ayahBox(els: readonly HTMLElement[]): { top: number; bottom: number; height: number } {
  let top = Infinity, bottom = -Infinity;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    top = Math.min(top, r.top);
    bottom = Math.max(bottom, r.bottom);
  }
  if (!els.length) top = bottom = 0;
  return { top, bottom, height: bottom - top };
}

/** Add or take away a class on all of an āyah's pieces. */
export function toggleAll(els: readonly HTMLElement[], cls: string, on: boolean): void {
  for (const el of els) el.classList.toggle(cls, on);
}
