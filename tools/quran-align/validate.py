#!/usr/bin/env python3
"""Compare align.py's start times with known ones.

    python3 validate.py --set r7 --surahs 1 112 67 36 18 2 [--out results/r7] [--reuse]

A set is data/gt/<set>/<surah>.json (from tools/fetch_gt.py or tools/make_test_sets.py) plus
data/audio/<set>/<surah>.(mp3|wav). Writes timings/QA per surah into --out (default results/<set>),
prints an accuracy table of start-time errors (mine - reference) and how the QA flags line up with
the errors, and saves everything to <out>/validation.json.

Ayah 1 is reported apart: in quran.com's files its reference start is 0.0, the cut point of the
file, not where the voice begins.
"""
import argparse
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import align as A  # noqa: E402


def stats(err):
    a = np.abs(np.asarray(err, float))
    if not len(a):
        return {k: float("nan") for k in ("median", "p95", "max", "bias")} | {"n": 0, "gt0.5": 0, "gt1.0": 0}
    return {"n": int(len(a)), "median": float(np.median(a)), "p95": float(np.percentile(a, 95)),
            "max": float(a.max()), "gt0.5": int((a > 0.5).sum()), "gt1.0": int((a > 1.0).sum()),
            "bias": float(np.median(np.asarray(err, float)))}


def speech_between(vad, t0, t1):
    """Seconds of non-silent audio between two times: the recitation a listener would see
    highlighted under the wrong ayah. Zero when the two boundaries are in the same pause."""
    a, b = sorted((t0, t1))
    i0, i1 = int(round(a / 0.01)), int(round(b / 0.01))
    return float((~vad.silent[i0:i1]).sum()) * 0.01


def compare(res_doc, qa_doc, gt, vad=None):
    mine = {a["ayah"]: a for a in res_doc["ayahs"]}
    qa = {a["ayah"]: a for a in qa_doc["ayahs"]}
    rows = []
    for v in gt["verses"]:
        k = v["ayah"]
        q = qa.get(k, {"flags": ["missing"], "confidence": 0.0, "info": []})
        r = {"ayah": k, "gt": v["start"], "mine": mine.get(k, {}).get("start"), "flags": q["flags"],
             "info": q.get("info", []), "confidence": q["confidence"], "flagged": bool(q["flags"]),
             "missing_in_audio": bool(v.get("missing"))}
        r["err"] = None if (r["mine"] is None or r["missing_in_audio"]) else round(r["mine"] - v["start"], 3)
        r["speech_err"] = None
        if r["err"] is not None and vad is not None:
            r["speech_err"] = round(speech_between(vad, r["mine"], v["start"]) * np.sign(r["err"]), 3)
        rows.append(r)
    return rows


