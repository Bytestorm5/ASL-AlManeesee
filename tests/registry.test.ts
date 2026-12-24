import { describe, expect, it } from 'vitest';
import { ALL_POEMS, POEMS, audioSetsOf, getAudioSet, poemsIn, registryProblems } from '../src/poems/index.ts';
import { LECTURES, lectureDate, lectureHref, lectureKind, lectureProblems, lectureSection, lectureTextProblems, lecturesIn, stanzas } from '../src/lectures/index.ts';
import { LECTURE_TEXTS } from '../content/lectures/index.ts';
import type { LectureText } from '../src/lectures/types.ts';
import { parsePdfKey, pdfFileName } from '../src/shared/media.ts';
import { SECTIONS, SHOWN_SECTIONS, isListSection, type TextSectionId } from '../src/config/sections.ts';
import { REGISTRY } from '../src/poems/registry.ts';

describe('poem registry', () => {
  it('has no problems', () => {
    expect(registryProblems(REGISTRY)).toEqual([]);
    expect(registryProblems(ALL_POEMS)).toEqual([]);
  });
  it('keeps drafts off the reader-facing list', () => {
    expect(POEMS.some((p) => p.draft)).toBe(false);
  });
  it('gives each edition its own recording set', () => {
    const ex = ALL_POEMS.find((p) => p.id === 'example')!;
    expect(audioSetsOf(ex).map((s) => s.id)).toEqual(['example', 'example-n2']);
    expect(getAudioSet('example-n2')?.nuskha).toBe(2);
  });
  it('rejects ids that would collide with a route or an edition set', () => {
    const base = ALL_POEMS.find((p) => p.id === 'example')!;
    expect(registryProblems([{ ...base, id: 'admin' }]).join()).toMatch(/collides/);
    expect(registryProblems([{ ...base, id: 'foo-n2' }]).join()).toMatch(/reserved for edition/);
  });
});

describe('sections', () => {
  it('puts every listed matn in exactly one text section', () => {
    expect(poemsIn('mutun').length + poemsIn('shuruh').length).toBe(POEMS.length);
  });
  it('keeps a matn off the sections\' own addresses', () => {
    const base = POEMS[0]!;
    for (const id of ['lectures', 'shuruh', 'mutun', 'khutab', 'kutub', 'khutbahs', 'books']) expect(registryProblems([{ ...base, id }]).join()).toMatch(/collides/);
  });
  it('hides no published matn: a hidden section holds none', () => {
    for (const s of SECTIONS.filter((x) => x.hidden)) {
      expect(isListSection(s) ? lecturesIn(s.id).length : poemsIn(s.id as TextSectionId).length, `${s.id} is hidden`).toBe(0);
    }
    expect(SHOWN_SECTIONS.length).toBeGreaterThan(0);
  });
});

