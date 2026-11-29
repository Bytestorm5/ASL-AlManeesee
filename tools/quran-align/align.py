#!/usr/bin/env python3
"""Find the start and end time of every ayah in a recited surah (CPU only).

    python3 align.py <audio file> <surah number> [--out timings.json] [--qa qa.json]

Method
  1. ffmpeg decodes the audio to 16 kHz mono. An energy detector finds the pauses, and the audio is
     cut at every pause of 0.35 s or more (no chunk over 20 s), so chunks look like the one-ayah clips
     the acoustic model was trained on.
  2. A character-level CTC model for Quran recitation (FastConformer, 109M parameters, trained on
     Uthmani text with diacritics; ONNX int8) gives 25 log-posterior frames per second.
  3. The surah's Tanzil Uthmani text is forced-aligned to those frames by a banded Viterbi over a CTC
     graph that also has: an isti'adha and a basmalah whose words can each be skipped (al-Fatihah:
     isti'adha only, its basmalah is ayah 1; al-Tawbah: isti'adha only), optional spaces and tatweel,
     an optional filler before and after (anything that is not Quran text), and jump-back arcs that
     let the reciter go back up to 6 words and read them again, also across an ayah boundary.
  4. Each boundary goes to the edges of the longest pause between one ayah's last letter and the
     next ayah's first letter: start = where the voice begins, end = where it stops. A joined
     boundary (wasl, no pause) keeps the CTC time.
  5. Every ayah gets a confidence and flags; flagged ayat are the ones to listen to (see README).

Output (--out): {"surah", "audio", "duration", "intro": {"start", "end", "parts": [...]} | null,
                 "ayahs": [{"ayah": 1, "start": 12.34, "end": 20.10}, ...]}
QA report (--qa, default <out>.qa.json) plus a short summary on stderr.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import unicodedata
from dataclasses import dataclass, field

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "assets")
SR = 16000
HOP = 160                      # mel hop (10 ms)
FRAME = 0.04                   # one CTC output frame = 40 ms (8x subsampling, 2x upsampled head)
SAMPLES_PER_FRAME = 640
NEG = np.float32(-1e9)

AYAH_COUNTS = [7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
               112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53,
               89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12,
               12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26,
               30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6]

# Opening formulas. Their words are taken from the Tanzil text itself (16:98, 41:36, 113:1, 1:1) so
# that letters and marks are in exactly the order the acoustic model was trained on. Every intro
# word may be skipped, which covers no isti'adha, the short form, the long form (as-sami' al-'alim),
# "min hamzihi wa-nafkhihi wa-nafthihi", and a missing basmalah.
ISTIADHA_TAIL = "مِنْ هَمْزِهِۦ وَنَفْخِهِۦ وَنَفْثِهِۦ"   # not in the mushaf; one mark per letter


def opening_words(text_path: str | None = None) -> tuple[list[str], list[str]]:
    v16_98 = load_surah_text(16, text_path, strip_basmalah=True)[97].split()
    v41_36 = load_surah_text(41, text_path, strip_basmalah=True)[35].split()
    v113_1 = load_surah_text(113, text_path, strip_basmalah=True)[0].split()
    genitive = lambda w: w[:-1] + "\u0650" if w.endswith("\u064f") else w   # -u -> -i
    istiadha = [v113_1[1], v16_98[4], genitive(v41_36[-2]), genitive(v41_36[-1]),
                v16_98[5], v16_98[6], v16_98[7]] + ISTIADHA_TAIL.split()
    basmalah = load_surah_text(1, text_path)[0].split()
    return istiadha, basmalah


NON_JOINING = set("اأإآٱدذرزوؤةىءـ")   # letters after which the training text has no tatweel before ٰ
DAGGER_ALIF, TATWEEL = "ٰ", "ـ"


# ----------------------------------------------------------------------------------------------
# Text
# ----------------------------------------------------------------------------------------------
def load_surah_text(surah: int, path: str | None = None, strip_basmalah: bool = True) -> list[str]:
    """Return the ayat of a surah from Tanzil's Uthmani text (pipe format), without the basmalah
    that Tanzil prepends to ayah 1 of every surah except al-Fatihah and al-Tawbah."""
    path = path or os.path.join(ASSETS, "quran-uthmani.txt")
    ayat = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\n").lstrip("﻿")
            if not line or line.startswith("#"):
                continue
            s, a, t = line.split("|", 2)
            if int(s) == surah:
                ayat[int(a)] = t.strip()
    n = AYAH_COUNTS[surah - 1]
    if sorted(ayat) != list(range(1, n + 1)):
        raise ValueError(f"surah {surah}: text file has ayat {sorted(ayat)[:3]}…, expected 1..{n}")
    out = [ayat[i] for i in range(1, n + 1)]
    if strip_basmalah and surah not in (1, 9):
        # Tanzil writes the basmalah in front of ayah 1 (sometimes with a shadda on the ba, 95 and 97)
        words = out[0].split()
        if base_letters("".join(words[:4])) != base_letters("".join(ayat_1_1(path))):
            raise ValueError(f"surah {surah}: ayah 1 does not start with the basmalah")
        out[0] = " ".join(words[4:])
    return out


_BASMALAH_CACHE = {}


def ayat_1_1(path: str | None = None) -> list[str]:
    key = path or ""
    if key not in _BASMALAH_CACHE:
        _BASMALAH_CACHE[key] = load_surah_text(1, path, strip_basmalah=False)[0].split()
    return _BASMALAH_CACHE[key]


def base_letters(text: str) -> str:
    """Letters only (no harakat, Quranic marks, tatweel or spaces): used for lengths and CER."""
    return "".join(c for c in text if unicodedata.category(c) == "Lo" and c != TATWEEL)


HARAKAT = set(chr(c) for c in range(0x064B, 0x0653))
# muqatta'at letters are read by name; rough spoken length in letter-equivalents (madd lazim = 6)
LETTER_NAME_LEN = {"ا": 3, "ل": 6, "م": 6, "ر": 3, "ص": 6, "ك": 6, "ه": 3, "ي": 3, "ع": 6, "ط": 3, "س": 6,
                   "ح": 3, "ق": 6, "ن": 6}


def spoken_length(text: str) -> float:
    """Letters as recited, used for the expected-duration check. A word with no harakat at all is a
    group of muqatta'at letters (alif-lam-mim, ya-sin, ...), read letter by letter by name."""
    n = 0.0
    for w in text.split():
        if not (set(w) & HARAKAT):
            n += sum(LETTER_NAME_LEN.get(c, 3) for c in base_letters(w))
        else:
            n += len(base_letters(w))
    return n


