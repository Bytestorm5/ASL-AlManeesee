#!/usr/bin/env python3
"""Download quran.com per-verse timestamps and the matching audio file.

Usage: python3 tools/fetch_gt.py <recitation_id> <surah> [<surah> ...] [--dir data]
Writes <dir>/gt/r<id>/<surah>.json  ({"audio_url":…, "verses":[{"ayah":n,"start":s,"end":s}, …]})
and    <dir>/audio/r<id>/<surah>.mp3
"""
import argparse
import json
import os
import sys
import time
import urllib.request

API = "https://api.quran.com/api/v4/chapter_recitations/{rid}/{ch}?segments=true"


def get(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "quran-align-validation/1.0"})
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except Exception:  # noqa: BLE001
            if i == tries - 1:
                raise
            time.sleep(2 * (i + 1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("rid", type=int)
    ap.add_argument("surahs", type=int, nargs="+")
    ap.add_argument("--dir", default=os.path.join(os.path.dirname(__file__), "..", "data"))
    a = ap.parse_args()
    for ch in a.surahs:
        gdir = os.path.join(a.dir, "gt", f"r{a.rid}")
        adir = os.path.join(a.dir, "audio", f"r{a.rid}")
        os.makedirs(gdir, exist_ok=True)
        os.makedirs(adir, exist_ok=True)
        d = json.loads(get(API.format(rid=a.rid, ch=ch)))["audio_file"]
        verses = []
        for ts in d["timestamps"]:
            s, v = ts["verse_key"].split(":")
            words = [w for w in ts.get("segments", []) if len(w) == 3]
            verses.append({"ayah": int(v), "start": ts["timestamp_from"] / 1000.0,
                           "end": ts["timestamp_to"] / 1000.0,
                           "words": [[w[0], w[1] / 1000.0, w[2] / 1000.0] for w in words]})
        out = {"recitation": a.rid, "surah": ch, "audio_url": d["audio_url"], "verses": verses}
        with open(os.path.join(gdir, f"{ch}.json"), "w") as f:
            json.dump(out, f, ensure_ascii=False)
        apath = os.path.join(adir, f"{ch}.mp3")
        if not os.path.exists(apath):
            data = get(d["audio_url"])
            with open(apath + ".part", "wb") as f:
                f.write(data)
            os.replace(apath + ".part", apath)
        print(f"r{a.rid} {ch}: {len(verses)} verses, audio {os.path.getsize(apath)/1e6:.1f} MB", file=sys.stderr)


if __name__ == "__main__":
    main()
