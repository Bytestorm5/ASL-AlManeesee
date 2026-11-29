# The development fixture's Qurʾān "recitation": a tone per āyah with a pause between, so the
# follow-along player can be built and tested with no one's real recording. Regenerate with
#   python3 fixtures/quran/make-fixture.py fixtures/quran <tmp>/tim
#   node scripts/quran-timings.ts --timings <tmp>/tim --audio fixtures/quran --out fixtures/quran-recitation.json
import json, subprocess, sys, os
out_audio, out_tim = sys.argv[1], sys.argv[2]
os.makedirs(out_audio, exist_ok=True); os.makedirs(out_tim, exist_ok=True)
AYAT = {1: 7, 112: 4, 113: 5, 114: 6}
for s, n in AYAT.items():
    parts, t, ayahs, intro = [], 0.4, [], None
    segs = [('sil', 0.4)]
    if s != 1:
        segs += [('tone', 2.0, 330), ('sil', 0.6)]
        intro = {'start': 0.4, 'end': 2.4}
        t = 3.0
    for k in range(n):
        d = 1.6 + 0.2 * (k % 3)
        segs += [('tone', d, 440 + 40 * k), ('sil', 0.6)]
        ayahs.append({'ayah': k + 1, 'start': round(t, 2), 'end': round(t + d, 2)})
        t += d + 0.6
    inputs, labels = [], []
    for i, sg in enumerate(segs):
        if sg[0] == 'sil':
            inputs += ['-f', 'lavfi', '-t', str(sg[1]), '-i', 'anullsrc=r=44100:cl=mono']
        else:
            inputs += ['-f', 'lavfi', '-t', str(sg[1]), '-i', f'sine=frequency={sg[2]}:sample_rate=44100']
        labels.append(f'[{i}:a]')
    filt = ''.join(labels) + f'concat=n={len(segs)}:v=0:a=1,volume=0.3[a]'
    dst = os.path.join(out_audio, f'{s:03d}.m4a')
    subprocess.run(['ffmpeg', '-nostdin', '-loglevel', 'error', '-y', *inputs, '-filter_complex', filt, '-map', '[a]',
                    '-ac', '1', '-c:a', 'aac', '-b:a', '24k', '-movflags', '+faststart', dst], check=True)
    json.dump({'surah': s, 'audio': dst, 'duration': round(t, 2), 'intro': intro, 'ayahs': ayahs},
              open(os.path.join(out_tim, f'{s:03d}.json'), 'w'))
    print(s, round(t, 2), os.path.getsize(dst))
