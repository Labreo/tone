# Data behind the write-up

Two camera checks by the author, Kanak Waradkar, recorded on 12 December 2026 six hours apart, and the faces Tone learned from each. Published with his consent so every number in [`docs/post/tone-post.md`](../docs/post/tone-post.md) can be re-run: `npm run reproduce`.

| File | What it is |
|---|---|
| `checks/tone-check-2026-12-12T06-06-36-756Z.jsonl` | Morning camera check |
| `checks/tone-check-2026-12-12T11-49-21-707Z.jsonl` | Evening camera check |
| `profiles/face-taught-morning.json` | Faces taught from the morning check: mean 8 expression scores per face |
| `profiles/face-taught-evening.json` | Faces taught from the evening check |

**What is in them:** numbers only, as the SmartSpectra SDK reported them. One JSON object per line: `expression` (8 scores, 0 to 100), `breath` (upper-chest trace value), `breathRate`, `face` (validation status), and `mark` (which step of the check was running: `hold:happy`, `paced-start`, `exhale` cue, `void` when readings dropped). Times `t` are milliseconds. No video, image, audio or typed text.

**What they are not:** they are not health data and say nothing about anyone's health or feelings. They are one person's held, deliberate expressions and breathing, used to measure how well Tone works.

The check itself (`npm run check`) asked for: a smile, a sad face, raised brows, a firm frown, a worried face and a relaxed face, three times each for 4 s; 2 minutes of breathing paced at 12 a minute; 1 minute of normal breathing.