def find_audio(adir, s):
    for ext in (".mp3", ".wav", ".m4a", ".flac", ".ogg"):
        p = os.path.join(adir, f"{s}{ext}")
        if os.path.exists(p):
            return p
    raise FileNotFoundError(f"no audio for surah {s} in {adir}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--set", default="r7")
    ap.add_argument("--surahs", type=int, nargs="+", required=True)
    ap.add_argument("--data", default=os.path.join(HERE, "data"))
    ap.add_argument("--out", help="default: results/<set>")
    ap.add_argument("--reuse", action="store_true", help="reuse existing outputs instead of re-aligning")
    ap.add_argument("--model", default=os.path.join(A.ASSETS, "model_int8.onnx"))
    ap.add_argument("--chunk", type=float, default=20.0)
    ap.add_argument("--lead", type=float, default=0.0)
    ap.add_argument("--no-intro", action="store_true")
    ap.add_argument("--chunk-mode", default="pause", choices=["pause", "long"])
    ap.add_argument("--tag", default="")
    a = ap.parse_args()
    out = a.out or os.path.join(HERE, "results", a.set)
    os.makedirs(out, exist_ok=True)
    adir = os.path.join(a.data, "audio", a.set)
    model = None
    all_rows, table = [], []
    for s in a.surahs:
        gt = json.load(open(os.path.join(a.data, "gt", a.set, f"{s}.json")))
        audio = find_audio(adir, s)
        tj, qj = os.path.join(out, f"{s}.json"), os.path.join(out, f"{s}.qa.json")
        if not (a.reuse and os.path.exists(tj) and os.path.exists(qj)):
            model = model or A.AcousticModel(a.model)
            res = A.align(audio, s, model, chunk=a.chunk, lead=a.lead, intro=not a.no_intro,
                          chunk_mode=a.chunk_mode)
            A.write_outputs(res, tj, qj, audio)
            print(f"  aligned {a.set}/{s}: {res.duration:.0f}s in {res.timings['total']:.1f}s", file=sys.stderr)
        res_doc, qa_doc = json.load(open(tj)), json.load(open(qj))
        rows = compare(res_doc, qa_doc, gt, A.Vad(A.load_audio(audio)))
        for r in rows:
            r["surah"] = s
        all_rows += rows
        rest = [r["err"] for r in rows if r["err"] is not None and r["ayah"] > 1]
        st = stats(rest)
        sp = stats([r["speech_err"] for r in rows if r["speech_err"] is not None and r["ayah"] > 1])
        a1 = next((r for r in rows if r["ayah"] == 1), None)
        dur, rt = res_doc["duration"], qa_doc["timings_s"]["total"]
        table.append({"surah": s, "ayat": len(rows), "audio_s": dur, "proc_s": rt, "rtf": dur / max(rt, 1e-6),
                      **{k: st[k] for k in ("median", "p95", "max", "gt0.5", "gt1.0", "bias")},
                      "speech": {k: sp[k] for k in ("median", "p95", "max", "gt0.5", "gt1.0")},
                      "ayah1_err": a1["err"] if a1 else None, "intro": res_doc.get("intro"),
                      "flagged": sum(r["flagged"] for r in rows)})
    print(f"\nset {a.set} {a.tag}  (start error = mine - reference, seconds; ayah 1 apart)")
    print(f"{'surah':>5} {'ayat':>4} {'audio':>7} {'x RT':>6} {'median':>7} {'p95':>6} {'max':>6} {'>0.5s':>5} "
          f"{'>1s':>4} {'bias':>6} {'ayah1':>6} {'flag':>4}  intro")
    for t in table:
        intro = ",".join(f"{p['part']}@{p['start']:.1f}-{p['end']:.1f}" for p in (t["intro"] or {}).get("parts", []))
        a1 = t["ayah1_err"] if t["ayah1_err"] is not None else float("nan")
        print(f"{t['surah']:>5} {t['ayat']:>4} {t['audio_s']:>7.0f} {t['rtf']:>6.1f} {t['median']:>7.3f} "
              f"{t['p95']:>6.3f} {t['max']:>6.2f} {t['gt0.5']:>5} {t['gt1.0']:>4} {t['bias']:>6.3f} "
              f"{a1:>6.2f} {t['flagged']:>4}  {intro or '-'}")
    rest = [r["err"] for r in all_rows if r["err"] is not None and r["ayah"] > 1]
    st = stats(rest)
    tot_audio = sum(t["audio_s"] for t in table)
    tot_proc = sum(t["proc_s"] for t in table)
    print(f"  ALL {st['n']:>4} {tot_audio:>7.0f} {tot_audio / tot_proc:>6.1f} {st['median']:>7.3f} {st['p95']:>6.3f} "
          f"{st['max']:>6.2f} {st['gt0.5']:>5} {st['gt1.0']:>4} {st['bias']:>6.3f}")
    sp = stats([r["speech_err"] for r in all_rows if r["speech_err"] is not None and r["ayah"] > 1])
    print(f"  speech-time error (recited audio between mine and reference): median {sp['median']:.3f} "
          f"p95 {sp['p95']:.3f} max {sp['max']:.2f} >0.5s {sp['gt0.5']} >1s {sp['gt1.0']}")
    for t in table:
        q = t["speech"]
        print(f"     {t['surah']:>4}: median {q['median']:.3f} p95 {q['p95']:.3f} max {q['max']:.2f} "
              f">0.5s {q['gt0.5']} >1s {q['gt1.0']}")
    a1s = [r["err"] for r in all_rows if r["err"] is not None and r["ayah"] == 1]
    if a1s:
        print(f"  ayah 1: errors {', '.join(f'{e:+.2f}' for e in a1s)}")
    flag_report = {}
    for thr in (0.5, 1.0):
        bad = [r for r in all_rows if r["err"] is None or abs(r["speech_err"] if r["speech_err"] is not None
                                                                 else r["err"]) > thr]
        fl = [r for r in all_rows if r["flagged"]]
        caught = [r for r in bad if r["flagged"]]
        flag_report[thr] = {"bad": len(bad), "flagged": len(fl), "caught": len(caught),
                            "false_alarms": len([r for r in fl if r not in bad]), "total": len(all_rows)}
        print(f"  speech-time errors > {thr}s (or missing): {len(bad)}; flagged {len(fl)} of {len(all_rows)}; "
              f"errors caught by flags {len(caught)}/{len(bad)}; flagged but fine {flag_report[thr]['false_alarms']}")
    worst = sorted([r for r in all_rows if r["err"] is not None or r["missing_in_audio"]],
                   key=lambda r: -(abs(r["err"]) if r["err"] is not None else 99))[:10]
    print("  worst:")
    for r in worst:
        e = f"{r['err']:+.2f}/{r['speech_err']:+.2f}" if r["err"] is not None else "missing"
        print(f"    {r['surah']}:{r['ayah']:<4} err/speech {e:>11}  ref {r['gt']:.2f} mine {r['mine'] if r['mine'] is not None else float('nan'):.2f} "
              f"conf {r['confidence']:.2f} {','.join(r['flags'])} {('(' + ','.join(r['info']) + ')') if r['info'] else ''}")
    with open(os.path.join(out, f"validation{('_' + a.tag) if a.tag else ''}.json"), "w") as f:
        json.dump({"set": a.set, "table": table, "flags": flag_report, "rows": all_rows}, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
