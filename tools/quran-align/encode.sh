#!/usr/bin/env bash
# Prepare a khatmah's recordings for the app: one AAC file per sūrah, mono,
# 64 kb/s, with the index at the front so the player can seek at once.
#
#   tools/quran-align/encode.sh <folder of originals> <output folder>
#
# The originals may be anything ffmpeg reads (mp3, m4a, wav, or the mp4
# videos YouTube Studio hands a channel owner); the first number in each
# name is the sūrah (001.mp3, 1.mp4, "002 al-Baqarah.wav"). Output is
# 001.m4a … 114.m4a. Run the aligner on the OUTPUT files, never on the
# originals: the timings must belong to the bytes the app plays.
#
# Loudness is evened out across the sūrahs (EBU R128, -16 LUFS) unless
# NORMALIZE=0 is set. Existing outputs are kept; delete one to redo it.
set -euo pipefail
src=${1:?folder of original recordings}
out=${2:?output folder}
mkdir -p "$out"
shopt -s nullglob
for f in "$src"/*; do
  name=$(basename "$f")
  n=$(printf '%s' "$name" | grep -oE '[0-9]+' | head -n1 || true)
  [ -n "$n" ] || { echo "skip    $name (no sūrah number in the name)"; continue; }
  n=$((10#$n))
  if [ "$n" -lt 1 ] || [ "$n" -gt 114 ]; then echo "skip    $name (sūrah $n?)"; continue; fi
  dst=$(printf '%s/%03d.m4a' "$out" "$n")
  if [ -s "$dst" ]; then echo "ok      $(basename "$dst")"; continue; fi
  filt=()
  [ "${NORMALIZE:-1}" = 1 ] && filt=(-af "loudnorm=I=-16:TP=-1.5:LRA=11")
  echo "encode  $name -> $(basename "$dst")"
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$f" -vn -map_metadata -1 \
    -ac 1 -ar 44100 "${filt[@]}" -c:a aac -b:a 64k -movflags +faststart "$dst.part.m4a"
  mv "$dst.part.m4a" "$dst"
done
echo "done: $(ls "$out"/*.m4a 2>/dev/null | wc -l) of 114 sūrahs in $out"
