#!/usr/bin/env python3
"""Summarise validate.py outputs: one accuracy line per set and the QA-flag confusion table.

    python3 tools/summarize.py results/final/*/validation.json
"""
import json
import sys

import numpy as np


def pct(a, q):
    return float(np.percentile(a, q)) if len(a) else float("nan")


def main(paths):
    print(f"{'set':<14} {'ayat':>5} {'hours':>6} {'xRT':>5} | {'raw: med':>8} {'p95':>5} {'max':>5} {'>0.5':>4} {'>1':>3} "
          f"| {'speech: p95':>11} {'max':>5} {'>0.5':>4} {'>1':>3} | {'flag':>4} {'bad':>3} {'caught':>6} {'false':>5}")
    tot = {"rows": []}
    for p in paths:
        d = json.load(open(p))
        rows = [r for r in d["rows"]]
        body = [r for r in rows if r["ayah"] > 1 and r["err"] is not None]
        raw = np.abs([r["err"] for r in body])
        sp = np.abs([r["speech_err"] for r in body])
        audio = sum(t["audio_s"] for t in d["table"])
        proc = sum(t["proc_s"] for t in d["table"])
        bad = [r for r in rows if r["err"] is None or abs(r["speech_err"] if r["speech_err"] is not None else r["err"]) > 0.5]
        fl = [r for r in rows if r["flagged"]]
        caught = [r for r in bad if r["flagged"]]
        print(f"{d['set']:<14} {len(rows):>5} {audio / 3600:>6.2f} {audio / proc:>5.1f} | {np.median(raw):>8.3f} "
              f"{pct(raw, 95):>5.2f} {raw.max():>5.2f} {(raw > 0.5).sum():>4} {(raw > 1).sum():>3} | "
              f"{pct(sp, 95):>11.2f} {sp.max():>5.2f} {(sp > 0.5).sum():>4} {(sp > 1).sum():>3} | "
              f"{len(fl):>4} {len(bad):>3} {len(caught):>6} {len(fl) - len(caught):>5}")
        tot["rows"] += [dict(r, set=d["set"]) for r in rows]
    rows = tot["rows"]
    bad = [r for r in rows if r["err"] is None or abs(r["speech_err"] if r["speech_err"] is not None else r["err"]) > 0.5]
    fl = [r for r in rows if r["flagged"]]
    print(f"\nall: {len(rows)} ayat, {len(bad)} with > 0.5 s of speech misattributed (or missing), "
          f"{len(fl)} flagged, {len([r for r in bad if r['flagged']])} of the bad ones flagged")
    for r in bad:
        e = "missing" if r["err"] is None else f"{r['err']:+.2f}s raw / {r['speech_err']:+.2f}s speech"
        print(f"  {r['set']}/{r['surah']}:{r['ayah']}  {e}  flags={r['flags']} info={r['info']}")
    # which flags fire on good ayat
    from collections import Counter
    c = Counter(f for r in rows if r not in bad for f in r["flags"])
    print("flags on correct ayat:", dict(c))


if __name__ == "__main__":
    main(sys.argv[1:])