describe('lectures', () => {
  it('the registry is valid', () => {
    expect(lectureProblems()).toEqual([]);
    expect(LECTURES.length).toBeGreaterThanOrEqual(0);
  });
  it('refuses a malformed lecture', () => {
    const l = { id: 'Bad Id', title: '', date: '15/01/2026', media: { kind: 'youtube' as const, url: 'http://example.com' } };
    const probs = lectureProblems([l, { ...l, id: 'ok-id' }, { ...l, id: 'ok-id' }]).join('\n');
    for (const want of ['lowercase', 'title', 'yyyy-mm-dd', 'https://', 'YouTube', 'listed twice']) expect(probs).toContain(want);
    expect(lectureProblems([{ id: 'no-media', title: 'Nothing to open' }]).join()).toMatch(/needs media, or written/);
  });
  it('takes a year alone for a book, and shows it as the year', () => {
    const book = { id: 'a-book', title: 'A Book', kind: 'book' as const, date: '2015', written: true };
    expect(lectureProblems([book])).toEqual([]);
    expect(lectureProblems([{ ...book, date: '15' }]).join()).toMatch(/yyyy-mm-dd/);
    expect(lectureDate('2015')).toBe('2015');
    expect(lectureKind(book)).toBe('Book');
  });
  it('takes a PDF only as the PDFs tool stores it, its own, with its size', () => {
    const book = { id: 'a-book', title: 'A Book', kind: 'book' as const, written: true };
    const url = '/media/pdf/lectures/a-book/v2/A-Book.pdf';
    expect(lectureProblems([{ ...book, pdf: { url, bytes: 1234 } }])).toEqual([]);
    for (const bad of ['/pdf/lectures/A-Book.pdf', 'https://example.com/a.pdf', '/media/pdf/lectures/a-book/A-Book.pdf',
      '/media/pdf/lectures/a-book/v1/../x.pdf', '/media/pdf/lectures/a-book/v1/A Book.pdf', '/media/pdf/lectures/a-book/v1/a.doc'])
      expect(lectureProblems([{ ...book, pdf: { url: bad, bytes: 1 } }]).join()).toMatch(/pdf\.url must be/);
    expect(lectureProblems([{ ...book, pdf: { url: '/media/pdf/lectures/b-book/v1/B.pdf', bytes: 1 } }]).join()).toMatch(/b-book's PDF/);
    expect(lectureProblems([{ ...book, pdf: { url, bytes: 0 } }]).join()).toMatch(/pdf\.bytes/);
  });
  it('names an uploaded PDF safely', () => {
    expect(pdfFileName('The Ramadan Gatherings.PDF')).toBe('The-Ramadan-Gatherings.pdf');
    expect(pdfFileName('al-Majālis (2nd ed.).pdf')).toBe('al-Majalis-2nd-ed.pdf');
    expect(pdfFileName('../../etc/passwd')).toBe('etc-passwd.pdf');
    expect(pdfFileName('المجالس.pdf')).toBeNull();
    expect(parsePdfKey('pdf/lectures/a-book/v3/A-Book.pdf')).toEqual({ lecture: 'a-book', version: 3, file: 'A-Book.pdf' });
    for (const k of ['pdf/lectures/a-book/v0/A.pdf', 'pdf/lectures/A_Book/v1/A.pdf', 'pdf/lectures/a-book/v1/sub/A.pdf', 'mutun/a/1/b/c.mp3'])
      expect(parsePdfKey(k)).toBeNull();
  });
  it('puts every entry in the one section its kind belongs to', () => {
    for (const k of ['khutbah', 'lesson', 'lecture', 'book'] as const) {
      expect(SECTIONS.filter((s) => s.list?.kinds.includes(k)).length, k).toBe(1);
    }
    for (const l of LECTURES) expect(lectureSection(l).list.kinds).toContain(l.kind ?? 'lecture');
    expect(lecturesIn('khutab').every((l) => l.kind === 'khutbah')).toBe(true);
    expect(lecturesIn('kutub').every((l) => l.kind === 'book')).toBe(true);
  });
  it('lists lectures by date, newest first, undated last', () => {
    const dates = LECTURES.map((l) => l.date ?? '');
    const dated = dates.filter(Boolean);
    expect(dated).toEqual([...dated].sort().reverse());
    expect(dates.slice(dated.length).every((d) => !d)).toBe(true);
  });
  it('every written lecture has its text, and every text its entry', () => {
    const written = LECTURES.filter((l) => l.written).map((l) => l.id).sort();
    expect(Object.keys(LECTURE_TEXTS).sort()).toEqual(written);
    for (const l of LECTURES.filter((x) => x.written)) expect(lectureHref(l)).toBe('/lectures/' + l.id);
  });
  it('each written text is whole: Arabic with English under every block', () => {
    for (const [id, doc] of Object.entries(LECTURE_TEXTS)) expect(lectureTextProblems(id, doc)).toEqual([]);
  });
  it('refuses a text with a missing or mixed-up translation', () => {
    const doc = {
      title: { ar: 'القبول', en: 'Acceptance' }, byline: [],
      blocks: [
        { t: 'p' as const, ar: 'إن الحمد لله', en: '' },
        { t: 'ayah' as const, ar: 'يا أيها الذين آمنوا', en: 'O you who believe' },
        { t: 'quote' as const, ar: 'لا حول ولا قوة إلا بالله', en: 'لا حول' },
      ],
    };
    const probs = lectureTextProblems('x', doc).join('\n');
    for (const want of ['needs its English', '﴿ ﴾', 'Arabic letters in the English', 'open with a part, a heading or its summary']) expect(probs).toContain(want);
  });
  it('lets a translation stand without its Arabic, if it names its translator', () => {
    const doc = { title: { ar: 'أحوال القلوب', en: 'Conditions of the Hearts' }, languages: 'en' as const, byline: [{ en: 'By the Shaykh' }],
      blocks: [{ t: 'head' as const, en: 'A heading' }, { t: 'ayah' as const, en: '“An āyah”', ref: { en: 'al-Isrāʾ 17:36' } }, { t: 'list' as const, items: [{ en: 'A point' }] }] };
    expect(lectureTextProblems('x', { ...doc, translator: 'A Translator' })).toEqual([]);
    expect(lectureTextProblems('x', doc).join()).toMatch(/names its translator/);
    expect(lectureTextProblems('x', { ...doc, translator: 'T', languages: undefined }).join()).toMatch(/needs its Arabic/);
  });
  it('sets verse bayt by bayt: two hemistichs, a blank line, and the English in as many stanzas', () => {
    expect(stanzas('صدر أول\nعجز أول\n\n\nصدر ثان\n عجز ثان \n')).toEqual([['صدر أول', 'عجز أول'], ['صدر ثان', 'عجز ثان']]);
    const verse = (ar: string, en: string) => ({
      title: { ar: 'عُنْوَانٌ', en: 'A Title' }, byline: [],
      blocks: [{ t: 'head', ar: 'بَابٌ', en: 'A Section' }, { t: 'quote', verse: true, ar, en }],
    } as LectureText);
    expect(lectureTextProblems('x', verse('صدر أول\nعجز أول\n\nصدر ثان\nعجز ثان', 'One…\n…two\n\nThree…\n…four'))).toEqual([]);
    // a bayt run into one line, or two bayts with no blank line between
    expect(lectureTextProblems('x', verse('صدر أولعجز أول\n\nصدر ثان\nعجز ثان', 'One\n\nTwo')).join()).toMatch(/bayt by bayt/);
    expect(lectureTextProblems('x', verse('صدر أول\nعجز أول\nصدر ثان\nعجز ثان', 'One\n\nTwo')).join()).toMatch(/bayt by bayt/);
    expect(lectureTextProblems('x', verse('صدر أول\nعجز أول\n\nصدر ثان\nعجز ثان', 'One…\n…two\nThree…\n…four')).join()).toMatch(/1 stanzas for 2 bayts/);
  });
  it('numbers a poem\'s bayts, and links a book\'s contents only to the pages it marks', () => {
    const book = (blocks: unknown[]) => ({ title: { ar: 'عُنْوَانٌ', en: 'A Title' }, byline: [], blocks } as LectureText);
    const contents = (page: number) => ({ t: 'list', title: { ar: 'المحتويات', en: 'Contents' }, items: [{ ar: 'بَابٌ', en: 'A Section', page }] });
    const poem = (start: unknown) => ({ t: 'quote', verse: true, start, ar: 'صدر أول\nعجز أول\n\nصدر ثان\nعجز ثان', en: 'One\n\nTwo' });
    expect(lectureTextProblems('x', book([contents(3), { t: 'page', n: 3 }, poem(1), { t: 'page', n: 4 }, poem(3)]))).toEqual([]);
    expect(lectureTextProblems('x', book([contents(5), { t: 'page', n: 3 }, poem(1)])).join()).toMatch(/page 5 has no page marker/);
    expect(lectureTextProblems('x', book([contents(3), { t: 'page', n: 3 }, { t: 'page', n: 3 }])).join()).toMatch(/each after the one before/);
    expect(lectureTextProblems('x', book([contents(3), { t: 'page', n: 3 }, poem(0)])).join()).toMatch(/start numbers a verse quote/);
    expect(lectureTextProblems('x', book([contents(3), { t: 'page', n: 3 }, { t: 'p', ar: 'كَلَامٌ', en: 'Words.', start: 2 }])).join()).toMatch(/start numbers a verse quote/);
    // an Arabic word quoted in the English is fine
    expect(lectureTextProblems('x', book([contents(3), { t: 'page', n: 3 }, { t: 'p', ar: 'كَلَامٌ', en: 'The word (كَلَام, kalām) means speech.' }]))).toEqual([]);
  });
  it('matches each footnote with its one mark in the English', () => {
    const doc = {
      title: { ar: 'عُنْوَانٌ', en: 'A Title' }, byline: [],
      blocks: [{ t: 'head', ar: 'بَابٌ', en: 'A Section' }, { t: 'p', ar: 'كَلَامٌ', en: 'Words.[^1] More.[^3]' }],
      notes: ['A note.', 'An unmarked note.'],
    } as LectureText;
    const probs = lectureTextProblems('x', doc).join('\n');
    expect(probs).toContain('note 2: should be marked [^2] once');
    expect(probs).toContain('[^3] has no note');
    expect(probs).not.toContain('note 1:');
    expect(lectureTextProblems('x', { ...doc, blocks: [{ t: 'head', ar: 'بَابٌ', en: 'A Section' }, { t: 'p', ar: 'كَلَامٌ', en: 'Words.[^1] More.[^2]' }] })).toEqual([]);
  });
});
