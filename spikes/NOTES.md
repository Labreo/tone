# Tone spikes (2026-12-11)

## SDK (`spikes/sdk-check.cjs`)
- `@smartspectra/node-sdk` 3.5.0 installs (install scripts allowed: koffi, protobufjs, esbuild) and loads.
- Cameras: FaceTime HD Camera, OBS Virtual Camera.
- Expression types: UNSPECIFIED 0, ANGRY 1, CONTEMPT 2, DISGUST 3, FEAR 4, HAPPY 5, NEUTRAL 6, SAD 7, SURPRISE 8; confidence 0 to 100.
- MetricType includes TALKING, FACE_LANDMARKS, BREATHING_AMPLITUDE, INHALE_EXHALE_RATIO.
- Run from a Claude-launched shell: "Camera access was not granted" (error 7). The launching app needs Camera permission; run from Terminal after granting it.

## `say` prosody (`spikes/say_prosody.py`, measured median f0 by autocorrelation)
| Variant (Samantha) | f0 | Duration |
|---|---|---|
| plain "Really?" | 207 Hz | 0.43 s |
| `[[pbas 30]]` | 103 Hz | 0.42 s |
| `[[pbas 60]]` | 380 Hz | 0.43 s |
| `[[pmod 0]]` / `[[pmod 80]]` | 207 Hz (no effect) | 0.43 s |
| `[[rate 120]]` / `[[rate 260]]` | 206 / 210 Hz | 0.47 / 0.31 s |
- Same pattern for Moira and Rishi. Fred (legacy) behaves oddly; Daniel gives octave errors in the tracker.
- `?` rises (191 to 264 Hz over the word), `.` and `!` fall (192 to 109 Hz). `[[emph +]]` has no effect. `[[volm 0.3]]` cuts RMS from 5453 to 793.
- Per-word `[[pbas 44]] Oh [[pbas 52]] really [[pbas 60]] now?` rises 256 to 356 Hz; the same words flat stay at 193 Hz. Contour comes from per-word pitch steps.

## Exhale onsets on a real trace (Peek recording, 2026-11-22, 226 s, 2,113 samples, 16 gaps over 1 s)
- Streaming EMA + rolling-range hysteresis + 1.5 s refractory: 9.0 to 14.7 breaths/min depending on parameters; SDK reported 7.2 to 12.3 (stable 9.7 to 12.3).
- Values include outliers (1st percentile -41.5, 99th +25.2) and long gaps: clip and reset on gaps.
- Not conclusive: needs a clean sitting recording (Kanak, at the end).

## Detector on the Peek trace (`spikes/validate-breath.ts`)
- Segments between gaps: 24, 4, 7, 3, 0, 0, 14, 4, 1, 10, 35, 3, 32, 1, 2, 14, 5 s. Too fragmented to tune on.
- gapMs 1000: 5.4 breaths/min (warm-up after each reset ate most cycles). gapMs 1500: 9.3/min, against SDK stable 9.7 to 12.3. Default set to 1500 (the SDK delivers the trace in packet slices).
- Lower hysteresis (0.15 to 0.2) gives 7.5 to 7.9/min: no better. Defaults kept: hysteresis 0.3, alpha 0.2, warm-up 4 s.

## Rendered clips, measured (`eval/measure_clips.py`, voice Samantha, strength 1)

| Clip | Median pitch | Contour (last third − first third) | Duration | Loudness (RMS) |
|---|---|---|---|---|
| s0-asking.wav | 241 Hz | +81 Hz | 0.41 s | 4119 |
| s0-firm.wav | 138 Hz | -77 Hz | 0.43 s | 5454 |
| s0-happy.wav | 206 Hz | -116 Hz | 0.38 s | 4128 |
| s0-neutral.wav | 220 Hz | +73 Hz | 0.42 s | 3139 |
| s0-plain.wav | 207 Hz | +73 Hz | 0.43 s | 5453 |
| s0-sad.wav | 114 Hz | -62 Hz | 0.47 s | 1806 |
| s0-worried.wav | 256 Hz | +83 Hz | 0.38 s | 2382 |
| s1-asking.wav | 230 Hz | +120 Hz | 1.29 s | 4967 |
| s1-firm.wav | 155 Hz | -80 Hz | 1.33 s | 6498 |
| s1-happy.wav | 244 Hz | -84 Hz | 1.19 s | 4911 |
| s1-neutral.wav | 193 Hz | -43 Hz | 1.33 s | 3742 |
| s1-plain.wav | 179 Hz | -43 Hz | 1.33 s | 6504 |
| s1-sad.wav | 128 Hz | -57 Hz | 1.47 s | 2147 |
| s1-worried.wav | 242 Hz | +94 Hz | 1.19 s | 2856 |

