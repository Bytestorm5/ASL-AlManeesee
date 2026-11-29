#!/usr/bin/env python3
"""Align a whole khatmah: a folder with one audio file per surah, named by surah number.

    python3 batch_align.py <audio folder> <output folder> [--only 1 2 3] [--threads 4]

File names: the first number in the name is the surah ("001.mp3", "1.mp3", "067 al-Mulk.m4a").
For every surah it writes <out>/<nnn>.json (timings) and <out>/<nnn>.qa.json (QA report), each
atomically, then a khatmah-wide <out>/review.tsv listing every flagged ayah (what to listen to) and
<out>/summary.json.

Resumable: a surah whose outputs exist and were made from the same input file (size + mtime) is
skipped, so after a crash or a reboot just run the same command again. A lock file stops two runs
from writing to one folder. Two surahs are aligned at once by default (--jobs), which uses 4 cores
better than one job with 4 threads. Run it in the background with nohup (see README.md).
"""
import argparse
import json
import os
import re
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import align as A  # noqa: E402

AUDIO_EXT = {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".opus", ".aac", ".wma", ".mp4"}


def find_files(folder):
    found = {}
    for name in sorted(os.listdir(folder)):
        stem, ext = os.path.splitext(name)
        if ext.lower() not in AUDIO_EXT:
            continue
        m = re.search(r"\d+", stem)
        if not m:
            continue
        s = int(m.group())
        if not 1 <= s <= 114:
            continue
        if s in found:
            raise SystemExit(f"two files for surah {s}: {found[s]} and {name}")
        found[s] = name
    return found


def stamp(path):
    st = os.stat(path)
    return {"size": st.st_size, "mtime": int(st.st_mtime)}


def done(out_dir, s, src):
    tj, qj = os.path.join(out_dir, f"{s:03d}.json"), os.path.join(out_dir, f"{s:03d}.qa.json")
    if not (os.path.exists(tj) and os.path.exists(qj)):
        return False
    try:
        q = json.load(open(qj, encoding="utf-8"))
        return q.get("source") == stamp(src)
    except (OSError, ValueError):
        return False


def log(out_dir, msg):
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')}  {msg}"
    print(line, flush=True)
    with open(os.path.join(out_dir, "progress.log"), "a", encoding="utf-8") as f:
        f.write(line + "\n")


def write_review(out_dir):
    rows, summ = [], {"surahs": 0, "ayahs": 0, "flagged": 0, "audio_s": 0.0, "proc_s": 0.0, "intro": {}}
    for s in range(1, 115):
        qj = os.path.join(out_dir, f"{s:03d}.qa.json")
        tj = os.path.join(out_dir, f"{s:03d}.json")
        if not os.path.exists(qj):
            continue
        q, t = json.load(open(qj, encoding="utf-8")), json.load(open(tj, encoding="utf-8"))
        summ["surahs"] += 1
        summ["ayahs"] += len(q["ayahs"])
        summ["audio_s"] += t["duration"]
        summ["proc_s"] += q["timings_s"]["total"]
        summ["intro"][s] = q["summary"]["intro_found"]
        for r in q["ayahs"]:
            if r["flags"]:
                summ["flagged"] += 1
                summ["high"] = summ.get("high", 0) + (r.get("priority") == "high")
                rows.append((0 if r.get("priority") == "high" else 1, s, r["ayah"],
                             f"{r.get('priority')}\t{s}\t{r['ayah']}\t{r.get('start', '')}\t{r.get('end', '')}\t"
                             f"{r['confidence']}\t{','.join(r['flags'])}\t{t['audio']}"))
        if not q["summary"]["intro_found"]:
            rej = ",".join(f"{p['part']}?" for p in q["summary"].get("intro_rejected", []))
            rows.append((2, s, 0, f"info\t{s}\t0\t\t\t\tno_intro_recognised{(':' + rej) if rej else ''}\t{t['audio']}"))
    rows.sort()
    with open(os.path.join(out_dir, "review.tsv"), "w", encoding="utf-8") as f:
        f.write("priority\tsurah\tayah\tstart\tend\tconfidence\tflags\tfile\n" + "\n".join(r[-1] for r in rows) + "\n")
    summ["realtime_factor"] = round(summ["audio_s"] / max(summ["proc_s"], 1e-6), 1)
    with open(os.path.join(out_dir, "summary.json"), "w", encoding="utf-8") as f:
        json.dump(summ, f, ensure_ascii=False, indent=1)
    return summ


_MODEL = None
_OPTS = None


def _init_worker(opts):
    global _MODEL, _OPTS
    _OPTS = opts
    _MODEL = A.AcousticModel(opts["model"], opts["threads"])


