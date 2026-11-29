# The Qurʾān recitation

The Qurʾān section (`/quran`, `/quran/<n>`) plays the Shaykh's recitation of
the whole Qurʾān, one audio file per sūrah, with the text following him āyah
by āyah. Three things make it up:

| What | Where | Changes by |
| --- | --- | --- |
| The text: Tanzil's Uthmani text with its pause marks, kept verbatim with its notice | `content/quran/quran-uthmani.txt` (+ the muṣḥaf's page starts, `pages.json`) | never edited; Tanzil's terms forbid changing it |
| The sūrahs' names, āyah counts, Makkī/Madanī, juzʾ | `src/quran/surahs.ts` | code |
| When each āyah starts and ends in each sūrah's file | `content/quran/recitation.json` | `scripts/quran-timings.ts`, from the aligner |
| The audio, one file per sūrah | R2, `quran/menesi/v<k>/NNN.m4a`, served at `/media/quran/…` | uploading; a new encoding goes to a new `v<k>` |

The section stays hidden (`hidden` in `src/config/sections.ts`; its pages
forward to Home) until the recitation is uploaded. A build with the
development fixture (`npm run dev:example`, the tests) shows it, playing
`fixtures/quran/` (tones, not a recitation).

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

3. **Listen** to the āyāt in `/path/to/timings/review.tsv`, `high` priority
   first (typically under 1% of āyāt). Fix any wrong boundary in that sūrah's
   `NNN.json` by hand.

4. **Write the timings** into the site:

   ```bash
   node scripts/quran-timings.ts --timings /path/to/timings --audio /path/to/encoded
   ```

5. **Upload** the encoded files to R2 under the folder `content/quran/recitation.json`
   names (`audio`, e.g. `quran/menesi/v1/`), with content type `audio/mp4`:

   ```bash
   npx wrangler r2 object put asl-almaneesee/quran/menesi/v1/001.m4a --file /path/to/encoded/001.m4a --content-type audio/mp4 --remote
   ```

6. **Show the section**: remove the `hidden` line of the `quran` section in
   `src/config/sections.ts`, check, test and deploy. The User Guide's Qurʾān
   section and the sitemap entries appear with it.

A sūrah without timings is shown as text alone, so the recitation can go live
in parts. Re-encoding a sūrah means a new `v<k>` folder for the whole
recitation (or at least a new file name), because a served file is cached as
immutable.
