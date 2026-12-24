/* The lectures, newest first, how each is labelled and linked, and the
   checks the tests run on the registry and on the written texts. Nothing
   here imports a written text, so the app's menus can use it cheaply. */
import { LECTURES_PATH, SECTIONS, isListSection, type ListSection, type ListSectionId } from '../config/sections.ts';
import { LECTURE_REGISTRY } from './registry.ts';
import type { Lecture, LectureText } from './types.ts';
import { mediaUrl, parsePdfKey } from '../shared/media.ts';

export type { Bilingual, Lecture, LectureBlock, LectureText, Para } from './types.ts';

/** Newest first by date; undated ones last; the same date keeps registry order. */
export const LECTURES: readonly Lecture[] = LECTURE_REGISTRY
  .map((l, i) => ({ l, i }))
  .sort((a, b) => (b.l.date ?? '').localeCompare(a.l.date ?? '') || a.i - b.i)
  .map(({ l }) => l);

/** A lecture's date as the pages show it (US style): "Nov 6, 2026" (month 'short') or "November 6, 2026";
    a year alone ("2015") as it is. */
export function lectureDate(d: string | undefined, month: 'short' | 'long' = 'short'): string {
  if (!d) return '';
  if (/^\d{4}$/.test(d)) return d;
  return new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { day: 'numeric', month, year: 'numeric', timeZone: 'UTC' });
}

const KIND_LABEL = { khutbah: 'Khuṭbah', lesson: 'Lesson', lecture: 'Lecture', book: 'Book' } as const;
/** "Khuṭbah", "Lesson", "Lecture", "Book", or '' when the entry does not say. */
export function lectureKind(l: Lecture): string {
  return l.kind ? KIND_LABEL[l.kind] : '';
}
/** The section an entry belongs to, by its kind (an entry with no kind is a lecture). */
export function lectureSection(l: Lecture): ListSection {
  const kind = l.kind ?? 'lecture';
  return SECTIONS.filter(isListSection).find((s) => s.list.kinds.includes(kind))!;
}
/** A list section's entries, newest first. */
export function lecturesIn(id: ListSectionId): Lecture[] {
  return LECTURES.filter((l) => lectureSection(l).id === id);
}
/** Where an entry opens: its own page when it is written, else its card on its section's page. */
export function lectureHref(l: Lecture): string {
  return l.written ? `${LECTURES_PATH}/${l.id}` : `${lectureSection(l).list.path}#${l.id}`;
}
/** "6 khuṭbahs", "1 book". */
export function countOf(s: ListSection, n: number): string {
  return `${n} ${n === 1 ? s.list.one : s.list.many}`;
}

export function lectureProblems(list: readonly Lecture[] = LECTURE_REGISTRY): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const l of list) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(l.id)) out.push(`${l.id}: id must be lowercase letters, digits and dashes`);
    if (seen.has(l.id)) out.push(`${l.id}: listed twice`);
    seen.add(l.id);
    if (!l.title?.trim()) out.push(`${l.id}: needs a title`);
    if (l.date && !/^\d{4}(-\d{2}-\d{2})?$/.test(l.date)) out.push(`${l.id}: date must be yyyy-mm-dd (or yyyy for a book)`);
    if (l.kind && !(l.kind in KIND_LABEL)) out.push(`${l.id}: kind must be khutbah, lesson, lecture or book`);
    if (!l.media && !l.written) out.push(`${l.id}: needs media, or written: true with a text in content/lectures/`);
    if (l.media) {
      const u = l.media.url ?? '';
      if (!['youtube', 'audio', 'video'].includes(l.media.kind)) out.push(`${l.id}: media.kind must be youtube, audio or video`);
      if (!(u.startsWith('https://') || u.startsWith('/media/'))) out.push(`${l.id}: media.url must be https:// or /media/…`);
      if (l.media.kind === 'youtube' && !/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(u)) out.push(`${l.id}: a youtube lecture needs a YouTube link`);
    }
    if (l.pdf !== undefined) {
      const url = String(l.pdf?.url ?? '');
      const k = url.startsWith('/media/') ? parsePdfKey(url.slice(7)) : null;
      if (!k || mediaUrl(url.slice(7)) !== url) out.push(`${l.id}: pdf.url must be /media/pdf/lectures/${l.id}/v<k>/<Name>.pdf, as the PDFs tool gives it`);
      else if (k.lecture !== l.id) out.push(`${l.id}: pdf.url is ${k.lecture}'s PDF`);
      if (!Number.isInteger(l.pdf?.bytes) || l.pdf.bytes <= 0) out.push(`${l.id}: pdf.bytes must be the file's size in bytes`);
    }
  }
  return out;
}

const ARABIC = /[\u0600-\u06EF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDF9\uFE70-\uFEFF]/;
const BLOCKS = ['part', 'head', 'sub', 'p', 'ayah', 'quote', 'list', 'page'];
const LATIN = /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g;
const ARABIC_ALL = new RegExp(ARABIC.source, 'g');
/** A verse quote's text, stanza by stanza: they are parted by a blank line
    and each line of a stanza is one hemistich (in the Arabic, a bayt is its
    two hemistichs, ṣadr then ʿajuz) or one line of the English. */