def _do_one(job):
    """Align one surah and write its outputs; runs in a worker process."""
    s, name, src, out_dir = job
    o = _OPTS
    try:
        res = A.align(src, s, _MODEL, chunk=o["chunk"], lead=o["lead"], intro=o["intro"])
        res.summary["source_file"] = name
        A.write_outputs(res, os.path.join(out_dir, f"{s:03d}.json"), os.path.join(out_dir, f"{s:03d}.qa.json"),
                        src, extra_qa={"source": stamp(src)})
        log(out_dir, f"surah {s:3d}: {res.duration / 60:6.1f} min audio in {res.timings['total']:6.1f}s "
                     f"({res.summary['realtime_factor']}x), intro {res.summary['intro_found'] or '-'}, "
                     f"{len(res.summary['review'])} to review ({len(res.summary['review_high'])} high)")
        return s, None
    except Exception as e:  # noqa: BLE001 - keep going, report at the end
        log(out_dir, f"surah {s:3d}: FAILED {e!r}")
        traceback.print_exc()
        return s, repr(e)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("audio_dir")
    ap.add_argument("out_dir")
    ap.add_argument("--only", type=int, nargs="*", help="surah numbers to do (default: all found)")
    ncpu = os.cpu_count() or 1
    ap.add_argument("--jobs", type=int, default=2 if ncpu >= 4 else 1,
                    help="surahs aligned at once (default 2 on 4+ cores: ~40%% more throughput than 1)")
    ap.add_argument("--threads", type=int, default=None, help="threads per job (default: cores / jobs)")
    ap.add_argument("--model", default=os.path.join(A.ASSETS, "model_int8.onnx"))
    ap.add_argument("--chunk", type=float, default=20.0)
    ap.add_argument("--lead", type=float, default=0.0)
    ap.add_argument("--no-intro", action="store_true")
    ap.add_argument("--force", action="store_true", help="redo surahs that are already done")
    a = ap.parse_args()
    os.makedirs(a.out_dir, exist_ok=True)
    lock = os.path.join(a.out_dir, ".lock")
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        os.write(fd, str(os.getpid()).encode())
        os.close(fd)
    except FileExistsError:
        pid = open(lock).read().strip()
        if pid.isdigit() and os.path.exists(f"/proc/{pid}"):
            raise SystemExit(f"another run (pid {pid}) is using {a.out_dir}")
        with open(lock, "w") as f:     # stale lock from a crashed run: take it over
            f.write(str(os.getpid()))
    try:
        files = find_files(a.audio_dir)
        todo = [s for s in sorted(files) if not a.only or s in a.only]
        jobs = [(s, files[s], os.path.join(a.audio_dir, files[s]), a.out_dir) for s in todo
                if a.force or not done(a.out_dir, s, os.path.join(a.audio_dir, files[s]))]
        jobs.sort(key=lambda j: -os.path.getsize(j[2]))          # longest first: better load balance
        log(a.out_dir, f"start: {len(todo)} surahs in {a.audio_dir}, {len(todo) - len(jobs)} already done, "
                       f"{max(1, a.jobs)} job(s)")
        opts = {"model": a.model, "threads": a.threads or max(1, ncpu // max(1, a.jobs)), "chunk": a.chunk,
                "lead": a.lead, "intro": not a.no_intro}
        failures = []
        wall0 = time.time()
        audio_todo = 0.0
        if jobs and a.jobs > 1:
            import multiprocessing as mp
            from concurrent.futures import ProcessPoolExecutor
            with ProcessPoolExecutor(a.jobs, mp_context=mp.get_context("spawn"), initializer=_init_worker,
                                     initargs=(opts,)) as ex:
                for s, err in ex.map(_do_one, jobs):
                    if err:
                        failures.append(s)
        elif jobs:
            _init_worker(opts)
            for job in jobs:
                s, err = _do_one(job)
                if err:
                    failures.append(s)
        wall = time.time() - wall0
        for j in jobs:
            qj = os.path.join(a.out_dir, f"{j[0]:03d}.json")
            if os.path.exists(qj) and j[0] not in failures:
                audio_todo += json.load(open(qj, encoding="utf-8"))["duration"]
        summ = write_review(a.out_dir)
        speed = f", this run {audio_todo / 3600:.2f} h in {wall / 60:.1f} min ({audio_todo / max(wall, 1e-6):.0f}x real time)" \
            if jobs else ""
        log(a.out_dir, f"done: {summ['surahs']} surahs, {summ['ayahs']} ayat, {summ['flagged']} flagged "
                       f"({summ.get('high', 0)} high priority), {summ['audio_s'] / 3600:.1f} h audio{speed}"
                       + (f"; FAILED: {sorted(failures)} (run again to retry)" if failures else ""))
    finally:
        if os.path.exists(lock):
            os.remove(lock)


if __name__ == "__main__":
    main()
