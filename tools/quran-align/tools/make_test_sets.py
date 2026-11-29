#!/usr/bin/env python3
"""Build extra validation sets with known timings from the quran.com Alafasy data (recitation 7).

  r7classic   the quranicaudio.com "classic" Alafasy files: same recording as quran.com's, but with the
              basmalah (and for al-Tawbah an isti'adha) left in front. Ground truth = quran.com times
              moved by the offset between the two files, measured per boundary by cross-correlating the
              energy envelopes (+-0.4 s search around the global offset).
  synth_isti  an isti'adha spliced from Alafasy's own words (113:1 "a'udhu", 16:98 "billahi mina
              sh-shaytani r-rajim") put in front of: classic 67 and 36 (which have the basmalah),
              quran.com 1 (al-Fatihah) and quran.com 9 (al-Tawbah).
  synth_repeat quran.com 67 and 36 with re-readings inserted: after some word, the previous 1-3 words
              are read again (copied audio) after a short pause; two of them go back across an ayah
              boundary.
  synth_broken quran.com 67 with ayah 10 cut out, and 36 with ayah 20's audio replaced by ayah 21:6's...
              i.e. files whose text does not match, to check that QA flags fire.

Writes data/audio/<set>/<s>.wav and data/gt/<set>/<s>.json (ground truth in the fetch_gt.py format;
"missing": true on an ayah that is not in the audio).
"""
import json
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, ROOT)
import align as A  # noqa: E402

DATA = os.path.join(ROOT, "data")
SR = A.SR


def gt(set_, s):
    return json.load(open(os.path.join(DATA, "gt", set_, f"{s}.json")))


def audio(set_, s):
    return A.load_audio(os.path.join(DATA, "audio", set_, f"{s}.mp3"))


def save(set_, s, wave, verses, note):
    os.makedirs(os.path.join(DATA, "audio", set_), exist_ok=True)
    os.makedirs(os.path.join(DATA, "gt", set_), exist_ok=True)
    wav = os.path.join(DATA, "audio", set_, f"{s}.wav")
    pcm = (np.clip(wave, -1, 1) * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    wav], input=pcm, check=True)
    with open(os.path.join(DATA, "gt", set_, f"{s}.json"), "w") as f:
        json.dump({"set": set_, "surah": s, "note": note, "verses": verses}, f, ensure_ascii=False)
    print(f"{set_}/{s}: {len(wave) / SR:.1f}s, {len(verses)} verses  ({note})")


def local_offsets(a, b, times, base, search=1.0, win=5.0):
    """For each ayah start t in recording a, the shift d such that b(t + d) ~ a(t). quran.com's files
    were rebuilt from per-ayah clips, so pauses differ and the shift drifts through the file: it is
    measured on the speech just after each start (envelope xcorr), searching around the last shift."""
    # clip the floor: quran.com's files have digital silence (-100 dB) where the classic ones have room noise
    ea, eb = np.maximum(A.energy_db(a), -45.0), np.maximum(A.energy_db(b), -45.0)
    out, cur = [], base
    for n, t in enumerate(times):
        t_next = times[n + 1] if n + 1 < len(times) else len(a) / SR
        i0, i1 = int((t + 0.2) * 100), int(min(t + win, t_next) * 100)
        if i1 - i0 < 100:
            i1 = min(i0 + 300, len(ea))
        x = ea[i0:i1] - ea[i0:i1].mean()
        best = (-2, cur)
        for d in range(int((cur - search) * 100), int((cur + search) * 100) + 1):
            j0 = i0 + d
            if j0 < 0 or j0 + len(x) > len(eb):
                continue
            y = eb[j0:j0 + len(x)] - eb[j0:j0 + len(x)].mean()
            c = float(np.dot(x, y) / (np.linalg.norm(x) * np.linalg.norm(y) + 1e-9))
            if c > best[0]:
                best = (c, d / 100)
        out.append(best)
        if best[0] > 0.8:
            cur = best[1]
    return out


def global_offset(a, b):
    ea, eb = A.energy_db(a), A.energy_db(b)
    n = min(len(ea), 6000)
    best = (-2, 0)
    for off in range(0, min(3000, len(eb) - n)):
        c = np.corrcoef(ea[:n], eb[off:off + n])[0, 1]
        if c > best[0]:
            best = (c, off)
    return best[1] / 100


CLASSIC_URL = "https://download.quranicaudio.com/quran/mishaari_raashid_al_3afaasee/{:03d}.mp3"


def make_classic():
    import urllib.request
    os.makedirs(os.path.join(DATA, "audio", "r7classic"), exist_ok=True)
    for s in (9, 18, 36, 67, 112):
        path = os.path.join(DATA, "audio", "r7classic", f"{s}.mp3")
        if not os.path.exists(path):
            req = urllib.request.Request(CLASSIC_URL.format(s), headers={"User-Agent": "quran-align-validation/1.0"})
            with urllib.request.urlopen(req, timeout=300) as r, open(path + ".part", "wb") as f:
                f.write(r.read())
            os.replace(path + ".part", path)
        a, b = audio("r7", s), audio("r7classic", s)
        g = gt("r7", s)
        base = global_offset(a, b)
        offs = local_offsets(a, b, [v["start"] for v in g["verses"]], base)
        verses = []
        for v, (c, d) in zip(g["verses"], offs):
            verses.append({"ayah": v["ayah"], "start": round(v["start"] + d, 3), "xcorr": round(c, 3)})
        # ayah 1 of a quran.com file starts at 0.0 = where the cut was made; keep it (shifted) as well
        save("r7classic", s, b, verses, f"classic file, offset {base:.2f}s, per-boundary xcorr median "
                                        f"{np.median([c for c, _ in offs]):.2f}")


