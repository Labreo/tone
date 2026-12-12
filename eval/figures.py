"""Renders the post's figures from docs/post/figures/data.json (made by `npm run figure-data`).
Usage: python3 -I eval/figures.py docs/post/figures"""
import json, sys
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap

out = Path(sys.argv[1])
d = json.loads((out / "data.json").read_text())
TEXT, TEXT2, GRID, SURF = "#191919", "#666666", "#e6e6e6", "#ffffff"
BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
RAMP = ["#ffffff", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]
FACE = {"happy": "Smile", "sad": "Sad", "surprise": "Raised brows", "angry": "Firm frown", "fear": "Worried", "neutral": "Relaxed"}
plt.rcParams.update({"font.family": "Helvetica", "font.size": 11, "text.color": TEXT, "axes.labelcolor": TEXT2,
                     "xtick.color": TEXT2, "ytick.color": TEXT2, "axes.edgecolor": GRID, "figure.facecolor": SURF, "axes.facecolor": SURF})
src = f"One person, 3 holds per face, Tone camera check ({d['source'][11:21]})."

# 1. What the SDK scores for each face you make.
order = ["neutral", "happy", "surprise", "sad", "angry", "fear"]
rows = [d["faces"].index(f) for f in order]
heat = [d["heat"][r] for r in rows]
fig, ax = plt.subplots(figsize=(9, 4.6), dpi=200)
ax.imshow(heat, cmap=LinearSegmentedColormap.from_list("blue", RAMP), vmin=0, vmax=100, aspect="auto")
ax.set_xticks(range(8), d["scoreOrder"]); ax.set_yticks(range(6), [FACE[f] for f in order])
ax.set_xticks([x - 0.5 for x in range(1, 8)], minor=True); ax.set_yticks([y - 0.5 for y in range(1, 6)], minor=True)
ax.grid(which="minor", color=SURF, linewidth=2); ax.tick_params(which="both", length=0)
for s in ax.spines.values(): s.set_visible(False)
for i, row in enumerate(heat):
    for j, v in enumerate(row):
        if v >= 25: ax.text(j, i, f"{v:.0f}", ha="center", va="center", fontsize=10, color=SURF if v >= 55 else TEXT)
ax.set_xlabel("Presage SmartSpectra expression score (0 to 100), mean over the held seconds")
ax.set_ylabel("Face I made")
ax.set_title("Raised brows score as “neutral”; my relaxed face scores as “sad”", loc="left", fontsize=13, pad=12)
fig.text(0.01, 0.01, src + " Scores of 25 or more are labelled.", fontsize=9, color=TEXT2)
fig.tight_layout(rect=(0, 0.04, 1, 1)); fig.savefig(out / "sdk-scores-by-face.png"); plt.close(fig)

# 2. Holds read right: SDK labels vs taught faces, same session and other session.
acc = {a["face"]: a for a in d["accuracy"]}
n = acc[order[0]]["holds"]
two = bool(d.get("second"))
series = [("sdk", BLUE, "SDK labels"), ("taught", ORANGE, "Taught, same session (leave one out)")]
if two: series.append(("other", AQUA, "Taught in the other session"))
fig, ax = plt.subplots(figsize=(9, 4.4), dpi=200)
w = 0.8 / len(series)
for k, (key, col, name) in enumerate(series):
    xs = [i + (k - (len(series) - 1) / 2) * w for i in range(6)]
    vals = [acc[f][key] for f in order]
    ax.bar(xs, [max(v, n * 0.012) for v in vals], width=w - 0.03, color=col, label=name, zorder=2)
    for x, v in zip(xs, vals): ax.text(x, v + n * 0.02, f"{v}", ha="center", va="bottom", fontsize=9, color=TEXT)
ax.set_xticks(range(6), [FACE[f] for f in order]); ax.set_ylim(0, n * 1.22); ax.set_yticks(range(0, n + 1, max(1, n // 3)))
ax.set_ylabel(f"Holds read as the intended tone (of {n})")
ax.grid(axis="y", color=GRID, zorder=0); ax.tick_params(length=0)
for s_ in ["top", "right", "left"]: ax.spines[s_].set_visible(False)
tot = lambda key: sum(a[key] for a in d["accuracy"])
total = sum(a["holds"] for a in d["accuracy"])
title = (f"Faces taught in one session, read in the other: {tot('other')} of {total} right; SDK labels: {tot('sdk')} of {total}"
         if two else f"Teaching Tone my faces: {tot('sdk')} of {total} holds right before, {tot('taught')} of {total} after")
ax.set_title(title, loc="left", fontsize=12.5, pad=12)
ax.legend(frameon=False, loc="upper left", ncol=len(series), fontsize=9.5, bbox_to_anchor=(0, 1.0))
note = ("One person, two camera checks 6 hours apart on 12 Dec 2026, 3 holds per face in each." if two else src)
fig.text(0.01, 0.01, note + " Raised brows and worried are the faces it mixes up most.", fontsize=9, color=TEXT2)
fig.tight_layout(rect=(0, 0.04, 1, 1)); fig.savefig(out / "taught-vs-sdk.png"); plt.close(fig)

# 3. Paced breathing: cue, chest trace, detected out-breath start.
b = d["breath"]; t0 = b["from"]
tr = [(t - t0) / 1000 for t, _ in b["trace"]]; v = [x for _, x in b["trace"]]
fig, ax = plt.subplots(figsize=(9, 3.6), dpi=200)
for c in b["cues"]: ax.axvline((c - t0) / 1000, color=TEXT2, linewidth=1, linestyle=(0, (3, 3)), zorder=1)
ax.plot(tr, v, color=BLUE, linewidth=2, zorder=2, label="Upper-chest trace (SDK)")
pk = [(p - t0) / 1000 for p in b["peaks"]]
import bisect
pv = [v[min(bisect.bisect_left(tr, p), len(v) - 1)] for p in pk]
ax.scatter(pk, pv, s=70, color=ORANGE, edgecolor=SURF, linewidth=2, zorder=3, label="Out-breath start Tone found")
ax.plot([], [], color=TEXT2, linewidth=1, linestyle=(0, (3, 3)), label="“Breathe out” cue")
ax.set_xlabel("Seconds"); ax.set_yticks([]); ax.tick_params(length=0)
for s in ["top", "right", "left"]: ax.spines[s].set_visible(False)
ax.set_xlim(0, (b["to"] - t0) / 1000)
ax.set_title("Each out-breath is found about 0.4 s after the cue (22 of 24 over 2 minutes)", loc="left", fontsize=13, pad=12)
ax.legend(frameon=False, loc="upper center", bbox_to_anchor=(0.5, -0.22), ncol=3, fontsize=10)
fig.text(0.01, 0.01, f"30 s of paced breathing at 12 a minute, one person, Tone camera check ({d['source'][11:21]}). Dots sit on the raw trace; Tone finds them on a smoothed copy.", fontsize=9, color=TEXT2)
fig.tight_layout(rect=(0, 0.04, 1, 1)); fig.savefig(out / "breath-paced.png"); plt.close(fig)
print("wrote", *sorted(p.name for p in out.glob("*.png")))
