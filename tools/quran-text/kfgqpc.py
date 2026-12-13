"""The King Fahd Complex's Ḥafṣ text → content/quran/kfgqpc-hafs.json.

    python3 -I tools/quran-text/kfgqpc.py "KFGQPC Hafs V30.docx" content/quran/kfgqpc-hafs.json

The King Fahd Glorious Qurʾān Printing Complex (KFGQPC) publishes its Ḥafṣ
text with its Uthmanic Ḥafṣ typeface at https://qurancomplex.gov.sa/fonts
(package hafs-3.0.zip: KFGQPC Hafs V30.docx and KFGQPC Hafs V30.ttf). The
document is the whole muṣḥaf in order: each sūrah's title (سُورَةُ …), its
basmalah on a line of its own (not in al-Fātiḥah, where it is āyah 1, nor in
al-Tawbah), then its text, every āyah closed by a no-break space, ۝ and its
number in Arabic digits. A page break is the next page of the Complex's
604-page muṣḥaf.

The text is kept exactly as the document writes it, character for character;
it is only cut at those marks. The run checks what it reads: every āyah
number in sequence, the 114 sūrahs and 6,236 āyāt, the 604 pages, and no page
break inside an āyah (each of the muṣḥaf's pages begins with an āyah)."""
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


def take_text(text, cur):
    global page_pending
    parts = re.split(' ۝([٠-٩]+)', text)
    for i in range(0, len(parts) - 1, 2):
        body, num = parts[i], int(parts[i + 1].translate(DIGITS))
        if '\f' in body:
            before, after = body.rsplit('\f', 1)
            if before.strip():
                raise SystemExit(f'a page break inside {cur["n"]}:{num}')
            page_pending, body = True, after
        if num != len(cur['ayat']) + 1:
            raise SystemExit(f'sūrah {cur["n"]}: āyah {num} where {len(cur["ayat"]) + 1} was expected')
        if page_pending:
            pages.append([cur['n'], num])
            page_pending = False
        cur['ayat'].append(body.strip())
    tail = parts[-1]
    if '\f' in tail:
        page_pending = True
    if tail.replace('\f', '').strip():
        raise SystemExit(f'text after the last āyah mark in sūrah {cur["n"]}')


for para in re.findall(r'<w:p[ >].*?</w:p>', xml, re.S):
    # the paragraph's text, with its page breaks as \f, in document order
    text = ''.join('\f' if m.group(1) else m.group(2) for m in re.finditer(
        r'(<w:br [^>]*w:type="page"[^>]*/>)|<w:t(?: [^>]*)?>([^<]*)</w:t>', para))
    plain = text.replace('\f', '')
    if not plain.strip():
        page_pending = page_pending or '\f' in text
        continue
    if plain.startswith('سُورَةُ ') and '۝' not in plain:
        page_pending = page_pending or '\f' in text
        surahs.append({'n': len(surahs) + 1, 'basmalah': None, 'ayat': []})
        continue
    cur = surahs[-1]
    if not cur['ayat'] and '۝' not in plain and surahs[0]['ayat'] and letters(plain) == letters(surahs[0]['ayat'][0]):
        page_pending = page_pending or '\f' in text
        cur['basmalah'] = plain.strip()
        continue
    take_text(text, cur)

total = sum(len(s['ayat']) for s in surahs)
if len(surahs) != 114 or total != 6236 or len(pages) != 604:
    raise SystemExit(f'read {len(surahs)} sūrahs, {total} āyāt, {len(pages)} pages')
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
    'surahs': [{'basmalah': s['basmalah'], 'ayat': s['ayat']} for s in surahs],
    'pages': pages,
}
with open(out_path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    f.write('\n')
print(f'{len(surahs)} sūrahs, {total} āyāt, {len(pages)} pages → {out_path}')
