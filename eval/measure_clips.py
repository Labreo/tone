"""Measure pitch, contour, duration and loudness of the rendered clips.

Usage: python3 -I eval/measure_clips.py web/listen/clips   (needs numpy)
"""
import glob
import os
import sys
import wave

import numpy as np


def f0_track(x, sr):
    hop, win = int(0.01 * sr), int(0.04 * sr)
    out = []
    for i in range(0, len(x) - win, hop):
        s = x[i:i + win] - x[i:i + win].mean()
        if np.sqrt((s ** 2).mean()) < 300:
            continue
        ac = np.correlate(s, s, "full")[win - 1:]
        lo, hi = int(sr / 400), int(sr / 70)
        k = lo + int(np.argmax(ac[lo:hi]))
        if ac[k] > 0.3 * ac[0]:
            out.append(sr / k)
    return np.array(out)


print("| Clip | Median pitch | Contour (last third − first third) | Duration | Loudness (RMS) |")
print("|---|---|---|---|---|")
for p in sorted(glob.glob(os.path.join(sys.argv[1], "*.wav"))):
    w = wave.open(p)
    sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float)
    f = f0_track(x, sr)
    q = max(1, len(f) // 3)
    print(f"| {os.path.basename(p)} | {np.median(f):.0f} Hz | {np.median(f[-q:]) - np.median(f[:q]):+.0f} Hz | {len(x) / sr:.2f} s | {np.sqrt((x ** 2).mean()):.0f} |")