- Asking and worried both rise and sit high; they differ mainly in loudness and rate, so they are the pair most likely to be confused.
- Neutral is quieter than plain `say` (volume 0.8 vs 1.0).

## First live camera run (2026-12-12, Kanak, Terminal.app)

- Camera opened. Validation codes over 57 s: kChestNotVisible 918, kFaceTooLow 768, kFaceTooHigh 30, kOk 2. The SDK wants head and upper chest in frame; Tone had no hints for codes 4, 7, 15, 16, so the page showed nothing useful. Fixed: hints added; kChestNotVisible counts as a readable face (expressions need no chest).
- Presage side: device pairing POST timed out (5 s), "Usage verification failed. Status code: 0", then the expressions model fetch returned 503 "Model not available. Please retry." five times; the SDK went into an invalid state. Hosts answered 200 from this Mac minutes later. Fixed: Tone retries with a fresh SDK after 5, 10 and 20 s, then shows Try again.
- The expression model is not bundled (only face/pose landmark models ship in the package) and is not cached on disk: every session downloads it.

## Second live run (2026-12-12 11:23, framing fixed)

- The check passed the framing gate and ran to expression 11 of 18. Expression readings stopped 16 s into the check (one hold scored), breathing at 74 s, and the SDK reported "A network error occurred during SmartSpectra processing" only at 130 s; three retries then failed. This Mac reached Presage fine minutes later (15/15 requests, 0.8 s each; 0% packet loss).
- Fixed: a watchdog restarts the SDK after 15 s with no readings, or no expression readings while the face is found; eight retries over about 3 minutes, reset whenever readings flow; the check page pauses a step whose readings drop, marks it void, and redoes it; scoring skips voided steps.

## Third live run: full camera check completed (2026-12-12 11:36, Kanak)

`recordings/tone-check-2026-12-12T06-06-36-756Z.jsonl` (git-ignored). Face readable in 100% of status updates; 5 steps voided by dropouts and redone.

### Expressions, 18 holds (3 per expression), scored over each hold after 1 s reaction time

| Asked for | Presage labels, fixed mapping | Per-user nearest centroid, leave-one-out |
|---|---|---|
| happy (smile) | 3/3 | 3/3 |
| sad | 2/3 | 2/3 |
| surprise (raised brows, "asking") | 0/3 | 3/3 |
| angry ("firm") | 1/3 | 2/3 |
| fear ("worried") | 0/3 | 0/3 (2 read as surprise) |
| neutral (relaxed) | 0/3 | 2/3 |
| **All** | **6/18** | **12/18** (74% of 1.5 s windows) |

Raw SDK scores explain it: smiles score happy 99; raised brows score neutral 70 to 93 with surprise near 2; the relaxed face scores sad 41 to 63 (calibration window: sad 31); the worried face scores neutral, once surprise 53. Each expression still has its own pattern across the 8 scores, which a per-user centroid uses. One person, 3 reps each: small sample.

### Breathing

- Peaks of the upper-chest trace fall 0.41 s after the paced "breathe out" cue (IQR 0.22 to 0.88 s); troughs are smeared by the pause at the bottom of each breath (IQR -2.1 to 2.1 s). The "longer phase is the exhale" rule picked troughs: wrong. Fixed: out-breaths always start at peaks.
- After the fix: 22 of 24 paced exhale cues found, 1 extra, median delay 0.41 s. SDK rate 11.8/min while paced at 12.
- Free breathing: Tone counted 7.0 onsets/min against the SDK's 12.5. Cause: the trace spanned 9.4 units while paced but 0.1 to 2.4 in normal breathing straight after, and the detector's 12 s range window kept the paced swing, so shallow breaths never cleared 30% of it. `spikes/breath-tune.ts` swept window, hysteresis and smoothing: an 8 s window alone gives 13.0/min with the paced result unchanged (22 of 24, 1 extra). Lower hysteresis scores higher here (24 of 24 at 0.15) but was not taken: it would also pass more noise as breaths, and one recording is too little to tune three settings on. Fixed: window 8 s. Tuned on this one recording; the next check is the test.

### Face profile ("teach Tone your faces")

Built from the finding above: the profile keeps the mean 8-score vector per taught face; live, the nearest taught face sets the tone and strength is the position along the line from the relaxed face to it. Same-session leave-one-out on this check: **12 of 18** (SDK labels: 6 of 18). The check page now ends with "Teach Tone these faces"; the main page has a switch between taught faces and the SDK's labels. `npm run check-report -- <new check> --profile profiles/face.json` scores a later session against a profile taught earlier, the honest number for the post.

## Fourth live run: second camera check, 6 hours later (2026-12-12 17:19, Kanak)