export function stanzas(s: string): string[][] {
  return s.split(/\n[ \t]*\n/).map((st) => st.split('\n').map((l) => l.trim()).filter(Boolean)).filter((st) => st.length);
}
/** Whether a written text carries the Shaykh's Arabic (else it is English alone). */
export function hasArabic(doc: LectureText): boolean {
  return doc.languages !== 'en';
}
/** What is wrong with a written lecture's text: every block has its English
    (English, though an Arabic word may be quoted in it) and, in an 'ar+en' text, its Arabic
    above it; an āyah's Arabic sits in ﴿ ﴾; the text opens with a part, a
    heading or its summary list; verse is set bayt by bayt (two hemistichs,
    then a blank line), its English in as many stanzas; each footnote is
    marked once; a book's page markers run in order and its contents link
    only to pages it marks. An English-only
    text names its translator.
    The kicker and byline may be English alone in either kind. */
export function lectureTextProblems(id: string, doc: LectureText): string[] {
  const out: string[] = [];
  const both = hasArabic(doc);
  const pair = (where: string, b: { ar?: unknown; en?: unknown } | undefined, needAr = both) => {
    if (needAr && (typeof b?.ar !== 'string' || !ARABIC.test(b.ar))) out.push(`${id} ${where}: needs its Arabic`);
    if (typeof b?.en !== 'string' || !b.en.trim()) out.push(`${id} ${where}: needs its English`);
    // an Arabic word quoted in the English is fine; Arabic in place of the English is not
    else if ((b.en.match(ARABIC_ALL)?.length ?? 0) > (b.en.match(LATIN)?.length ?? 0)) out.push(`${id} ${where}: Arabic letters in the English`);
  };
  if (doc.languages && !['ar+en', 'en'].includes(doc.languages)) out.push(`${id}: languages must be 'ar+en' or 'en'`);
  if (!both && !doc.translator?.trim()) out.push(`${id}: an English-only text names its translator`);
  pair('title', doc.title, true);
  // the kicker and byline lines are about the text, so their Arabic is optional
  if (doc.kicker) pair('kicker', doc.kicker, false);
  (doc.byline ?? []).forEach((b, i) => pair(`byline ${i + 1}`, b, false));
  if (!doc.blocks?.length) out.push(`${id}: has no blocks`);
  const pages = new Set<number>();
  let lastPage = 0;
  for (const b of doc.blocks ?? []) if (b.t === 'page') pages.add(b.n);
  (doc.blocks ?? []).forEach((b, i) => {
    const where = `block ${i + 1} (${b.t})`;
    if (!BLOCKS.includes(b.t)) { out.push(`${id} ${where}: unknown block type`); return; }
    if (b.t === 'page') {
      if (!Number.isInteger(b.n) || b.n <= lastPage) out.push(`${id} ${where}: page markers are whole numbers, each after the one before`);
      else lastPage = b.n;
      return;
    }
    if (b.t === 'list') {
      if (b.title) pair(where + ' title', b.title);
      if (!b.items?.length) out.push(`${id} ${where}: a list needs items`);
      (b.items ?? []).forEach((it, k) => {
        pair(`${where} item ${k + 1}`, it);
        if (it.page !== undefined && !pages.has(it.page)) out.push(`${id} ${where} item ${k + 1}: page ${it.page} has no page marker`);
      });
      return;
    }
    pair(where, b);
    if (b.t === 'ayah' && b.ar && !/^﴿[^]*﴾$/.test(b.ar.trim())) out.push(`${id} ${where}: an āyah is written in ﴿ ﴾`);
    if ('quotes' in b && (b.t !== 'p' || b.quotes !== false)) out.push(`${id} ${where}: quotes can only be false, on a paragraph`);
    if (b.t === 'quote' && b.verse && typeof b.ar === 'string' && b.ar.trim()) {
      const bayts = stanzas(b.ar);
      if (bayts.some((h) => h.length !== 2)) out.push(`${id} ${where}: verse is written bayt by bayt, its two hemistichs on two lines and a blank line after it`);
      else if (typeof b.en === 'string' && stanzas(b.en).length !== bayts.length) out.push(`${id} ${where}: the English has ${stanzas(b.en).length} stanzas for ${bayts.length} bayts; part them with a blank line`);
    }
    if ('start' in b && (b.t !== 'quote' || !b.verse || !Number.isInteger(b.start) || (b.start as number) < 1)) out.push(`${id} ${where}: start numbers a verse quote's bayts, from a whole number`);
    if ((b.t === 'ayah' || b.t === 'quote' || b.t === 'p') && b.ref) pair(where + ' ref', b.ref);
  });
  // footnotes: every [^n] has its note, and every note is marked once
  const marked = new Map<number, number>();
  for (const b of doc.blocks ?? []) {
    if (b.t === 'page') continue;
    const texts = b.t === 'list' ? [b.title?.en, ...(b.items ?? []).map((it) => it.en)] : [b.en, 'ref' in b ? b.ref?.en : undefined];
    for (const t of texts) for (const [, n] of (t ?? '').matchAll(/\[\^(\d+)\]/g)) marked.set(Number(n), (marked.get(Number(n)) ?? 0) + 1);
  }
  const notes = doc.notes ?? [];
  notes.forEach((n, i) => {
    if (typeof n !== 'string' || !n.trim()) out.push(`${id} note ${i + 1}: is empty`);
    if (marked.get(i + 1) !== 1) out.push(`${id} note ${i + 1}: should be marked [^${i + 1}] once in the text, not ${marked.get(i + 1) ?? 0} times`);
  });
  for (const n of marked.keys()) if (n < 1 || n > notes.length) out.push(`${id}: [^${n}] has no note`);
  if (doc.blocks?.[0] && !['part', 'head', 'list'].includes(doc.blocks[0].t)) out.push(`${id}: should open with a part, a heading or its summary`);
  return out;
}
