"""The King Fahd Complex's Ḥafṣ text → content/quran/kfgqpc-hafs.json.

    python3 -I tools/quran-text/kfgqpc.py "KFGQPC Hafs V30.docx" content/quran/kfgqpc-hafs.json

The King Fahd Glorious Qurʾān Printing Complex (KFGQPC) publishes its Ḥafṣ
text with its Uthmanic Ḥafṣ typeface at https://qurancomplex.gov.sa/fonts
(package hafs-3.0.zip: KFGQPC Hafs V30.docx and KFGQPC Hafs V30.ttf). The
document is the whole muṣḥaf in order: each sūrah's title (سُورَةُ …), its
basmalah on a line of its own (not in al-Fātiḥah, where it is āyah 1, nor in
al-Tawbah), then its text, every āyah closed by a no-break space, ۝ and its
number in Arabic digits. A page break is the next page of the Complex's
604-page muṣḥaf, and a line break the next of its lines: fifteen to a page
(eight on the first two), a sūrah's title and its basmalah a line each, so
each line begins and ends where the printed muṣḥaf's does.

The text is kept exactly as the document writes it, character for character;
it is only cut at those marks. Each sūrah's lines are kept as where each one
begins, [āyah, word], the word counted from 0 in the āyah's text split at its
spaces. The run checks what it reads: every āyah number in sequence, the 114
sūrahs and 6,236 āyāt, the 604 pages, no page break inside an āyah (each of
the muṣḥaf's pages begins with an āyah), and fifteen lines to every page."""
import hashlib, json, re, sys, zipfile

src, out_path = sys.argv[1], sys.argv[2]
raw = open(src, 'rb').read()
xml = zipfile.ZipFile(src).read('word/document.xml').decode('utf-8')
DIGITS = str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789')


def letters(t):
    """The basmalah line is told by its letters, whatever its marks."""
    return re.sub(r'[^ء-يٱ]', '', t)


surahs, pages = [], []
page_pending = True  # page 1 begins with the first āyah
page_lines = [0]     # the lines on each page, its titles and basmalahs too


def page_break():
    global page_pending
    page_pending = True
    page_lines.append(0)


def take_text(text, cur):
    """A paragraph of a sūrah's āyāt, its line breaks as \\n and page breaks as \\f."""
    global page_pending
    line_pending = True  # a paragraph begins a line
    parts = re.split(' ۝([٠-٩]+)', text)
    for i in range(0, len(parts) - 1, 2):
        body, num = parts[i], int(parts[i + 1].translate(DIGITS))
        if '\f' in body:
            before, after = body.rsplit('\f', 1)
            if before.replace('\n', '').strip():
                raise SystemExit(f'a page break inside {cur["n"]}:{num}')
            body, line_pending = after, True
            page_break()
        if num != len(cur['ayat']) + 1:
            raise SystemExit(f'sūrah {cur["n"]}: āyah {num} where {len(cur["ayat"]) + 1} was expected')
        if page_pending:
            pages.append([cur['n'], num])
            page_pending = False
        words = []
        for k, piece in enumerate(body.split('\n')):
            if k > 0:
                line_pending = True
            ws = [w for w in piece.split(' ') if w]
            if ws and line_pending:
                cur['lines'].append([num, len(words)])
                page_lines[-1] += 1
                line_pending = False
            words += ws
        text_ = ' '.join(words)
        if text_ != body.replace('\n', '').strip():
            raise SystemExit(f'{cur["n"]}:{num}: its words are not set apart by single spaces')
        cur['ayat'].append(text_)
    tail = parts[-1]
    if '\f' in tail:
        page_break()
    if tail.replace('\f', '').strip():
        raise SystemExit(f'text after the last āyah mark in sūrah {cur["n"]}')


for para in re.findall(r'<w:p[ >].*?</w:p>', xml, re.S):
    # the paragraph's text, its page breaks as \f and its line breaks as \n, in document order
    text = ''.join('\f' if m.group(1) else '\n' if m.group(2) else m.group(3) for m in re.finditer(
        r'(<w:br [^>]*w:type="page"[^>]*/>)|(<w:br/>)|<w:t(?: [^>]*)?>([^<]*)</w:t>', para))
    plain = text.replace('\f', '').replace('\n', '')
    if not plain.strip() or ('۝' not in plain and (plain.startswith('سُورَةُ ') or (
            surahs and not surahs[-1]['ayat'] and surahs[0]['ayat'] and letters(plain) == letters(surahs[0]['ayat'][0])))):
        # an empty paragraph, a sūrah's title or its basmalah: a line of its own
        if '\f' in text:
            page_break()
        if not plain.strip():
            continue
        page_lines[-1] += 1
        if plain.startswith('سُورَةُ '):
            surahs.append({'n': len(surahs) + 1, 'basmalah': None, 'ayat': [], 'lines': []})
        else:
            surahs[-1]['basmalah'] = plain.strip()
        continue
    take_text(text, surahs[-1])

total = sum(len(s['ayat']) for s in surahs)
if len(surahs) != 114 or total != 6236 or len(pages) != 604:
    raise SystemExit(f'read {len(surahs)} sūrahs, {total} āyāt, {len(pages)} pages')
page_lines = [k for k in page_lines if k]
if len(page_lines) != 604 or page_lines[:2] != [8, 8] or any(k != 15 for k in page_lines[2:]):
    raise SystemExit(f'lines per page: {page_lines[:3]} … ({len(page_lines)} pages)')
if [s['n'] for s in surahs if not s['basmalah']] != [1, 9]:
    raise SystemExit('a sūrah other than al-Fātiḥah and al-Tawbah has no basmalah line')

data = {
    'source': {
        'name': 'King Fahd Glorious Qurʾān Printing Complex',
        'url': 'https://qurancomplex.gov.sa/fonts',
        'version': 'Ḥafṣ, version 3.0',
        'file': 'KFGQPC Hafs V30.docx',
        'sha256': hashlib.sha256(raw).hexdigest(),
    },
    'surahs': [{'basmalah': s['basmalah'], 'ayat': s['ayat'], 'lines': s['lines']} for s in surahs],
    'pages': pages,
}
with open(out_path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    f.write('\n')
print(f'{len(surahs)} sūrahs, {total} āyāt, {len(pages)} pages of {sum(page_lines)} lines → {out_path}')
