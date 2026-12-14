# The Qurʾān recitation

The Qurʾān section (`/quran`, `/quran/<n>`) plays the Shaykh's recitation of
the whole Qurʾān, one audio file per sūrah, with the text following him āyah
by āyah. Three things make it up:

| What | Where | Changes by |
| --- | --- | --- |
| The text: the King Fahd Complex's Ḥafṣ text (version 3.0) with its pause marks, verbatim, and its 604 pages of 15 lines | `content/quran/kfgqpc-hafs.json`, set in the Complex's typeface (`public/fonts/quran/`) | never edited; a new version from the Complex is converted again with `tools/quran-text/kfgqpc.py`, and the font is never altered (its licence) |
| How wide each line is in that typeface | `content/quran/line-widths.json` | `node tools/quran-text/line-widths.ts`, whenever the text, its lines or the font change (the tests say so) |
| The sūrahs' names, āyah counts, Makkī/Madanī, juzʾ | `src/quran/surahs.ts` | code |
| When each āyah starts and ends in each sūrah's file | `content/quran/recitation.json` | `scripts/quran-timings.ts`, from the aligner |
| The audio, one file per sūrah | R2, `quran/menesi/v<k>/NNN.m4a`, served at `/media/quran/…` | uploading; a new encoding goes to a new `v<k>` |

The section is shown: all 114 sūrahs are recited and uploaded. (Before
that it was hidden, with `hidden` on the `quran` section in
`src/config/sections.ts`.) A build with the development fixture
(`npm run dev:example`, the tests) plays `fixtures/quran/` (tones, not a
recitation) instead.

## Bringing in the recordings

1. **Encode** the originals (any format ffmpeg reads, one per sūrah, the
   sūrah's number first in each name) into what the app plays: AAC, mono,
   64 kb/s, loudness evened out.

   ```bash
   tools/quran-align/encode.sh /path/to/originals /path/to/encoded
   ```

2. **Align** the encoded files, never the originals: the timings must belong
   to the bytes that are uploaded. About 40 minutes for the whole khatmah on
   four cores; resumable. Setup is in `tools/quran-align/README.md`.

   ```bash
   cd tools/quran-align
   nohup .venv/bin/python batch_align.py /path/to/encoded /path/to/timings > /path/to/timings/batch.log 2>&1 &
   ```

3. **Review.** Check the āyāt in `/path/to/timings/review.tsv`, `high`
   priority first. What review of all 114 sūrahs found:
   * an āyah of letter names alone (الٓمٓ, حمٓ, طسٓمٓ …) is always flagged and
     is almost always right: confirm it sits between the basmalah and a pause;
   * a melodic opening (سَبَّحَ لِلَّهِ …) flags as a text mismatch and is right;
   * the flags rarely catch the one real fault, an āyah that starts a word
     late because the aligner chose a short gap over a longer pause inside the
     āyah before. Find those with `tools/hidden_pause.py <audio> <NNN.json>`
     and confirm each with `tools/peek.py`, the window starting inside the
     hidden pause (about 1 in 1,000 boundaries);
   * the same fault once came from a ghunnah: the quiet nasal of an āyah's
     first word (وَكُنَّا, 74:46) read as the pause before it, so the start
     fell a second late. `tools/peek.py` from the real pause shows the word
     beginning there;
   * a steady low sound before a start, after edited-in silence, is room tone,
     not his voice.

   Fix a wrong boundary in that sūrah's `NNN.json` by hand, and say why in a
   `corrections` list in the same file.

4. **Write the timings** into the site:

   ```bash
   node scripts/quran-timings.ts --timings /path/to/timings --audio /path/to/encoded
   ```

5. **Upload** the encoded files. The worker takes them at
   `PUT /api/quran-audio/<key>`, create-only, gated by its `QURAN_UPLOAD_TOKEN`
   secret (or the admin password); the script sends every timed sūrah the
   site does not serve yet, after checking each file is the one that was
   timed, and can be run again after a failure:

   ```bash
   npx wrangler secret put QURAN_UPLOAD_TOKEN     # once; any long random string
   QURAN_UPLOAD_TOKEN=… node scripts/quran-upload.ts --audio /path/to/encoded
   ```

   Deploy the timings (step 4) and upload in either order: a sūrah whose
   file is not up yet says so when played.

   While the section is still hidden, the recited sūrahs can already be
   opened by their address (`/quran`, `/quran/1`): built for checking,
   `noindex`, and linked from nowhere.

6. **Show the section**: remove the `hidden` line of the `quran` section in
   `src/config/sections.ts`, check, test and deploy. The User Guide's Qurʾān
   section and the sitemap entries appear with it.

A sūrah without timings is shown as text alone, so the recitation can go live
in parts. Re-encoding a sūrah means a new `v<k>` folder for the whole
recitation (or at least a new file name), because a served file is cached as
immutable.
