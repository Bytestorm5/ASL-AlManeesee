#!/usr/bin/env python3
"""Print what the acoustic model hears in a stretch of audio, word by word with times.

    python3 tools/peek.py <audio> [start_s] [end_s]

Useful when reviewing a flagged ayah: the transcript shows repeats, skipped words or extra speech.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import align as A  # noqa: E402


def main():
    path = sys.argv[1]
    t0 = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0
    t1 = float(sys.argv[3]) if len(sys.argv) > 3 else None
    wave = A.load_audio(path)
    a = int(t0 * A.SR) // A.SAMPLES_PER_FRAME * A.SAMPLES_PER_FRAME
    b = len(wave) if t1 is None else int(t1 * A.SR)
    seg = wave[a:b]
    model = A.AcousticModel()
    vad = A.Vad(seg)
    em = model.emissions(seg, A.plan_chunks(len(seg), vad, 20.0, 8.0))
    words, cur, st = [], "", None
    for t, c in A.ctc_greedy(em, model.vocab):
        if c == " ":
            if cur:
                words.append((st, cur))
            cur = ""
            continue
        if not cur:
            st = a / A.SR + t * A.FRAME
        cur += c
    if cur:
        words.append((st, cur))
    for st, w in words:
        print(f"{st:9.2f}  {w}")


if __name__ == "__main__":
    main()