# ----------------------------------------------------------------------------------------------
# Audio and acoustic model
# ----------------------------------------------------------------------------------------------
def load_audio(path: str) -> np.ndarray:
    cmd = ["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    raw = subprocess.run(cmd, check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def energy_db(wave: np.ndarray, hop: int = HOP, win: int = 400) -> np.ndarray:
    """Frame energy in dB, one value per 10 ms."""
    n = len(wave) // hop
    pad = np.pad(wave, (win // 2, win))
    c = np.concatenate([[0.0], np.cumsum(pad.astype(np.float64) ** 2)])
    idx = np.arange(n) * hop
    e = (c[idx + win] - c[idx]) / win
    return (10 * np.log10(e + 1e-10)).astype(np.float32)


class Vad:
    """Energy-based silence detector with levels set per file."""

    def __init__(self, wave: np.ndarray):
        self.db = energy_db(wave)
        speech = float(np.percentile(self.db, 95))
        floor = float(np.percentile(self.db, 5))
        self.speech, self.floor = speech, floor
        self.thr = max(floor + 0.35 * (speech - floor), speech - 40.0)
        self.silent = self.db < self.thr

    def pauses(self, min_len: float = 0.2) -> list[tuple[float, float]]:
        s = self.silent.astype(np.int8)
        d = np.diff(np.concatenate([[0], s, [0]]))
        starts, ends = np.flatnonzero(d == 1), np.flatnonzero(d == -1)
        return [(a * 0.01, b * 0.01) for a, b in zip(starts, ends) if (b - a) * 0.01 >= min_len]


def plan_chunks(n_samples: int, vad: Vad, max_len: float = 20.0, min_len: float = 8.0, mode: str = "pause",
                head: float = 60.0, unit_pause: float = 0.35, unit_min: float = 1.5,
                extra_cuts: list[float] | None = None) -> list[tuple[int, int]]:
    """Cut [0, n) into chunks for the acoustic model; cuts are multiples of one CTC frame.

    The model was trained on one-ayah clips, and it behaves best on chunks that look like that:
    mode "pause" cuts at every pause of at least `unit_pause` s (chunks shorter than `unit_min` s are
    merged into the next), mode "long" makes chunks of `min_len`..`max_len` s cut at the longest pause.
    In both modes a stretch longer than max_len is split at its best pause (or quietest point), and
    the first `head` seconds always use pause cuts, so that the isti'adha, the basmalah and ayah 1 each
    get their own chunk (the model "hears" a basmalah at the start of any chunk that opens on ayah 1
    unless the real one is in a chunk of its own)."""
    total = n_samples / SR
    pauses = vad.pauses(0.12)

    def split_long(a, b):
        out, start = [], a
        while b - start > max_len:
            lo, hi = start + min(min_len, max_len / 2), start + max_len
            cands = [(q - p, (p + q) / 2) for p, q in pauses if lo <= (p + q) / 2 <= hi]
            if cands:
                cut = max(cands, key=lambda x: (min(x[0], 0.6), x[1]))[1]
            else:  # no pause: cut at the quietest 80 ms
                i0, i1 = int(lo * 100), int(hi * 100)
                seg = np.convolve(vad.db[i0:i1], np.ones(8) / 8, mode="same")
                cut = (i0 + int(np.argmin(seg))) / 100
            out.append(cut)
            start = cut
        return out

    cuts = [0.0]
    unit_cuts = [(p + q) / 2 for p, q in pauses if q - p >= unit_pause and 0 < (p + q) / 2 < total]
    if mode == "pause":
        cand = unit_cuts
    else:
        cand = [c for c in unit_cuts if c <= head]
    forced = set(c for c in (extra_cuts or []) if 0.5 < c < total - 0.5)
    for c in sorted(set(cand) | forced):
        if c - cuts[-1] >= (0.5 if c in forced else unit_min):
            cuts.append(c)
    if mode != "pause":
        start = cuts[-1]
        cuts += split_long(start, total) if total - start > max_len else []
    full = [cuts[0]]
    for c in cuts[1:] + [total]:
        full += split_long(full[-1], c)
        full.append(c)
    edges = sorted({int(round(c * SR / SAMPLES_PER_FRAME)) * SAMPLES_PER_FRAME for c in full[:-1]} | {0})
    edges = [e for e in edges if e < n_samples] + [n_samples]
    merged = [edges[0]]
    for e in edges[1:]:     # no chunk under 1 s: merge it into the previous one
        if e - merged[-1] < SR and len(merged) > 1 and e != n_samples:
            continue
        if e == n_samples and e - merged[-1] < SR and len(merged) > 1:
            merged[-1] = e
            continue
        merged.append(e)
    return [(x, y) for x, y in zip(merged[:-1], merged[1:]) if y > x]


class AcousticModel:
    def __init__(self, model_path: str | None = None, threads: int | None = None):
        import onnxruntime as ort

        model_path = model_path or os.path.join(ASSETS, "model_int8.onnx")
        so = ort.SessionOptions()
        so.intra_op_num_threads = threads or os.cpu_count() or 4
        so.inter_op_num_threads = 1
        so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self.sess = ort.InferenceSession(model_path, so, providers=["CPUExecutionProvider"])
        self.vocab = json.load(open(os.path.join(os.path.dirname(model_path), "vocab.json"), encoding="utf-8"))
        self.blank = len(self.vocab)
        self.fb = np.fromfile(os.path.join(os.path.dirname(model_path), "fb.bin"), dtype=np.float32).reshape(80, 257)
        win = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(400) / 399)   # symmetric Hann(400), as NeMo
        self.win512 = np.zeros(512, np.float32)
        self.win512[56:456] = win

    def features(self, w: np.ndarray):
        """NeMo AudioToMelSpectrogramPreprocessor (preemph 0.97, Hann 400 in a 512 FFT, hop 160, power,
        Slaney mel 80, log(x+2^-24), per-feature normalisation; the last frame is padding)."""
        e = np.empty(len(w), np.float32)
        e[0] = w[0]
        e[1:] = w[1:] - 0.97 * w[:-1]
        L = len(w) // HOP
        n = L + 1
        p = np.pad(e, (256, 256 + 512))
        idx = np.arange(n)[:, None] * HOP + np.arange(512)[None, :]
        spec = np.fft.rfft(p[idx] * self.win512, axis=1)
        pw = (spec.real ** 2 + spec.imag ** 2).astype(np.float32)
        lm = np.log(pw @ self.fb.T + 2 ** -24)
        m = lm[:L].mean(0)
        sd = lm[:L].std(0, ddof=1) + 1e-5
        f = (lm - m) / sd
        f[L:] = 0
        return f.T[None].astype(np.float32), L

    def logprobs(self, w: np.ndarray) -> np.ndarray:
        f, L = self.features(w)
        lp, _ = self.sess.run(None, {"features": f, "lengths": np.array([L], dtype=np.int64)})
        return lp[0]

    def emissions(self, wave: np.ndarray, chunks: list[tuple[int, int]], upto: int | None = None,
                  reuse: tuple | None = None) -> np.ndarray:
        """Log-posteriors for the whole file (or its first `upto` frames) on one 40 ms grid (T x V+1).
        reuse=(old_chunks, old_emissions) copies the rows of chunks that did not change."""
        old = set(reuse[0]) if reuse else set()
        n_frames = int(np.ceil(len(wave) / SAMPLES_PER_FRAME)) if upto is None else upto
        out = np.empty((n_frames, self.blank + 1), np.float32)
        for a, b in chunks:
            seg = wave[a:b]
            fa = a // SAMPLES_PER_FRAME
            k = int(np.ceil((b - a) / SAMPLES_PER_FRAME))
            if fa >= len(out):
                break
            if (a, b) in old:
                out[fa:fa + k] = reuse[1][fa:fa + k]
                continue
            if b - a < 2 * SAMPLES_PER_FRAME * 4:     # too short for the model: call it silence
                out[fa:fa + k] = -30.0
                out[fa:fa + k, self.blank] = 0.0
                continue
            lp = self.logprobs(seg)
            if lp.shape[0] < k:
                lp = np.concatenate([lp, np.repeat(lp[-1:], k - lp.shape[0], 0)])
            out[fa:fa + k] = lp[:k][:max(0, len(out) - fa)]
        return out


# ----------------------------------------------------------------------------------------------
# Alignment graph
# ----------------------------------------------------------------------------------------------
@dataclass
class Word:
    text: str
    ayah: int            # 0 = intro, -1 = filler, k = ayah k
    part: str            # "istiadha" | "basmalah" | "ayah" | "filler"
    start_state: int = 0
    end_state: int = 0
    first_tok: int = 0
    last_tok: int = 0


@dataclass
class Graph:
    cols: np.ndarray            # [S] emission column of each state (blank on even states)
    allow2: np.ndarray          # [S] bool: arc from s-2
    allow3: np.ndarray          # [S] bool: arc from s-3 (skip an optional token)
    allow4: np.ndarray          # [S] bool: arc from s-4 (skip an optional token)
    tok_word: np.ndarray        # [N] word index of each token
    tok_kind: np.ndarray        # [N] 0 base letter, 4 mark, 1 space, 2 tatweel (optional), 3 filler
    words: list[Word]
    arc_src: np.ndarray         # sparse skip arcs (intro words): end of word i -> start of word j
    arc_dst: np.ndarray
    arc_pen: np.ndarray
    jb_dst: np.ndarray          # [J] start_state of words that can be re-entered
    jb_src: np.ndarray          # [J, M] end_state of words to come back from (-1 none)
    init: dict = field(default_factory=dict)   # state -> initial score
    finals: list = field(default_factory=list)


def build_graph(ayat: list[str], surah: int, vocab: list[str], intro: bool = True,
                jump_words: int = 6, skip_pen: float = 0.5, text_path: str | None = None) -> Graph:
    c2i = {c: i for i, c in enumerate(vocab)}
    blank = len(vocab)
    filler = blank + 1
    space = c2i[" "]
    words: list[Word] = []
    if intro:
        istiadha, basmalah = opening_words(text_path)
        words += [Word(t, 0, "istiadha") for t in istiadha]
        if surah not in (1, 9):      # al-Fatihah: the basmalah is ayah 1; al-Tawbah: none
            words += [Word(t, 0, "basmalah") for t in basmalah]
    for k, a in enumerate(ayat, 1):
        words += [Word(t, k, "ayah") for t in a.split()]

    toks, kinds, optional, tword = [], [], [], []

    def add(col, kind, opt, wi):
        toks.append(col); kinds.append(kind); optional.append(opt); tword.append(wi)

    # optional filler before and after the recitation: absorbs anything that is not Quran text
    words.insert(0, Word("<filler>", -1, "filler"))
    words.append(Word("<filler>", -1, "filler"))
    for wi, w in enumerate(words):
        if w.part == "filler":
            w.first_tok = len(toks)
            add(filler, 3, True, wi)
            w.last_tok = len(toks) - 1
            continue
        if wi > 1 and words[wi - 1].part != "filler":
            add(space, 1, True, wi - 1)           # separator belongs to the previous word
        w.first_tok = len(toks)
        prev_base = None
        for ch in w.text:
            if ch not in c2i:
                raise ValueError(f"character {ch!r} (U+{ord(ch):04X}) not in model vocabulary")
            if ch == DAGGER_ALIF and prev_base is not None and prev_base not in NON_JOINING:
                add(c2i[TATWEEL], 2, True, wi)       # training text often writes ـٰ
            is_letter = unicodedata.category(ch) == "Lo"
            add(c2i[ch], 0 if is_letter else 4, False, wi)
            if is_letter:
                prev_base = ch
        w.last_tok = len(toks) - 1

    N = len(toks)
    S = 2 * N + 1
    cols = np.full(S, blank, np.int32)
    cols[1::2] = toks
    opt = np.array(optional, bool)
    tok = np.array(toks)
    allow2 = np.zeros(S, bool)
    allow3 = np.zeros(S, bool)
    allow4 = np.zeros(S, bool)
    for j in range(N):
        s = 2 * j + 1
        if j >= 1 and tok[j] != tok[j - 1]:
            allow2[s] = True                         # token -> token, skipping the blank
        if j >= 1 and opt[j - 1]:
            allow3[s] = True                         # blank before optional token -> token
            if j >= 2 and tok[j] != tok[j - 2]:
                allow4[s] = True                     # token -> token over an optional token
        if opt[j]:
            allow2[s + 1] = True                     # blank -> blank over an optional token
    for w in words:
        w.start_state = 2 * w.first_tok
        w.end_state = 2 * (w.last_tok + 1)
    # skip arcs over intro words: from the end of word i (the leading filler or an intro word) to the
    # start of any later intro word or of the first ayah word, paying skip_pen per word passed over
    entry = [i for i, w in enumerate(words) if w.part in ("istiadha", "basmalah")]
    first_ayah = next(i for i, w in enumerate(words) if w.part == "ayah")
    a_src, a_dst, a_pen = [], [], []
    for i in [0] + entry:
        for j in entry + [first_ayah]:
            if j > i + 1:
                a_src.append(words[i].end_state)
                a_dst.append(words[j].start_state)
                a_pen.append(skip_pen * (j - i - 1))

    # jump-back arcs: from the end of word j back to the start of word i (i <= j < i+M), both
    # Quran words, j in the same ayah as i or in the next one.
    M = jump_words
    dst, src = [], []
    for i, w in enumerate(words):
        if w.part != "ayah":
            continue
        row = []
        for m in range(M):
            j = i + m
            if j < len(words) and words[j].part == "ayah" and words[j].ayah - w.ayah in (0, 1):
                row.append(words[j].end_state)
            else:
                row.append(-1)
        dst.append(w.start_state)
        src.append(row)
    g = Graph(cols, allow2, allow3, allow4, np.array(tword), np.array(kinds), words,
              np.array(a_src, np.int64), np.array(a_dst, np.int64), np.array(a_pen, np.float32),
              np.array(dst, np.int64), np.array(src, np.int64).reshape(-1, M))
    # start: before the leading filler, or at the start of any intro word / first ayah word,
    # paying the skip penalty for every intro word passed over
    g.init = {0: 0.0, 1: 0.0}
    n_skipped = 0
    for i, w in enumerate(words):
        if w.part in ("istiadha", "basmalah", "ayah"):
            g.init[w.start_state] = -skip_pen * n_skipped
            if w.part == "ayah":
                break
            n_skipped += 1
    last = words[-1]
    g.finals = [S - 1, 2 * last.first_tok + 1, 2 * last.first_tok, 2 * last.first_tok - 1]
    return g


# ----------------------------------------------------------------------------------------------
# Banded Viterbi
# ----------------------------------------------------------------------------------------------
def viterbi(em: np.ndarray, g: Graph, width: int = 2048, jump_pen: float = 12.0, filler_pen: float = 1.0):
    """Best path through the graph. The band of `width` states follows the best state (a quarter of
    it behind, three quarters ahead), so memory is T x width bytes and time is linear in T."""
    T = em.shape[0]
    S = len(g.cols)
    W = min(width, S)
    back = W // 4
    # emission matrix with a filler column: anything, at a fixed per-frame price
    filler_col = em.max(axis=1) - filler_pen
    E = np.concatenate([em, filler_col[:, None]], axis=1).astype(np.float32)
    bp = np.zeros((T, W), np.uint8)
    los = np.zeros(T, np.int64)
    arc_bp = {}                 # (t, dst) -> src for the few sparse skip arcs taken

    score = np.full(W, NEG, np.float32)
    for s, v in g.init.items():
        if s < W:
            score[s] = v
    score += E[0, g.cols[:W]]
    lo = 0
    cand = np.empty((5, W), np.float32)
    for t in range(1, T):
        best = lo + int(np.argmax(score))
        new_lo = lo
        if S > W:
            new_lo = int(min(max(lo, best - back), S - W))
        sh = new_lo - lo
        if sh:
            prev = np.full(W, NEG, np.float32)
            prev[:W - sh] = score[sh:]
        else:
            prev = score
        lo = new_lo
        hi = lo + W
        cand[0] = prev
        cand[1, 0] = NEG
        cand[1, 1:] = prev[:-1]
        cand[2, :2] = NEG
        cand[2, 2:] = np.where(g.allow2[lo + 2:hi], prev[:-2], NEG)
        cand[3, :3] = NEG
        cand[3, 3:] = np.where(g.allow3[lo + 3:hi], prev[:-3], NEG)
        cand[4, :4] = NEG
        cand[4, 4:] = np.where(g.allow4[lo + 4:hi], prev[:-4], NEG)
        code = np.argmax(cand, axis=0).astype(np.uint8)
        new = np.take_along_axis(cand, code[None].astype(np.int64), 0)[0]
        # skip arcs over intro words (only near the start of the file)
        if len(g.arc_src) and lo <= g.arc_src.max():
            m = (g.arc_src >= lo) & (g.arc_dst < hi)
            for a_s, a_d, a_p in zip(g.arc_src[m], g.arc_dst[m], g.arc_pen[m]):
                v = prev[a_s - lo] - a_p
                if v > new[a_d - lo]:
                    new[a_d - lo] = v
                    code[a_d - lo] = 5
                    arc_bp[(t, int(a_d))] = int(a_s)
        # jump-back arcs (re-reading): end of a later word -> start of word i
        i0, i1 = np.searchsorted(g.jb_dst, [lo, hi])
        if i1 > i0:
            src = g.jb_src[i0:i1]
            ok = (src >= lo) & (src < hi)
            vals = np.where(ok, prev[np.clip(src - lo, 0, W - 1)], NEG)
            mbest = np.argmax(vals, axis=1)
            v = vals[np.arange(len(vals)), mbest] - jump_pen
            d = g.jb_dst[i0:i1] - lo
            better = v > new[d]
            new[d[better]] = v[better]
            code[d[better]] = 6 + mbest[better].astype(np.uint8)
        new += E[t, g.cols[lo:hi]]
        new -= new.max()
        np.maximum(new, NEG, out=new)
        score = new
        bp[t] = code
        los[t] = lo
    # final state
    best_s, best_v = None, -np.inf
    for s in g.finals:
        if lo <= s < lo + W and score[s - lo] > best_v:
            best_s, best_v = s, score[s - lo]
    if best_s is None:
        best_s = lo + int(np.argmax(score))
    # backtrack
    jb_index = {int(d): k for k, d in enumerate(g.jb_dst)}
    path = np.empty(T, np.int64)
    s = best_s
    for t in range(T - 1, -1, -1):
        path[t] = s
        if t == 0:
            break
        c = int(bp[t, s - los[t]])
        if c <= 4:
            s = s - c
        elif c == 5:
            s = arc_bp[(t, s)]
        else:
            s = int(g.jb_src[jb_index[s], c - 6])
    return path, E


# ----------------------------------------------------------------------------------------------
# From path to ayah times
# ----------------------------------------------------------------------------------------------
def longest_pause(vad: Vad, t0: float, t1: float, min_len: float = 0.12) -> tuple[float, float] | None:
    """Longest silent run inside [t0, t1] (clipped to it), if it lasts at least min_len seconds."""
    i0, i1 = max(int(round(t0 / 0.01)), 0), min(int(round(t1 / 0.01)), len(vad.silent))
    if i1 - i0 < 1:
        return None
    sil = vad.silent[i0:i1].astype(np.int8)
    d = np.diff(np.concatenate([[0], sil, [0]]))
    st, en = np.flatnonzero(d == 1), np.flatnonzero(d == -1)
    if not len(st):
        return None
    k = int(np.argmax(en - st))
    if (en[k] - st[k]) * 0.01 < min_len:
        return None
    return (i0 + st[k]) * 0.01, (i0 + en[k]) * 0.01


def boundary(vad: Vad, prev_last: float, first: float, before: float = 0.6, after: float = 0.15):
    """Place the boundary between the previous unit's last letter (CTC) and this unit's first letter.
    The pause between them is the longest silence in [prev_last - 0.1, first + after] that does not begin
    more than `before`+ s before `first`... returns (end_of_previous, start_of_this, found_pause)."""
    lo = max(prev_last - 0.1, 0.0)
    hi = first + after
    p = longest_pause(vad, lo, hi)
    if p is None or p[1] < first - before - 2.0:
        return prev_last, first, False
    return p[0], p[1], True


def priority(flags: list[str], confidence: float) -> str | None:
    """'high': listen first (two or more flags, or confidence under 0.15; in validation every ayah with
    more than 0.5 s of recitation under the wrong ayah was 'high', and 0.7% of all ayat were);
    'low': one flag (another 2%); None: nothing to check."""
    if not flags:
        return None
    return "high" if len(flags) >= 2 or confidence < 0.15 else "low"


@dataclass
class Result:
    surah: int
    duration: float
    intro: dict | None
    ayahs: list[dict]
    qa: list[dict]
    summary: dict
    timings: dict


def ctc_greedy(em: np.ndarray, vocab: list[str]) -> list[tuple[int, str]]:
    ids = em.argmax(1)
    out, prev = [], -1
    blank = len(vocab)
    for t, i in enumerate(ids):
        if i != prev and i < blank:
            out.append((t, vocab[i]))
        prev = i
    return out


def edit_distance(a: str, b: str) -> int:
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, cb in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb))
        prev = cur
    return prev[-1]


