#!/usr/bin/env python3
"""Download what align.py needs into ./assets (run once; about 175 MB).

  model_int8.onnx, fb.bin, vocab.json  mrmuminov/quran-fastconformer-ctc-ar (CC-BY-4.0, derived from
                                       NVIDIA stt_ar_fastconformer_hybrid_large_pcd_v1.0), pinned revision
  quran-uthmani.txt                    Tanzil Uthmani text (tanzil.net, CC-BY-ND 3.0; keep its notice)

Files are checked against SHA-256 sums. The Tanzil text is fetched fresh, and if Tanzil has updated it,
the new sum is printed instead of failing (it is checked only for shape: 6236 ayat).
"""
import hashlib
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "assets")
REV = "8610befc93003013c54570f3c0b5319111dc0d35"
HF = f"https://huggingface.co/mrmuminov/quran-fastconformer-ctc-ar/resolve/{REV}/"
FILES = {
    "model_int8.onnx": (HF + "onnx/model_int8.onnx", "acfecea696b8ab2e99cf40cd7463bc3a4e323a4771dd7e54db372d076d51a97c"),
    "fb.bin": (HF + "onnx/fb.bin", "c945728a2dd8fd71de1febfa8698060aee309ba36890f1850f9662e1755861ef"),
    "vocab.json": (HF + "vocab.json", "49db68a5952c24c1f9a1e5f07792b8ed25541a0dade16f46add7e0e22767748b"),
    "quran-uthmani.txt": ("https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2&agree=true",
                          "bf4f57b968d03f4131c070b1e285da9be0e0a108a21c910e872801ca273312c8"),
}


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def main():
    os.makedirs(ASSETS, exist_ok=True)
    for name, (url, want) in FILES.items():
        path = os.path.join(ASSETS, name)
        if os.path.exists(path) and sha256(path) == want:
            print(f"ok      {name}")
            continue
        print(f"fetch   {name}", flush=True)
        req = urllib.request.Request(url, headers={"User-Agent": "quran-align/1.0"})
        with urllib.request.urlopen(req, timeout=600) as r, open(path + ".part", "wb") as f:
            while True:
                b = r.read(1 << 20)
                if not b:
                    break
                f.write(b)
        os.replace(path + ".part", path)
        got = sha256(path)
        if got != want:
            if name == "quran-uthmani.txt":
                n = sum(1 for line in open(path, encoding="utf-8") if line.count("|") >= 2 and line[0].isdigit())
                if n != 6236:
                    sys.exit(f"{name}: expected 6236 ayat, got {n}")
                print(f"        note: Tanzil text changed (sha256 {got}); 6236 ayat, using it")
            else:
                sys.exit(f"{name}: checksum mismatch ({got})")
    print("assets ready in", ASSETS)


if __name__ == "__main__":
    main()
