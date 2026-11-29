#!/bin/bash
# Reproduce the validation in results/final/ (about 45 min on 4 CPUs). First get the data (~1.4 GB):
#   python3 tools/fetch_gt.py 7 1 112 67 36 18 9 2 113 16       quran.com Alafasy timings + audio
#   for r in 6 9 10 3 2; do python3 tools/fetch_gt.py $r 1 67 36 18 9; done    five other reciters
#   python3 tools/make_test_sets.py                             classic files (downloaded), synthetic sets
set -u
cd "$(dirname "$0")"
PY=${PY:-.venv/bin/python}
OUT=${OUT:-results/final}
$PY validate.py --set r7           --surahs 1 112 67 36 18 9 2 --out $OUT/r7
$PY validate.py --set r7classic    --surahs 112 67 36 18 9     --out $OUT/r7classic
$PY validate.py --set synth_isti   --surahs 1 67 36 9          --out $OUT/synth_isti
$PY validate.py --set synth_repeat --surahs 67 36              --out $OUT/synth_repeat
$PY validate.py --set synth_broken --surahs 67 36              --out $OUT/synth_broken
for r in 6 9 10 3 2; do
  $PY validate.py --set r$r --surahs 1 67 36 18 9 --out $OUT/r$r
done
$PY tools/summarize.py $OUT/*/validation.json > $OUT/summary.txt
echo ALLDONE
