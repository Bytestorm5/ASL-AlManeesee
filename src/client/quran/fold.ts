/* Folding a sūrah's name for search: the list's search box (list.ts) and
   "Go to" (goto.ts) both match by it. */

/** Lower case, without diacritics or vowel marks, so "baqara" finds al-Baqarah and بقره finds البَقَرَة. */
export function fold(s: string): string {
  return s.normalize('NFD')
    .replace(/[̀-ًͯ-ٰٟۖ-ۭـʿʾ'’‘-]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .toLowerCase().replace(/^(al|al-|ال)\s*/, '').replace(/\s+/g, ' ').trim();
}
