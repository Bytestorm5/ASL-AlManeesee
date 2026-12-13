"""Boundaries that may sit one word late: a clearly longer pause hidden in the
last 1.6 s of the previous āyah than the gap the aligner chose. Each hit is a
candidate only; confirm it with tools/peek.py, starting the window inside the
hidden pause (centred at the time printed): if the next āyah's first word is
heard before its start, move the boundary by hand.

    python3 tools/hidden_pause.py <audio> <NNN.json>
"""
import json, subprocess, sys
import numpy as np
audio, tim = sys.argv[1:3]
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', audio, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True, check=True).stdout
a = np.frombuffer(raw, dtype=np.int16).astype(np.float64)
W = 800  # 50 ms
db = np.array([20 * np.log10(np.sqrt(np.mean(a[i:i + W] ** 2)) + 1) for i in range(0, len(a) - W, W)])
ay = json.load(open(tim))['ayahs']
hits = []
for prev, cur in zip(ay, ay[1:]):
    e, s = prev['end'], cur['start']
    gap = max(0.0, s - e)
    lo_i, hi_i = max(0, int((e - 4) / .05)), int((s + 2) / .05)
    win = db[lo_i:hi_i]
    if len(win) < 10:
        continue
    lo, hi = np.percentile(win, 5), np.percentile(win, 85)
    thr = lo + 0.35 * (hi - lo)
    i0, i1 = max(0, int((e - 1.6) / .05)), int((e - 0.1) / .05)
    best = run = 0; best_end = i0
    for j, v in enumerate(db[i0:i1]):
        run = run + 1 if v < thr else 0
        if run > best: best, best_end = run, i0 + j + 1
    pause = best * .05
    pmid = (best_end - best / 2) * .05
    if pause >= 0.3 and pause >= 1.5 * gap + 0.1:
        hits.append((cur['ayah'], round(e, 2), round(s, 2), round(gap, 2), round(pause, 2), round(pmid, 2)))
for h in hits:
    print(f'  āyah {h[0]:3d}: prev ends {h[1]}, starts {h[2]} (gap {h[3]} s); a {h[4]} s pause sits inside the previous āyah, centred at {h[5]}')
print(f'{audio.split("/")[-1]}: {len(hits)} suspicious')
