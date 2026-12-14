# content/

The first import of each matn, bundled into the worker. A matn listed in
`index.ts` whose text is not stored yet is stored from its file here the
first time the API is asked for it (`src/worker/seed.ts`), so its text is
live on the deploy that adds it. The write is create-only: once a copy is
stored in R2 (`data/poem/<id>.json`) that copy is the live text, edited in
`/not-an-admin`, and the file here is not updated. It is a starting point, not the
current version.

| File | Matn | Source |
| --- | --- | --- |
| `zad-al-huffaz.json` | Zād al-Ḥuffāẓ (`/zad-al-huffaz`) | *Zād al-Ḥuffāẓ: Provision for the Memorisers*, Abdullah Badat's commentary on two poems of Shaykh Dr Waleed Idris al-Meneese (Athar Publishing). The verse text, the translations and the commentary are the book's. The word-by-word meanings follow the commentary's own word studies. |
| `siyasah-shariyyah.json` | As-Subul al-Marʿiyyah fī as-Siyāsah ash-Sharʿiyyah (`/siyasah-shariyyah`) | *The Islamic Version of Politics*, Abdullah Badat's translation and presentation of Shaykh Dr Waleed Idris al-Meneese's commentary on his own 43-bayt poem. The verse text, the verse translations and the commentary are the book's; the word-by-word meanings are written for this site. |
| `durar-walidiyyah.json` | Al-Durar al-Walīdiyyah (`/durar-walidiyyah`) | *al-Durar al-Walīdiyyah*, Abdullah Badat's collection of 44 poems by Shaykh Dr Waleed ibn Idris al-Meneese in three abwāb, with his explanation and commentary. Verse text, titles, translations and commentary are the book's (tables as lists); the word-by-word meanings are written for this site. |
| `karamat-al-awliya.json` | Karāmāt al-Awliyāʾ (`/karamat-al-awliya`) | *Karāmāt al-Awliyāʾ: The Miracles of the Righteous*, Abdullah Badat's annotated translation of the Shaykh's 41-bayt poem on the karāmāt of the awliyāʾ (Athar Publishing; the cover calls the poem *Fayḍ al-Raḥmāt*), from the translator's Word file. The verse text is the book's, from its per-bayt boxes, checked against the book's printed poem: where they differ the printed poem is followed (bayt 16 تَكُونُ, 31 خُبَيْبِ, 39 بِالْمَكْرُمَاتِ), with marks it has and the boxes lack restored (1 الْمُرْتَجِي, 3 الْوَلِيِّ, 5 رَبِّي, 6 قِسْمَانِ), sukūn written ۡ and the silent alif ۟ as in the site's other poems. Translations, word notes ("Arabic Insights") and commentary are the book's; the commentary is set out with the site's explanation styles: the translator's foreword and the Basmalah under bayt 1, the conclusion under bayt 41, each "Translator's Reflection" and the footnoted "Living this bayt" after the bayt's commentary, other footnotes as citations or, for the longer accounts, after the paragraph they belong to, and the comparison table as a numbered list. The book's two infographics repeat its text and are left out. The word-by-word meanings are written for this site. |

`lectures/` holds the written lectures and khuṭbahs (`lectures/index.ts`
lists them): unlike a matn they are built into their page, `/lectures/<id>`,
so a change to one is a deploy.