def align(audio: str | np.ndarray, surah: int, model: AcousticModel | None = None, *, intro: bool = True,
          chunk: float = 20.0, width: int = 2048, jump_pen: float = 12.0, text_path: str | None = None,
          start_offset: float = -0.08, lead: float = 0.0, chunk_mode: str = "pause",
          verbose: bool = False) -> Result:
    tm = {}
    t0 = time.time()
    wave = load_audio(audio) if isinstance(audio, str) else audio
    dur = len(wave) / SR
    tm["decode"] = time.time() - t0
    model = model or AcousticModel()
    ayat = load_surah_text(surah, text_path)

    t1 = time.time()
    vad = Vad(wave)
    chunks = plan_chunks(len(wave), vad, chunk, min(chunk * 0.4, 8.0), mode=chunk_mode)
    em = model.emissions(wave, chunks)
    tm["acoustic"] = time.time() - t1

    g = build_graph(ayat, surah, model.vocab, intro=intro, text_path=text_path)

    def finish(em, chunks):
        t2 = time.time()
        path, E = viterbi(em, g, width=width, jump_pen=jump_pen)
        tm["viterbi"] = time.time() - t2

        t3 = time.time()
        is_tok = (path % 2) == 1
        tok_idx = np.where(is_tok, (path - 1) // 2, -1)
        word_of = np.where(is_tok, g.tok_word[np.clip(tok_idx, 0, None)], -1)
        kind = np.where(is_tok, g.tok_kind[np.clip(tok_idx, 0, None)], -1)
        speech_tok = is_tok & np.isin(kind, (0, 2, 4))      # letters, marks, tatweel
        letter_tok = is_tok & (kind == 0)                   # base letters: these carry the timing
        ayah_of_word = np.array([w.ayah for w in g.words])
        part_of_word = np.array([w.part for w in g.words])
        fr_ayah = np.where(speech_tok, ayah_of_word[np.clip(word_of, 0, None)], -1)
        n = len(ayat)

        # repeats: the path went back to an earlier word
        seen = word_of[speech_tok]
        repeat_words, crossed = set(), set()
        if len(seen):
            mx = np.maximum.accumulate(seen)
            back = seen < mx
            repeat_words = {int(w) for w in seen[back]}
            crossed = set()
            for w, top in zip(seen[back], mx[back]):
                if ayah_of_word[top] != ayah_of_word[w]:
                    crossed |= set(range(int(ayah_of_word[w]), int(ayah_of_word[top]) + 1))

        # units in reading order: intro parts, then the ayat. For each: first and last letter frame.
        unit_of = np.full(len(path), -1)
        units = []
        for part in ("istiadha", "basmalah"):
            m = speech_tok & (part_of_word[np.clip(word_of, 0, None)] == part)
            if m.any():
                units.append(("intro", part))
                unit_of[m] = len(units) - 1
        first_ayah_unit = len(units)
        for k in range(1, n + 1):
            units.append(("ayah", k))
            unit_of[speech_tok & (fr_ayah == k)] = len(units) - 1
        raw = {}
        for u in range(len(units)):
            fu = np.flatnonzero((unit_of == u) & letter_tok)
            if not len(fu):
                fu = np.flatnonzero(unit_of == u)
            if not len(fu):
                continue
            # first entry: when the reciter goes back into the previous ayah and reads on, the highlight
            # has already moved on (quran.com's clips cut it the same way); such ayat are flagged
            raw[u] = (fu[0] * FRAME, (fu[-1] + 1) * FRAME)

        # boundaries: each one goes to the edges of the longest pause between the previous unit's last
        # letter and this unit's first letter (a joined boundary, with no pause, keeps the CTC times)
        fin, snapped = {}, {}
        order = sorted(raw)
        starts_, ends_ = {}, {}
        for i, u in enumerate(order):
            rs, re_ = raw[u]
            if i == 0:
                p = longest_pause(vad, max(rs - 3.0, 0.0), rs + 0.15)
                starts_[u], ok = (p[1], True) if p is not None and p[1] <= rs + 0.15 else (rs, False)
                if not ok and rs < 0.3:
                    starts_[u], ok = rs, True
            else:
                pu = order[i - 1]
                e_prev, st, ok = boundary(vad, raw[pu][1], rs)
                ends_[pu], starts_[u] = e_prev, st
            snapped[u] = ok
        last = order[-1]
        p = longest_pause(vad, raw[last][1] - 0.1, min(dur, raw[last][1] + 3.0))
        ends_[last] = p[0] if p is not None else raw[last][1]
        # a joined start (no pause) uses the CTC time corrected for the model's latency
        st_ = {u: max(0.0, starts_[u] + (start_offset if not snapped[u] else 0.0)) for u in order}
        for i, u in enumerate(order):
            nxt = st_[order[i + 1]] if i + 1 < len(order) else dur
            en = min(ends_[u], nxt)                       # an end never passes the next start
            prev_en = fin[order[i - 1]][1] if i else 0.0
            st = max(st_[u] - lead, prev_en)              # a lead never reaches into the previous unit
            fin[u] = (st, max(en, st + FRAME))
        raw_s = {units[u][1]: raw[u][0] for u in raw if units[u][0] == "ayah"}
        fin_s = {units[u][1]: fin[u][0] for u in fin if units[u][0] == "ayah"}
        fin_e = {units[u][1]: fin[u][1] for u in fin if units[u][0] == "ayah"}
        snapped_k = {units[u][1]: snapped[u] for u in fin if units[u][0] == "ayah"}
        parts = []
        for u in range(first_ayah_unit):
            if u in fin:
                part = units[u][1]
                wi = sorted({int(x) for x in word_of[unit_of == u]})
                parts.append({"part": part, "start": round(fin[u][0], 3), "end": round(fin[u][1], 3),
                              "text": " ".join(g.words[i].text for i in wi)})
        lead_fill = np.flatnonzero(is_tok & (kind == 3) & (path < len(g.cols) // 2))
        trail_fill = np.flatnonzero(is_tok & (kind == 3) & (path > len(g.cols) // 2))
        out_ayahs, qa = [], []

        # ---------------- QA ----------------
        # best log-posterior of each (non-optional) letter/mark token on the path
        tok_best = np.full(len(g.tok_word), -10.0, np.float32)
        m = speech_tok & np.isin(kind, (0, 4))
        if m.any():
            np.maximum.at(tok_best, tok_idx[m], np.maximum(E[np.flatnonzero(m), g.cols[path[m]]], -10.0))

        def word_score(wi):
            w = g.words[wi]
            ts = [tok_best[t] for t in range(w.first_tok, w.last_tok + 1) if g.tok_kind[t] in (0, 4)]
            return float(np.exp(np.mean(ts))) if ts else 1.0

        words_of_ayah = {}
        for i, w in enumerate(g.words):
            words_of_ayah.setdefault(w.ayah, []).append(i)

        # intro parts must look real: at least 2 words, 0.25 s per word, a fair score, and either a clean
        # match or a pause after it (at the start of ayah 1 the model may "hear" a basmalah that is not
        # there, because its training text put one in front of every ayah 1; such a ghost runs straight
        # into the ayah, with no pause)
        kept = []
        for n_, p_ in enumerate(parts):
            wi = [i for i, w in enumerate(g.words) if w.part == p_["part"] and w.text in p_["text"].split()]
            sc = float(np.mean([word_score(i) for i in wi])) if wi else 0.0
            nw = len(p_["text"].split())
            p_["score"] = round(sc, 3)
            nxt = parts[n_ + 1]["start"] if n_ + 1 < len(parts) else fin_s.get(1, p_["end"])
            paused = longest_pause(vad, p_["end"] - 0.15, nxt + 0.1, 0.25) is not None
            clean_or_paused = sc >= 0.85 or paused or p_["part"] == "istiadha"   # only the basmalah is a ghost
            if nw >= 2 and p_["end"] - p_["start"] >= 0.25 * nw and sc >= 0.3 and clean_or_paused:
                kept.append(p_)
        rejected = [p_ for p_ in parts if p_ not in kept]
        intro_info = {"start": kept[0]["start"], "end": kept[-1]["end"], "parts": kept} if kept else None
        # a rejected intro part is usually the model "hearing" a basmalah over the first words of ayah 1
        # (its training text put the basmalah in front of every ayah 1): give that time to what follows
        # ... but only when no real pause separates it from ayah 1 (else it is an opening the model did not
        # recognise, and ayah 1 stays where it is)
        if rejected and 1 in fin_s:
            after_kept = kept[-1]["end"] if kept else 0.0
            for p_ in sorted(rejected, key=lambda x: -x["start"]):
                if after_kept - 1e-6 <= p_["start"] < fin_s[1] and longest_pause(vad, p_["end"] - 0.1, fin_s[1],
                                                                                0.5) is None:
                    fin_s[1] = max(p_["start"], after_kept)
        # the opening, as heard: from the first sound to the last sound before ayah 1 (parts say what it is)
        if 1 in fin_s:
            sp = np.flatnonzero(~vad.silent[:int(fin_s[1] / 0.01)])
            if len(sp) and (sp[-1] - sp[0]) * 0.01 >= 0.5:
                o_start = sp[0] * 0.01
                o_end = min(fin_s[1], (sp[-1] + 1) * 0.01)
                if intro_info is None:
                    intro_info = {"start": round(o_start, 3), "end": round(o_end, 3), "parts": []}
                else:
                    intro_info["start"] = round(min(o_start, intro_info["start"]), 3)

        greedy = ctc_greedy(em, model.vocab)
        g_t = np.array([t for t, _ in greedy]) if greedy else np.zeros(0, int)
        g_c = [c for _, c in greedy]
        spoken = np.array([spoken_length(a) for a in ayat], float)
        durs = np.array([fin_e.get(k, 0) - fin_s.get(k, 0) for k in range(1, n + 1)])
        good = (durs > 0) & (spoken > 0)
        spl = float(np.median(durs[good] / spoken[good])) if good.any() else 0.08   # reciter tempo
        prev_last_word = None
        for k in range(1, n + 1):
            if k not in fin_s:
                qa.append({"ayah": k, "confidence": 0.0, "priority": "high", "flags": ["missing"], "info": []})
                continue
            s_, e_ = fin_s[k], fin_e[k]
            out_ayahs.append({"ayah": k, "start": round(s_, 3), "end": round(e_, 3)})
            w_ids = words_of_ayah.get(k, [])
            wsc = [word_score(i) for i in w_ids]
            toks = [t for i in w_ids for t in range(g.words[i].first_tok, g.words[i].last_tok + 1)
                    if g.tok_kind[t] in (0, 4)]
            score = float(np.exp(np.mean(tok_best[toks]))) if toks else 0.0
            first_w = wsc[0] if wsc else 0.0
            last_prev = word_score(prev_last_word) if prev_last_word is not None else 1.0
            boundary_sc = min(first_w, last_prev)
            prev_last_word = w_ids[-1] if w_ids else prev_last_word
            a_fr, b_fr = int(s_ / FRAME), int(np.ceil(e_ / FRAME))
            sel = (g_t >= a_fr) & (g_t < b_fr)
            heard = base_letters("".join(c for c, mm in zip(g_c, sel) if mm))
            ref = base_letters(ayat[k - 1])
            cer = edit_distance(ref, heard) / max(1, len(ref))
            ratio = (e_ - s_) / (spoken[k - 1] * spl) if spoken[k - 1] > 0 else 1.0
            rep_words = [i for i in repeat_words if g.words[i].ayah == k]
            flags, info = [], []
            if score < 0.45:
                flags.append("low_alignment_score")
            if boundary_sc < 0.15:
                flags.append("weak_boundary_word")
            if cer > 0.35:
                flags.append("text_mismatch")
            if ratio < 0.5 or ratio > 2.0:
                flags.append("implausible_duration")
            if k > 1 and (k - 1) in fin_e and s_ < fin_e[k - 1] - 1e-6:
                flags.append("overlap")
            if k in crossed:
                # the reciter went back across this ayah's boundary: the boundary is a judgement call
                flags.append("repeat_across_ayahs")
            elif rep_words:
                info.append("repeat")          # re-reading inside one ayah: normal, timings unaffected
            if k > 1 and not snapped_k[k]:
                info.append("no_pause_before")
            if k == 1 and intro_info is not None:
                covered = sum(p_["end"] - p_["start"] for p_ in intro_info["parts"])
                if (intro_info["end"] - intro_info["start"]) - covered > 1.5:
                    flags.append("opening_not_recognised")   # speech before ayah 1 that is not isti'adha/basmalah
            conf = min(score, 1.0 - min(cer, 1.0), max(boundary_sc, 0.0) ** 0.5)
            if "implausible_duration" in flags:
                conf *= 0.5
            qa.append({"ayah": k, "start": round(s_, 3), "end": round(e_, 3), "confidence": round(conf, 3),
                       "score": round(score, 3), "boundary_words": round(boundary_sc, 3),
                       "cer": round(cer, 3), "duration_ratio": round(ratio, 2),
                       "ctc_start": round(raw_s[k], 3), "pause_before": bool(snapped_k[k]),
                       "repeated_words": [g.words[w].text for w in sorted(rep_words)],
                       "priority": priority(flags, conf), "flags": flags, "info": info})
        review = [r["ayah"] for r in qa if r["flags"]]
        review_high = [r["ayah"] for r in qa if r.get("priority") == "high"]
        # speech before ayah 1 that no recognised intro part covers (for the re-cut in align())
        uncovered = None
        if intro_info is not None:
            covered = sum(p_["end"] - p_["start"] for p_ in intro_info["parts"])
            if (intro_info["end"] - intro_info["start"]) - covered > 1.5:
                st_ = intro_info["start"]
                en_ = intro_info["parts"][0]["start"] if intro_info["parts"] and \
                    intro_info["parts"][0]["start"] - st_ > 1.5 else intro_info["end"]
                uncovered = (st_, en_)
        tm["post"] = time.time() - t3
        tm["total"] = time.time() - t0
        summary = {
            "ayahs": n, "aligned": len(out_ayahs), "review": review, "review_high": review_high,
            "seconds_per_letter": round(spl, 4), "chunks": len(chunks),
            "leading_filler_s": round(len(lead_fill) * FRAME, 2), "trailing_filler_s": round(len(trail_fill) * FRAME, 2),
            "intro_found": [p_["part"] for p_ in kept],
            "intro_rejected": [{"part": p_["part"], "text": p_["text"], "score": p_["score"]} for p_ in rejected],
            "realtime_factor": round(dur / max(tm["total"], 1e-6), 1),
        }
        return Result(surah, dur, intro_info, out_ayahs, qa, summary, dict(tm)), uncovered

    res, uncovered = finish(em, chunks)
    if uncovered is not None and intro:
        # Speech before ayah 1 that was not recognised as isti'adha/basmalah: the model often fails on
        # an opening that shares a chunk with what follows. Give that stretch a chunk of its own, redo.
        t4 = time.time()
        p_ = longest_pause(vad, uncovered[1] - 1.0, uncovered[1] + 0.1, 0.05)
        cuts = [uncovered[0] - 0.1, (p_[0] + p_[1]) / 2 if p_ else uncovered[1] - 0.05]
        chunks2 = plan_chunks(len(wave), vad, chunk, min(chunk * 0.4, 8.0), mode=chunk_mode, extra_cuts=cuts)
        em2 = model.emissions(wave, chunks2, reuse=(chunks, em))
        tm["acoustic"] += time.time() - t4
        res2, unc2 = finish(em2, chunks2)
        def coverage(r):
            return sum(p_["end"] - p_["start"] for p_ in (r.intro or {}).get("parts", []))
        if coverage(res2) > coverage(res) + 0.5:
            res = res2
        res.summary["opening_recut"] = True
    res.timings["total"] = time.time() - t0
    res.summary["realtime_factor"] = round(dur / max(res.timings["total"], 1e-6), 1)
    return res


def write_outputs(res: Result, out: str | None, qa_path: str | None, audio: str, extra_qa: dict | None = None):
    doc = {"surah": res.surah, "audio": os.path.basename(audio), "duration": round(res.duration, 3),
           "intro": res.intro, "ayahs": res.ayahs}
    text = json.dumps(doc, ensure_ascii=False, indent=1)
    if out:
        tmp = out + ".part"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, out)
    else:
        print(text)
    qa_doc = {"surah": res.surah, "audio": os.path.basename(audio), "summary": res.summary,
              "timings_s": {k: round(v, 2) for k, v in res.timings.items()}, **(extra_qa or {}),
              "ayahs": res.qa}
    if qa_path:
        tmp = qa_path + ".part"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(qa_doc, f, ensure_ascii=False, indent=1)
        os.replace(tmp, qa_path)


def print_summary(res: Result, file=sys.stderr):
    s = res.summary
    print(f"surah {res.surah}: {s['aligned']}/{s['ayahs']} ayat, {res.duration:.1f}s audio in "
          f"{res.timings['total']:.1f}s ({s['realtime_factor']}x real time)", file=file)
    if res.intro:
        print("  intro: " + ", ".join(f"{p['part']} {p['start']:.2f}-{p['end']:.2f}" for p in res.intro["parts"]),
              file=file)
    else:
        print("  intro: none detected", file=file)
    if s["review"]:
        print(f"  listen to {len(s['review'])} ayah(s):", file=file)
        for r in res.qa:
            if r["ayah"] in s["review"]:
                fl = r["flags"]
                print(f"    {r['ayah']:>3}  {r.get('start', 0):8.2f}-{r.get('end', 0):8.2f}  "
                      f"conf {r['confidence']:.2f}  {r.get('priority') or '':<4}  {', '.join(fl)}", file=file)
    else:
        print("  nothing flagged", file=file)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("audio")
    ap.add_argument("surah", type=int)
    ap.add_argument("--out", help="timings JSON (default: stdout)")
    ap.add_argument("--qa", help="QA report JSON (default: <out minus .json>.qa.json)")
    ap.add_argument("--model", default=os.path.join(ASSETS, "model_int8.onnx"))
    ap.add_argument("--text", default=os.path.join(ASSETS, "quran-uthmani.txt"))
    ap.add_argument("--threads", type=int, default=None)
    ap.add_argument("--chunk", type=float, default=20.0, help="max seconds per acoustic-model chunk")
    ap.add_argument("--chunk-mode", default="pause", choices=["pause", "long"],
                    help="pause: a chunk per pause (default); long: chunks of 8-20 s")
    ap.add_argument("--lead", type=float, default=0.0,
                    help="start each ayah this many seconds before the voice (never before the previous end)")
    ap.add_argument("--no-intro", action="store_true", help="do not look for isti'adha/basmalah")
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args()
    if not 1 <= a.surah <= 114:
        ap.error("surah must be 1..114")
    qa_path = a.qa or (os.path.splitext(a.out)[0] + ".qa.json" if a.out else None)
    model = AcousticModel(a.model, a.threads)
    res = align(a.audio, a.surah, model, intro=not a.no_intro, chunk=a.chunk, text_path=a.text,
                chunk_mode=a.chunk_mode, lead=a.lead)
    write_outputs(res, a.out, qa_path, a.audio)
    if not a.quiet:
        print_summary(res)


if __name__ == "__main__":
    main()
