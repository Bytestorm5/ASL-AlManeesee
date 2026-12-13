# quran-align: āyah timings for a recited sūrah, on CPU

`align.py` takes one audio file of a sūrah (Ḥafṣ ʿan ʿĀṣim) and writes the start and end time of
every āyah, plus the opening (istiʿādhah / basmalah) when there is one, and a QA report that says
which āyāt a person should listen to. `batch_align.py` does a whole khatmah, resumably.

## Setup (once)

```bash
sudo apt-get install -y ffmpeg            # audio decoding
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt  # numpy + onnxruntime
.venv/bin/python fetch_assets.py           # model (175 MB) + Tanzil text into ./assets
```

## One file

```bash
.venv/bin/python align.py 067.mp3 67 --out 067.json      # also writes 067.qa.json
```

`067.json`:

```json
{"surah": 67, "audio": "067.mp3", "duration": 362.8,
 "intro": {"start": 0.1, "end": 6.46, "parts": [
     {"part": "istiadha", "start": 0.2, "end": 3.47, "text": "أَعُوذُ بِٱللَّهِ مِنَ ٱلشَّيْطَٰنِ ٱلرَّجِيمِ", "score": 0.69},
     {"part": "basmalah", "start": 3.72, "end": 6.46, "text": "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", "score": 0.97}]},
 "ayahs": [{"ayah": 1, "start": 6.89, "end": 14.76}, {"ayah": 2, "start": 15.53, "end": 23.21}, ...]}
```

* `start` is where the reciter's voice begins and `end` is where it stops, in seconds. Between two
  āyāt there is usually a pause. To highlight continuously, keep āyah k lit until āyah k+1 starts.
  `--lead 0.1` starts every āyah 0.1 s before the voice, but never before the previous āyah's end.
  That is close to quran.com's own convention (see below).
* `intro` runs from the first sound to the last sound before āyah 1. `parts` says which formulas
  were recognised (the istiʿādhah's words are matched one by one, so the long form, the short form
  and *min hamzihi…* are all covered). It is `null` when āyah 1 is the first thing in the file.
* al-Fātiḥah: the basmalah is āyah 1, so only an istiʿādhah can be an intro. al-Tawbah has no
  basmalah, so only an istiʿādhah can be an intro.

## A whole khatmah, in the background, resumable

Put the 114 files in one folder, named by sūrah number (`001.mp3`, `1.mp3` or `001 al-Fatiha.m4a`:
the first number in the name is taken). Then:

```bash
cd /path/to/quran-align
mkdir -p /data/timings
nohup .venv/bin/python batch_align.py /data/khatmah /data/timings > /data/timings/batch.log 2>&1 &
tail -f /data/timings/progress.log         # one line per sūrah
```

If it stops (crash, reboot, Ctrl-C), run the same `nohup …` line again. Finished sūrahs are
skipped: a sūrah counts as done when its outputs exist and were made from the same input file
(same size and mtime). A lock file stops two runs from sharing one output folder. Use
`--only 2 3 4` to do some sūrahs, or `--force` to redo them. At the end it writes:

* `NNN.json` and `NNN.qa.json` for each sūrah;
* `review.tsv`, the listening list: every flagged āyah in the khatmah, `high` priority first
  (sūrah, āyah, start, end, confidence, flags, file), plus an `info` row for every file where no
  opening was recognised;
* `summary.json`, with totals, the intro found per sūrah, and the speed.

By default two sūrahs run at once (`--jobs 2`, 2 threads each), about 55× real time on 4 cores, so roughly 30–40 minutes for 26 hours of audio (see Speed).

## QA report (`NNN.qa.json`)

Per āyah:

| field | meaning |
|---|---|
| `confidence` | 0..1, the minimum of the alignment score, 1 − text mismatch and √(boundary-word score); halved if the duration is implausible |
| `score` | geometric mean of the CTC posterior of each letter/mark of the āyah at its aligned frame |
| `boundary_words` | score of the words on both sides of the āyah's start (its first word, the previous āyah's last word) |
| `cer` | letter error rate between what the model hears inside [start, end] and the āyah's text |
| `duration_ratio` | duration ÷ (spoken length × the reciter's median seconds per letter in this file); muqaṭṭaʿāt count as letter names |
| `pause_before` | the start was snapped to a real pause (false = joined to the previous āyah, waṣl) |
| `repeated_words` | words the reciter went back and read again |
| `priority` | `high`: two or more flags, or confidence < 0.15. Listen to these first; every real error in validation was here (0.7 % of āyāt). `low`: one flag (another 2 %) |
| `flags` | reasons to listen (below) |
| `info` | facts that are not a problem: `repeat` (re-reading inside the āyah), `no_pause_before` |

Flags: `low_alignment_score` (score < 0.45), `weak_boundary_word` (< 0.15), `text_mismatch`
(cer > 0.35), `implausible_duration` (ratio outside 0.5–2.0), `overlap`, `repeat_across_ayahs`
(the reciter went back from one āyah into the previous one, so the boundary is a judgement call),
`opening_not_recognised` (on āyah 1: more than 1.5 s of speech before it that is neither istiʿādhah
nor basmalah), `missing`.

To check a flagged āyah, listen to it, or print what the model hears:
`.venv/bin/python tools/peek.py 002.mp3 3080 3095`.

## How it works

1. **Audio.** ffmpeg decodes to 16 kHz mono. An energy detector, with levels set per file, finds
   pauses. The file is cut at every pause ≥ 0.35 s (chunks of 1.5–20 s), so the chunks look like
   the one-āyah clips the model was trained on. That matters (see "Model quirks").
2. **Acoustic model.** [mrmuminov/quran-fastconformer-ctc-ar](https://huggingface.co/mrmuminov/quran-fastconformer-ctc-ar)
   is a 109M-parameter FastConformer CTC model fine-tuned on 28 reciters (EveryAyah, 740 h) with a
   character vocabulary equal to the *diacritised Uthmani* text. The aligner runs its int8 ONNX export with a
   numpy re-implementation of NeMo's mel front end (`AcousticModel.features`). Output is 25 frames
   per second. Alafasy, Minshawi and Sudais were held out of its fine-tuning (but its NVIDIA base
   encoder may have heard EveryAyah, so treat the other-reciter numbers as optimistic).
3. **Text.** Tanzil Uthmani, verbatim: it is the model's own vocabulary, so there is no lossy
   normalisation. The basmalah Tanzil puts in front of āyah 1 is removed. Tatweel before a dagger
   alif is made optional, because the training text sometimes has it. This is the aligner's text
   only: the site shows the King Fahd Complex's (`content/quran/kfgqpc-hafs.json`). Both number the
   āyāt the same way (the Kufan count, 6,236), and the timings are by āyah number, so they hold
   for either.
4. **Forced alignment.** A Viterbi over a CTC graph of the whole sūrah, banded to 2,048 states that
   follow the best state, so memory and time are linear in the audio length (al-Baqarah: 25 s, 0.4 GB).
   The graph adds:
   * istiʿādhah (long form, every word skippable) + basmalah (skippable) before āyah 1;
   * a *filler* state before and after the recitation, which absorbs at a fixed cost anything that
     is not Qurʾān text: an announcement, a duʿāʾ, *ṣadaqa-llāhu-l-ʿaẓīm*, noise;
   * optional spaces between words;
   * **jump-back arcs**: from the end of a word back to the start of any of the 6 words before it,
     also into the previous āyah, at a fixed penalty. This models a reciter who stops and re-reads.
     On real Alafasy audio it finds his re-reading of «فَمَن يُجِيرُ ٱلْكَٰفِرِينَ» in 67:28.
5. **Boundaries.** Each boundary goes to the longest pause between the previous āyah's last aligned
   letter and the next āyah's first aligned letter. The start is the pause's end (voice onset) and
   the previous end is the pause's start. With no pause (waṣl), the CTC letter time minus 80 ms is
   used. When a reciter goes back across a boundary, the next āyah starts at its *first* entry.
6. **QA**, as above.

### Model quirks found while validating, and what the code does about them

* **A ghost basmalah.** The model's training text put the basmalah in front of every āyah 1, even
  where the audio has none. So on a chunk that opens on āyah 1 it often "hears" a basmalah over
  the first words. The code does three things. It gives the opening's units their own chunks (cuts
  at every pause). It accepts a basmalah only if it matches cleanly (score ≥ 0.85) or is followed
  by a pause. And when an intro part is rejected and no pause separates it from āyah 1, its time
  goes to āyah 1.
* **An istiʿādhah the model ignores** when it shares a chunk with the basmalah. If more than 1.5 s
  of speech before āyah 1 is left unexplained, the opening gets a chunk of its own and the file is
  re-aligned. This affects only the first seconds and costs one more Viterbi pass.
* Alafasy's melodic al-Fātiḥah gets low posteriors in places. The timings are still right, but
  these āyāt are flagged.

## Accuracy (validation in `results/final/`; rerun with `run_validation.sh`)

The reference is quran.com's per-verse `timestamp_from`
(`/api/v4/chapter_recitations/{id}/{surah}?segments=true`). quran.com's files were assembled from
one-āyah clips and contain no istiʿādhah or basmalah. Their āyah 1 starts at 0.0 (the cut), and
every `timestamp_from` is a splice point *inside the pause*, somewhere before the voice. align.py's
`start` is where the voice begins. So two numbers are reported:

* **raw**: |mine − quran.com| in seconds;
* **speech**: seconds of *recitation* (non-silent audio) between the two boundaries. This is what a
  listener would see highlighted under the wrong āyah; two boundaries in the same pause score 0.

Alafasy (recitation 7), āyah 1 excluded (its reference is the file start):

| sūrah | āyāt | audio | × real time | raw median | raw p95 | raw max | raw > 0.5 s | raw > 1 s | speech max |
|---|---|---|---|---|---|---|---|---|---|
| 1 al-Fātiḥah | 7 | 0.8 min | 30 | 0.06 | 0.08 | 0.09 | 0 | 0 | 0.00 |
| 112 al-Ikhlāṣ | 4 | 0.2 min | 31 | 0.04 | 0.04 | 0.04 | 0 | 0 | 0.00 |
| 67 al-Mulk | 30 | 7.4 min | 38 | 0.09 | 0.14 | 0.14 | 0 | 0 | 0.00 |
| 36 Yā-Sīn | 83 | 17.6 min | 38 | 0.10 | 0.18 | 0.23 | 0 | 0 | 0.00 |
| 18 al-Kahf | 110 | 33.3 min | 38 | 0.10 | 0.20 | 0.47 | 0 | 0 | 0.06 |
| 9 al-Tawbah | 129 | 60.4 min | 39 | 0.06 | 0.18 | 1.42 | 1 | 1 | 0.15 |
| 2 al-Baqarah | 286 | 121.1 min | 38 | 0.14 | 0.22 | 2.36 | 3 | 2 | 0.06 |
| **all (635 boundaries)** | 649 | 4.0 h | 38 | 0.11 | 0.21 | 2.36 | 4 | 3 | 0.15 |

All four raw misses over 0.5 s are boundaries where quran.com's splice sits at the start of a long
silence and the voice comes 0.75–2.4 s later. 2:142 and 2:253 begin juz' 2 and 3, with 2.4 s and
1.2 s of digital silence; the others are 2:204 and 9:56. Āyah 1 against the file start is +0.08 to
+0.49 s, i.e. the leading silence. The median +0.1 s is the same convention: quran.com's boundary
sits a median 0.11 s before Alafasy's voice.

Every set. Errors are start errors in seconds, āyah 1 excluded. *Bad* means more than 0.5 s of
recitation under the wrong āyah, or an āyah missing from the audio.

| set | āyāt | hours | × RT | raw median | raw p95 | raw max | speech p95 | speech max | flagged | bad | bad flagged |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Alafasy, quran.com files (1 112 67 36 18 9 2) | 649 | 4.01 | 38 | 0.11 | 0.21 | 2.36 | 0.00 | 0.15 | 8 | 0 | – |
| Alafasy, classic files with basmalah / istiʿādhah (112 67 36 18 9) | 356 | 1.99 | 40 | 0.09 | 0.21 | 1.42 | 0.00 | 0.23 | 14 | 1 | 1 |
| Alafasy + spliced istiʿādhah (1 67 36 9) | 249 | 1.45 | 45 | 0.09 | 0.17 | 0.39 | 0.00 | 0.03 | 4 | 0 | – |
| Alafasy + 16 inserted re-readings, 4 across a boundary (67 36) | 113 | 0.43 | 46 | 0.10 | 0.18 | 0.23 | 0.00 | 0.14 | 12 | 0 | – |
| Alafasy, broken: an āyah cut out / replaced (67 36) | 113 | 0.41 | 46 | 0.10 | 0.17 | 0.23 | 0.00 | 0.00 | 6 | 2 | 2 |
| Husary murattal, r6 (1 67 36 18 9) | 359 | 2.83 | 43 | 0.73 | 1.79 | 2.56 | 0.00 | 0.11 | 11 | 0 | – |
| Minshawi murattal, r9 (same) | 359 | 1.87 | 39 | 0.52 | 0.85 | 1.71 | 0.00 | 0.01 | 7 | 0 | – |
| Shuraym, r10 (fast; same) | 359 | 1.21 | 37 | 0.21 | 0.45 | 0.74 | 0.00 | 0.13 | 9 | 0 | – |
| Sudais, r3 (same) | 359 | 1.39 | 36 | 0.21 | 0.45 | 1.24 | 0.00 | 0.28 | 7 | 0 | – |
| ʿAbd al-Bāsiṭ murattal, r2 (same) | 359 | 1.94 | 41 | 0.60 | 1.47 | 2.31 | 0.14 | 0.49 | 9 | 0 | – |
| **all** | **3275** | **17.5** | | | | | | | **87** | **3** | **3** |

For the slower reciters the raw numbers measure the convention, not the alignment. quran.com's
boundary sits a median 0.73 s (Husary), 0.59 s (ʿAbd al-Bāsiṭ), 0.52 s (Minshawi) and 0.20 s
(Sudais, Shuraym) before the voice, between a third and three quarters of the way through the
pause (`results/final/convention.txt`). In ʿAbd al-Bāsiṭ's worst cases (−0.4 to −0.5 s),
quran.com's cut falls *inside* the first word.

**QA flags against real errors.** The 3,275 āyāt contain 3 real errors: classic 18:1 (a basmalah
ghost, 0.9 s of speech misplaced) and the two damaged āyāt. All 3 are flagged, each with 3–4
flags. 87 āyāt (2.7 %) carry a flag, 23 of them (0.7 %) at `priority: high`, and all 3 errors are
among the high ones. On correct āyāt the flags that fire are mostly `text_mismatch` (51),
`weak_boundary_word` (25) and `low_alignment_score` (14), typically on melodic passages, the first
āyah of a file, and re-readings. In the intro sets an istiʿādhah and basmalah were found in every
file that has them; the classic al-Mulk file turned out to have both. Sahl Yāsīn's files (real
istiʿādhah + basmalah, no reference timings) give the same result: istiʿādhah and basmalah found,
and āyah 1 where the model's transcript puts it.