| File | Lecture | Source |
| --- | --- | --- |
| `lectures/qaswat-al-qalb.json` | Qaswat al-Qalb, Hardness of the Heart: Its Causes, Signs and Cure, a book (`/lectures/qaswat-al-qalb`) | The Shaykh's booklet (Islamic University of Minnesota Press, first edition, 1436 AH / 2015; 18 pages), transcribed from the PDF's page images (its embedded text is garbled), fully vowelled, with a US-English translation written for this site under each block. Its contents list heads the text and its three parts head its sections; each cause and remedy, marked ✱ or numbered in the book, has a short sub-heading in the book's own words. Besides the vowels: صلى الله عليه وسلم as ﷺ; āyāt in ﴿ ﴾ and quotations in « », with the book's footnote references under them (the repeated Aḥmad 7787 for its "سبق تخريجه"); misprints read as قسا for قسى, يطرأ for يطرؤ, دينهن for دينهم, بغيًّا for بغية, فإنْ for فأنْ, فإنَّ for the answer's bare إنَّ, and عبد الله بن عمرو for the copy's بن عمر on «الراحمون يرحمهم الرحمن». |
| `lectures/sunan-eid-al-fitr.json` | Sunan ʿĪd al-Fiṭr, The Sunnahs of ʿĪd al-Fiṭr (`/lectures/sunan-eid-al-fitr`) | The Shaykh's Arabic (from almenesi.com; first khuṭbah only), fully vowelled, with a US-English translation written for this site under each block. Besides the vowels: ﷺ restored after النبي and رسول الله, and رضي الله عنه after Ibn Masʿūd, where the copy had lost the site's glyphs; the three āyāt in ﴿ ﴾ with references under them; quotations in « »; paragraphs holding an āyah or a quotation split around it. Its seven summary points head its sections. |
| `lectures/hikam-al-siyam.json` | Ḥikam al-Ṣiyām wa Ādābuh, The Wisdom and Etiquette of Fasting (`/lectures/hikam-al-siyam`) | The Shaykh's Arabic (from almenesi.com; both khuṭbahs), fully vowelled, with a US-English translation written for this site under each block. Besides the vowels: ﷺ restored where the copy had lost the site's glyph; the five āyāt in ﴿ ﴾ with references under them; quotations in « »; in the summary, الحكم read الحلم (as point 7 has it), ويدعوا read ويدعو, and ثمرات read تمرات (as the etiquette's point 4 has it). |
| `lectures/fadail-ramadan.json` | Faḍāʾil Ramaḍān, The Virtues of Ramadan (`/lectures/fadail-ramadan`) | The Shaykh's Arabic (from almenesi.com; both khuṭbahs), fully vowelled, with a US-English translation written for this site under each block. Besides the vowels: ﷺ restored where the copy had lost the site's glyph, the two āyāt (al-Baqarah 2:185, al-Ḥāqqah 69:24) written in the site's ordinary script with their references under them, quotations in « », the poem's kashīdas dropped and its lines set one hemistich each, and two long paragraphs split at their own sentence breaks. The khuṭbah's five summary points head its sections. |
| `lectures/husn-al-khuluq.json` | Ḥusn al-Khuluq, Good Character (`/lectures/husn-al-khuluq`) | The Shaykh's Arabic (from almenesi.com; first khuṭbah only), fully vowelled, with a US-English translation written for this site under each block. Besides the vowels: ﷺ and رضي الله عنه restored where the copy had lost the site's glyphs, ﴿ ﴾ and references added to al-Qalam 68:4 and al-ʿAnkabūt 29:69, quotations set in « », أحسانكم read أحاسنكم (as in al-Tirmidhī), تعلى read تعالى, and "من الأخلاق ذميمة" read "من أخلاق ذميمة". The khuṭbah's six summary points head its sections. |
| `lectures/ahwal-al-qulub.json` | Aḥwāl al-Qulūb, Conditions of the Hearts, khuṭbah no. 1630 (`/lectures/ahwal-al-qulub`) | The Shaykh's Arabic (from almenesi.com, first khuṭbah only; the second is marked there as not provided) paired with Ahmed Abuelyaman's English translation. Arabic as given, with ﷺ restored where the copy had lost it, ﴿ ﴾ around the āyāt, references moved under their quotations (verse numbers supplied; al-Isrāʾ 36 for the copy's "2"), and one long paragraph split at its own sentence breaks. English: his wording in house style (Allah, ﷺ, transliterations, US spelling, typos; al-Baqarah 2:74 for his 73; "side" for "face" and "our hearts" for "my heart", as the Arabic has them). The few lines his translation leaves out (al-Nūr 24:48–49, the saying of the Salaf, "To proceed", "O Allah, āmīn") were translated for this site. The khuṭbah's three summary points head its sections. |
| `lectures/al-qabul.json` | al-Qabūl, a Friday khuṭbah (`/lectures/al-qabul`) | The Shaykh's text, prepared and delivered at the AMJA Imams' Conference in Dallas, 15 Rabīʿ al-Awwal 1448 AH. The Arabic is his, with typographic tidy-ups only (three missing or stray stops and spaces, and the muṣḥaf vowels on Āl ʿImrān 36); the US-English translation under each paragraph is written for this site. |
| `lectures/al-iman-bil-yawm-al-akhir.json` … `lectures/khitam-mashahid-al-qiyamah.json` (ten files, listed in order in `index.ts`) | Silsilat Khuṭab ʿan al-Yawm al-Ākhir, the Shaykh's ten khuṭbahs on the Last Day (`/lectures/<id>`, "The Last Day, n of 10") | The Shaykh's book of that name (Islamic University of Minnesota Press; 76 pages, undated), each khuṭbah with its first and second parts, with a US-English translation written for this site under each block. The Arabic was rebuilt from the PDF's own text, letter by letter from each glyph's position (its embedded text order is scrambled), so it is the book's, fully vowelled as printed; a missing final vowel was added where the grammar settles it, and marks lost in extraction or misprinted were put back from the printed page (e.g. النَّاسُ for النَّاَّسُ, لَا نَظْمَأُ for ل انَظْمَأُ, دُولَارٍ for دُوَلارٍ). The āyāt are set in the book in the King Fahd Complex's muṣḥaf fonts; each was identified word by word from those fonts against the Qurʾān.com word data and written in the site's ordinary vowelled script, without pause marks, and every one of the 144 was then read beside the printed page. Quotations in « », references under āyāt in the book's form; English āyāt follow Sahih International, trimmed to the words quoted. |

`quran/` holds the Qurʾān section's data (`docs/quran-recitation.md`):

| File | What | Source |
| --- | --- | --- |
| `quran/kfgqpc-hafs.json` | The Qurʾān's text, Uthmani script with pause marks, rubʿ and sajdah signs; each sūrah's basmalah line; where each of the muṣḥaf's 604 pages begins, [sūrah, āyah]; where each of its 15-line pages' lines begins, [āyah, word] per sūrah | The King Fahd Glorious Qurʾān Printing Complex, Madinah (qurancomplex.gov.sa/fonts): its Ḥafṣ package 3.0, `KFGQPC Hafs V30.docx` (the file records the document's SHA-256). Verbatim: `tools/quran-text/kfgqpc.py` only cuts the document into āyāt at its ۝ marks and reads its page and line breaks (the document is set line for line as the Complex's current 15-line print). |
| `quran/line-widths.json` | How wide each of those lines is in the Complex's typeface, in ems, so the page can fill each line to its measure | Measured in Chromium by `tools/quran-text/line-widths.ts`; records the font's SHA-256, and the tests fail if the font, text or lines change without it being run again |
| `quran/recitation.json` | The Shaykh's recitation: where each sūrah's audio is and when each āyah begins and ends | Written by `scripts/quran-timings.ts` from `tools/quran-align`'s output, checked by ear where it flags an āyah |

The text is set in the Complex's own typeface from the same package,
`public/fonts/quran/KFGQPC-Hafs-V30.ttf` (`KFGQPC Hafs V30.ttf`, renamed
only). Its licence, inside the font, lets anyone use, copy and distribute it
free of charge, but not sell, modify or convert it: it is served exactly as
published, never subset or turned into WOFF2.

English house style for these texts: the familiar Arabic terms stay in
Arabic rather than being translated, wherever the Arabic uses them: ṣalāh,
duʿāʾ, dhikr, īmān, taqwā, Jannah, Jahannam, Shayṭān, ṣadaqah, tawbah,
istighfār, dunyā, Ākhirah, nifāq, ikhlāṣ, riyāʾ, ṣabr, shukr, nawāfil, fitnah
(fitan), ummah, masjid (masājid), Jumuʿah, ḥajj, suḥūr, Laylat al-Qadr; the
honorifics too: ʿazza wa jall, subḥānahu wa taʿālā, Allah taʿālā, raḍiya
Allāhu ʿanhu (ʿanhā, ʿanhumā, ʿanhum), ʿalayhi al-salām, raḥimahu Allāh, ﷺ;
and Ammā baʿd. Plain words with an everyday English equivalent stay English
(fasting, reward, believer, the Companions, the Fire). In English-only view a
paragraph shows the Arabic of the āyāt and aḥādīth it quotes; mark one
`"quotes": false` when its « » hold only words being explained or a saying
that is neither.

To store one on a site (it is checked first, and nothing is sent without
`--write`):

```bash
ASL_PASSWORD=… node scripts/import.ts --file content/zad-al-huffaz.json --write
```

Or load the file at `/not-an-admin/import`, which accepts a finished `.json`.