`recordings/tone-check-2026-12-12T11-49-21-707Z.jsonl`. Face readable 97%. Profiles kept: `profiles/face-taught-2026-12-12.json` (morning), `profiles/face-taught-2026-12-12-pm.json` (evening; Kanak pressed Teach, so `face.json` is now the evening one).

| | Morning check | Evening check | Both (36 holds) |
|---|---|---|---|
| SDK labels | 6/18 | 11/18 | 17 |
| Taught, same session, leave one out | 12/18 | 12/18 | 24 |
| Taught in the other session | 15/18 (taught pm) | 13/18 (taught am) | **28** |

- SDK-label accuracy moves a lot between sessions (6 to 11); taught faces hold in both directions.
- Cross-session beats same-session leave-one-out, probably because the other session's profile uses all 18 holds.
- Raised brows (3/6 cross) and worried (4/6) are still the weakest.

Breathing, untuned session: paced 23 of 24, 1 extra, median 0.38 s, SDK 12.3/min at a 12/min pace. Free breathing: Tone 9.0/min vs SDK 11.6. Not re-tuned (one more recording would be tuning to it).

## Listening test, listener 1 = the author (2026-12-12 20:12, Kanak)

`eval/listening/tone-listening-Kanak-1797086560457.json`, scored with `npm run score`. Page logic checked: answers record the clip actually played.

- Tone clips: right tone named **1 of 12** (8%; chance 17%). Plain `say` clips: 2 of 12.
- But a change is heard: all 10 non-neutral Tone clips were heard as some non-neutral tone, while plain clips were heard as neutral 8 of 12.
- Happy and asking swapped both ways, 4 of 4 (both are higher pitch with a lift; happy's `!` on "Really" still sounds like a question).
- Sad heard as firm or worried; firm heard as asking or sad; worried heard as sad or asking.
- Reading: the `say` voice moves, but six tones built from pitch base, a word-by-word contour, rate and volume are not far enough apart to name. Measured pitch differences (asking +81 Hz, firm -77 Hz) did not translate into nameable tones for this listener.
- One listener, who knew the design. Not re-tuned yet.

## Four voices (2026-12-12, after the first listening test)

Six tones cut to four: neutral, happy, asking, low. Face to voice: smile → happy; raised brows, worried → asking; sad, frown (angry, contempt, disgust) → low. Old saved profiles still work (the face, not the stored tone, decides).

Prosody is now body pitch + last-word pitch (no contour shapes): `say` speaks "!" exactly like "." (identical audio), and the old happy rose like a question. Rendered and measured (`eval/measure_clips.py`):

| Clip | Median pitch | Last third − first third | Duration | RMS |
|---|---|---|---|---|
| s0 "Really?" neutral / happy / asking / low | 220 / 244 / 329 / 93 Hz | +73 / −139 / +86 / −8 Hz | 0.42 / 0.36 / 0.42 / 0.47 s | 3139 / 5476 / 4134 / 1843 |
| s1 "I will see you on Monday." | 193 / 356 / 185 / 97 Hz | −43 / −139 / +155 / −15 Hz | 1.33 / 1.12 / 1.33 / 1.47 s | 3742 / 6495 / 4971 / 2148 |
| s2 "The results came in today." | 190 / 339 / 193 / 96 Hz | −43 / −127 / +156 / −14 Hz | 1.45 / 1.23 / 1.45 / 1.60 s | 3168 / 5487 / 4228 / 1816 |

Weak spot: neutral "Really?" keeps the typed "?" and rises too (+73 Hz); asking is higher (329 vs 220 Hz) but the same shape.

Face scores with four voices (same recordings, same profiles):

| | Morning | Evening | Both (36) |
|---|---|---|---|
| SDK labels | 10/18 | 15/18 | 25 |
| Taught, same session (leave one out) | 15/18 | 14/18 | 29 |
| Taught in the other session | 17/18 | 14/18 | **31** |

Evening: SDK labels beat taught faces by one hold. Taught faces still fix relaxed (1 → 4 of 6) and raised brows (2 → 4 of 6).

Listening test round 2 clips: 3 sentences x 4 voices x (plain, Tone) = 24 trials. Round 1 manifest kept in `eval/listening/round1-clips/manifest.json`.

## Listening test round 2, four voices (2026-12-12, Kanak)

`eval/listening/tone-listening-KW-1797087059859.json`. 24 trials, chance 25%.

- Tone clips: **8 of 12** (67%). Plain `say`: 3 of 12 (25%, chance).
- By voice: low 3/3, happy 2/3, neutral 2/3, asking 1/3 (heard as happy 2 of 3).
- Round 1 (six voices) was 1 of 12. Same listener, who knew the design and had seen round 1's confusions, so round 2 is biased upward; not re-tuned after it.
