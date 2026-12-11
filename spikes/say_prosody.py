"""Spike: do macOS `say` embedded commands change measured pitch and duration?

Usage: python3 -I spikes/say_prosody.py OUT_DIR VOICE [VOICE ...]
Renders "Really?" with different [[pbas]] / [[pmod]] / [[rate]] and prints the
median pitch (autocorrelation) and duration of each file.
"""
import os
import subprocess
import sys
import wave

import numpy as np

OUT = sys.argv[1]
VOICES = sys.argv[2:]
os.makedirs(OUT, exist_ok=True)
VARIANTS = {
    "plain": "Really?",
    "pbas30": "[[pbas 30]] Really?",
    "pbas60": "[[pbas 60]] Really?",
    "pmod0": "[[pmod 0]] Really?",
    "pmod80": "[[pmod 80]] Really?",
    "rate120": "[[rate 120]] Really?",
    "rate260": "[[rate 260]] Really?",
}


def pitch(path):
    w = wave.open(path)
    sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float)
    dur = len(x) / sr
    f0s = []
    hop, win = int(0.01 * sr), int(0.04 * sr)
    for i in range(0, len(x) - win, hop):
        seg = x[i:i + win] - x[i:i + win].mean()
        if np.sqrt((seg ** 2).mean()) < 300:
            continue
        ac = np.correlate(seg, seg, "full")[win - 1:]
        lo, hi = int(sr / 400), int(sr / 70)
        k = lo + int(np.argmax(ac[lo:hi]))
        if ac[k] > 0.3 * ac[0]:
            f0s.append(sr / k)
    return (np.median(f0s) if f0s else 0.0), (np.ptp(f0s) if f0s else 0.0), dur


for v in VOICES:
    for name, text in VARIANTS.items():
        p = os.path.join(OUT, f"{v}-{name}.wav")
        r = subprocess.run(["say", "-v", v, "-o", p, "--data-format=LEI16@22050", text], capture_output=True, text=True)
        if r.returncode:
            print(v, name, "FAILED", r.stderr.strip()[:80])
            continue
        f0, rng, dur = pitch(p)
        print(f"{v:10} {name:8} f0 {f0:6.1f} Hz  range {rng:6.1f}  dur {dur:4.2f} s")