def word_span(s, ayah, w0, w1):
    """Times of words w0..w1 (1-based, inclusive) of an ayah, from quran.com word segments."""
    v = gt("r7", s)["verses"][ayah - 1]
    ws = {w[0]: w for w in v["words"]}
    return ws[w0][1], ws[w1][2]


def istiadha_audio():
    w113 = audio("r7", 113)
    w16 = audio("r7", 16)
    a0, a1 = word_span(113, 1, 2, 2)           # أَعُوذُ
    b0, b1 = word_span(16, 98, 5, 8)           # بِٱللَّهِ مِنَ ٱلشَّيْطَٰنِ ٱلرَّجِيمِ
    fade = lambda x: x * np.minimum(1, np.minimum(np.arange(len(x)), np.arange(len(x))[::-1]) / 160.0)
    seg = np.concatenate([np.zeros(int(0.4 * SR)), fade(w113[int(a0 * SR):int(a1 * SR)]),
                          np.zeros(int(0.05 * SR)), fade(w16[int(b0 * SR):int(b1 * SR)]), np.zeros(int(0.9 * SR))])
    return seg.astype(np.float32)


def make_isti():
    isti = istiadha_audio()
    pre = len(isti) / SR
    for s, src in ((67, "r7classic"), (36, "r7classic"), (1, "r7"), (9, "r7")):
        if src == "r7classic":
            g = gt("r7classic", s)
            body = A.load_audio(os.path.join(DATA, "audio", "r7classic", f"{s}.wav"))
        else:
            g = gt("r7", s)
            body = audio("r7", s)
        verses = [{"ayah": v["ayah"], "start": round(v["start"] + pre, 3)} for v in g["verses"]]
        save("synth_isti", s, np.concatenate([isti, body]), verses,
             f"spliced isti'adha ({pre:.2f}s) + {src} {s}")


def make_repeat():
    rng = np.random.default_rng(7)
    for s in (67, 36):
        g = gt("r7", s)
        w = audio("r7", s)
        # candidate insertion points: after word j (j>=2) of ayah k, repeat words j-n+1..j (n=1..3)
        inserts = []
        ks = rng.choice(np.arange(2, len(g["verses"])), size=6, replace=False)
        for k in sorted(ks):
            v = g["verses"][k - 1]
            if len(v["words"]) < 4:
                continue
            j = int(rng.integers(3, len(v["words"]) + 1))
            n = int(rng.integers(1, 4))
            ws = {x[0]: x for x in v["words"]}
            if j not in ws or (j - n + 1) not in ws:
                continue
            inserts.append((ws[j][2], ws[j - n + 1][1], ws[j][2], f"{s}:{k} after w{j} repeat {n}"))
        # two across a boundary: after the first 2 words of ayah k+1, go back to the last word of ayah k
        for k in sorted(rng.choice(np.arange(2, len(g["verses"]) - 1), size=2, replace=False)):
            v, v2 = g["verses"][k - 1], g["verses"][k]
            if len(v2["words"]) < 3:
                continue
            last = v["words"][-1]
            w2 = v2["words"][1]
            inserts.append((w2[2], last[1], w2[2], f"{s}:{k}->{k + 1} cross"))
        inserts.sort()
        pieces, pos, note = [], 0, []
        starts = [v["start"] for v in g["verses"]]
        new_starts = list(starts)
        for at, r0, r1, label in inserts:
            pieces.append(w[pos:int(at * SR)])
            gap = np.zeros(int(0.45 * SR), np.float32)
            rep = w[int(r0 * SR):int(r1 * SR)]
            pieces += [gap, rep]
            add = len(gap) / SR + len(rep) / SR
            for i, st in enumerate(starts):
                if st > at:
                    new_starts[i] += add
            pos = int(at * SR)
            note.append(label)
        pieces.append(w[pos:])
        verses = [{"ayah": v["ayah"], "start": round(st, 3)} for v, st in zip(g["verses"], new_starts)]
        save("synth_repeat", s, np.concatenate(pieces), verses, "; ".join(note))


def make_broken():
    # 67: ayah 10 removed from the audio (the text still has it)
    g = gt("r7", 67)
    w = audio("r7", 67)
    a, b = g["verses"][9]["start"], g["verses"][10]["start"]
    cut = b - a
    out = np.concatenate([w[:int(a * SR)], w[int(b * SR):]])
    verses = []
    for v in g["verses"]:
        if v["ayah"] == 10:
            verses.append({"ayah": 10, "start": round(a, 3), "missing": True})
        else:
            verses.append({"ayah": v["ayah"], "start": round(v["start"] - (cut if v["start"] >= b else 0), 3)})
    save("synth_broken", 67, out, verses, "ayah 10 cut out")
    # 36: ayah 20's audio replaced by ayah 21's audio (21 then appears twice)
    g = gt("r7", 36)
    w = audio("r7", 36)
    a20, a21, a22 = (g["verses"][i]["start"] for i in (19, 20, 21))
    rep = w[int(a21 * SR):int(a22 * SR)]
    out = np.concatenate([w[:int(a20 * SR)], rep, w[int(a21 * SR):]])
    d = len(rep) / SR - (a21 - a20)
    verses = []
    for v in g["verses"]:
        if v["ayah"] == 20:
            verses.append({"ayah": 20, "start": round(a20, 3), "missing": True})
        elif v["ayah"] >= 21:
            verses.append({"ayah": v["ayah"], "start": round(v["start"] + d, 3)})
        else:
            verses.append({"ayah": v["ayah"], "start": v["start"]})
    save("synth_broken", 36, out, verses, "ayah 20 audio replaced by a copy of ayah 21")


if __name__ == "__main__":
    which = sys.argv[1:] or ["classic", "isti", "repeat", "broken"]
    for name in which:
        globals()[f"make_{name}"]()