## Speed (4 vCPUs, no GPU)

| | × real time |
|---|---|
| FastConformer int8 acoustic model (used) | 54 |
| same model, fp32 weights (`tools/dequantize_onnx.py`): identical timings | 37 |
| wav2vec2-large-xlsr-53 Qurʾān CTC (315M, 4-bit ONNX), for comparison | 7.7 |
| align.py, one file, 4 threads (decode + model + Viterbi + QA) | ~38 |
| batch_align.py, 2 jobs × 2 threads (default) | ~55 |

A 26-hour khatmah therefore takes about 30–40 minutes. al-Baqarah peaks at about 2 GB of RAM per job.

## Risks with a new reciter (read before trusting a run)

* **Unseen voice and room.** The model was fine-tuned on 28 professional studio reciters. A
  scholar's own recordings (other microphone, room echo, noise, an older voice) will give lower
  posteriors, and so more flags. The boundaries mostly rest on pauses, so they degrade less than
  the scores do. Check `review.tsv` after the first few sūrahs. If dozens of āyāt per sūrah are
  flagged, the thresholds need re-calibrating on a few hand-checked sūrahs.
* **Pauses.** Starts snap to silences found by an energy detector with per-file levels. With
  steady background noise, music, or echo that fills the pauses, starts fall back to CTC times
  (about ±0.1–0.3 s) and show `no_pause_before`.
