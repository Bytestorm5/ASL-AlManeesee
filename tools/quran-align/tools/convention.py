#!/usr/bin/env python3
"""Where does the reference boundary sit inside the pause between two ayat?

    python3 tools/convention.py results/final r7 r6 r9 ...

For every boundary (ayah k>1) with a pause between align.py's end of k-1 and start of k:
position 0 = where the previous voice stops, 1 = where the next voice begins. Also prints how far
the reference is before the voice onset (seconds), and the error if one used the pause midpoint.
"""
import json
import os
import sys

import numpy as np


def main(root, sets):
    for set_ in sets:
        pos, before, mid_err, n = [], [], [], 0
        gdir = os.path.join(os.path.dirname(__file__), "..", "data", "gt", set_)
        for name in sorted(os.listdir(os.path.join(root, set_))):
            if not name.endswith(".json") or ".qa" in name or name.startswith("validation"):
                continue
            s = int(name.split(".")[0])
            res = json.load(open(os.path.join(root, set_, name)))["ayahs"]
            gt = {v["ayah"]: v["start"] for v in json.load(open(os.path.join(gdir, f"{s}.json")))["verses"]}
            for k in range(1, len(res)):
                pe, st, g = res[k - 1]["end"], res[k]["start"], gt.get(res[k]["ayah"])
                if g is None:
                    continue
                n += 1
                before.append(st - g)
                if st - pe > 0.1:
                    pos.append((g - pe) / (st - pe))
                    mid_err.append(abs((pe + st) / 2 - g))
        pos, before = np.array(pos), np.array(before)
        print(f"{set_:>6}: {n} boundaries, reference is {np.median(before):+.2f}s before the voice onset (median; "
              f"p5..p95 {np.percentile(before, 5):+.2f}..{np.percentile(before, 95):+.2f}); position in pause "
              f"median {np.median(pos):.2f} (p5..p95 {np.percentile(pos, 5):.2f}..{np.percentile(pos, 95):.2f}); "
              f"pause midpoint would be off by median {np.median(mid_err):.2f}s")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
