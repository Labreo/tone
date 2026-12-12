"""Stitch the demo: screencast frames (named by wall-clock ms) + Tone's saved speech (named by start ms).

Usage: python3 -I assemble.py <capture dir> <out.mp4>
The capture dir holds frames/*.jpg, speech/*.wav and timeline.json from capture.mjs.
"""
import json, os, subprocess, sys

src, out = sys.argv[1], sys.argv[2]
frames = sorted(int(f[:-4]) for f in os.listdir(f'{src}/frames') if f.endswith('.jpg'))
speech = sorted(int(f[:-4]) for f in os.listdir(f'{src}/speech') if f.endswith('.wav'))
tl = json.load(open(f'{src}/timeline.json'))
mk = {m['label']: m['t'] for m in tl['marks']}
end = mk['done']
t0 = frames[0]
# The replay runs the whole recording; cut the wait between the first seconds after Start and the smile.
keep = [(t0, mk['start'] + 5000)] + ([(mk['cut-in'] - 600, mk['cut-out']), (mk['cut-in-2'] - 300, end)] if 'cut-out' in mk else [(mk['cut-in'] - 600, end)])
def video_ms(t):
    acc = 0
    for a, b in keep:
        if a <= t <= b: return acc + t - a
        acc += b - a
    return None
total = sum(b - a for a, b in keep)

# Frames arrive only when the page changes, so hold each until the next one (concat demuxer durations).
shown = []  # (video ms, frame) in order; each kept segment opens on the frame on screen at its start
for a, b in keep:
    before = [x for x in frames if x <= a]
    seg = ([before[-1]] if before else []) + [x for x in frames if a < x <= b]
    shown += [(video_ms(max(x, a)), x) for x in seg]
lst = f'{src}/frames.txt'
with open(lst, 'w') as f:
    for (va, x), nxt in zip(shown, shown[1:] + [(total, None)]):
        f.write(f"file 'frames/{x}.jpg'\nduration {max(nxt[0] - va, 1) / 1000:.3f}\n")
    f.write(f"file 'frames/{shown[-1][1]}.jpg'\n")
speech = [s for s in speech if video_ms(s) is not None]

cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst]
for s in speech:
    cmd += ['-i', f'{src}/speech/{s}.wav']
parts = [f'[{i + 1}:a]adelay={video_ms(s)}|{video_ms(s)},aresample=48000[a{i}]' for i, s in enumerate(speech)]
mix = ''.join(f'[a{i}]' for i in range(len(speech)))
fc = ';'.join(parts + [f'{mix}amix=inputs={len(speech)}:normalize=0,volume=1.8,apad[aout]',
                       '[0:v]fps=30,scale=-2:1080:flags=lanczos,pad=1920:1080:(ow-iw)/2:0:color=0x1b1a18,format=yuv420p[vout]'])
cmd += ['-filter_complex', fc, '-map', '[vout]', '-map', '[aout]', '-t', f'{total / 1000:.3f}',
        '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]
subprocess.run(cmd, check=True)
print(f'{out}: {total / 1000:.1f} s, {len(shown)} frames, {len(speech)} utterances at',
      [round(video_ms(s) / 1000, 1) for s in speech])