* **The opening.** The model sometimes "hears" a basmalah at the start of āyah 1, or ignores an
  istiʿādhah that shares a chunk with the basmalah. Both are handled, but this is where the one
  remaining real error came from (classic 18:1, flagged). Expect `opening_not_recognised` or a
  flagged āyah 1 now and then, especially before muqaṭṭaʿāt (الٓمٓ, يسٓ …), and listen to the first
  seconds of those files.
* **Anything that is not the text, in the middle.** The filler states sit only before and after
  the recitation. Commentary, a duʿāʾ, a cough fit, or a restart from far back (more than 6 words,
  e.g. re-reading a whole āyah) in the middle of a file is not modelled. It will distort nearby
  boundaries, and usually show as `text_mismatch` / `implausible_duration`.
* **Re-reading across a boundary** is handled (the next āyah starts at its first entry) and flagged
  `repeat_across_ayahs`, because where to switch the highlight is then a choice.
* **The text is Ḥafṣ (Tanzil Uthmani).** A different riwāyah, or a mismatch between the file and
  its number (e.g. a file named 067 that holds sūrah 68), shows up as many flags. Check that the
  file numbering matches.
* **The quran.com convention.** quran.com starts an āyah inside the pause before it; align.py
  starts it at the voice. If the app should switch earlier, use `--lead`, or switch at the
  previous āyah's `end`.
* **Licence.** The model is CC-BY-4.0 (credit mrmuminov and NVIDIA). The Tanzil text must stay
  unmodified and keep its notice.

## Files

* `align.py`: everything for one file (CLI and library: `align()`, `AcousticModel`).
* `batch_align.py`: folder runner (resumable, `review.tsv`).
* `fetch_assets.py`: downloads the model (pinned revision, SHA-256 checked) and the Tanzil text.
* `validate.py`, `run_validation.sh`, `tools/fetch_gt.py`, `tools/make_test_sets.py`,
  `tools/summarize.py`: validation.
* `tools/peek.py`: what the model hears in a stretch of audio.
* `tools/hidden_pause.py`: boundaries that may start a word late (a longer pause hidden in the
  āyah before than the gap chosen); confirm each with `tools/peek.py`.
* `tools/dequantize_onnx.py`: optional fp32 variant of the model (same accuracy here, slower).

## Licences

Model: CC-BY-4.0 (mrmuminov, derived from NVIDIA `stt_ar_fastconformer_hybrid_large_pcd_v1.0`;
credit NVIDIA). Qurʾān text: Tanzil (tanzil.net), CC BY 3.0, used unmodified; keep its notice.
