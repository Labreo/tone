# Tone implementation plan

**Goal:** a local app where expressions set the tone of typed speech and exhale onsets pace its phrases.
**Architecture:** Node process (TypeScript, bundled by esbuild) runs the SmartSpectra SDK with native camera capture, the engine and `say`; a static web page talks to it over WebSocket. Replay mode feeds a JSONL recording through the same engine.
**Stack:** Node 22, `@smartspectra/node-sdk` 3.5.0, `ws`, esbuild, vitest, macOS `say`.
**Spec:** [design.md](design.md)

## Global constraints

- SDK telemetry off; camera only after consent; no video or audio stored; typed text never stored.
- Override beats face, always.
- No diagnosis, emotion-detection or therapy language anywhere (UI, README, post).
- Commits: `git -c user.name=Labreo commit`, no attribution lines, branch `tone`, never pushed without Kanak's yes.

## Review focus

1. Face lost mid-phrase: tone falls back to neutral, banner says why.
2. No exhale onset for 8 s (holding breath, talking, bad trace): timer pacing takes over, banner says so.
3. Trace outliers (values of -41 and +25 seen in real data) and gaps over 1 s: detector clips and resets, no phantom onsets.
4. Empty text, only punctuation, or a 60-word sentence: no crash; long sentences split at 10 words.
5. A second Speak while speaking: queued after the current text, not interleaved.

## Tasks

1. **Scaffold:** `tsconfig.json`, `scripts/build.mjs`, `vitest.config.ts`, `.gitignore`, `src/types.ts` (`Tone`, `ExpressionScores`, `SignalEvent`).
2. **Phrases:** `src/engine/phrases.ts` `splitPhrases(text: string, maxWords = 10): Phrase[]` where `Phrase = { text: string; ending: '?' | '.' | '!' | '' }`. Tests: sentence and comma splits, 10-word cap, empty input, typed ending kept.
3. **Expressions:** `src/engine/expression.ts` `ExpressionWindow` with `add(t, scores)`, `calibrate(fromT, toT)`, `toneAt(t, windowMs = 1500): { tone, strength, top }`. Relative to calibration; strength 0 to 1; below 0.15 strength is neutral; no samples in window gives `null`. Tests: smile maps to happy, contempt folds into angry, resting bias removed by calibration, stale window gives null.
4. **Prosody:** `src/engine/prosody.ts` `PROSODY: Record<Tone, ProsodyRow>`, `prosodyFor(tone, strength): Prosody`, `toSayText(phrase, prosody): string`. Per-word `[[pbas]]` steps for the contour, `[[rate]]`, `[[volm]]`, ending rule. Tests: neutral at strength 0 equals the neutral row; question tone ends with `?`; contour steps rise for rise and fall for fall; strength scales distance from neutral.
5. **Breath:** `src/engine/breath.ts` `ExhaleDetector.push(t, value): number | null` (onset time) with clipping, EMA, rolling-range hysteresis, 1.5 s refractory, gap reset; `BreathGate` (`ready(now)`, `onOnset(t)`, `mode: 'breath' | 'timer'`, 8 s no-onset fallback, 2.5 s timer). Tests: 12/min synthetic sine with noise gives 12 ± 1 onsets per minute; outliers make no onsets; gap resets; fallback switches after 8 s and back after 2 onsets.
6. **Engine and speaker:** `src/engine/engine.ts` `Engine` with `speak(text, override?)`, phrase queue gated by `BreathGate`, tone from `ExpressionWindow` at Speak time (override wins, face lost gives neutral); `src/speech/say.ts` `SayRunner` (spawn `say -v Samantha`, no shell). Tests with a fake clock and fake runner.
7. **Signals:** `src/signals/presage.ts` (SDK wrapper, Peek's main-process pattern), `src/signals/decode.ts` `decodePacket(buf, now): SignalEvent[]` (tested with packets built by `Metrics.encode`), `src/signals/replay.ts` (JSONL reader with original timing) and `recorder.ts`.
8. **Server and UI:** `src/server.ts` (HTTP static + WebSocket, `--replay`, `--port`), `web/index.html`, `web/app.js`, `web/style.css`: consent screen, calibration, text box, Speak, override keys, expression bars, breath trace with onsets, prosody readout, fallback banners.
9. **Listening test:** `eval/make-clips.mjs` renders the 12-clip set (plain vs Tone) to `eval/clips/`; `eval/listen.html` plays them shuffled and saves guesses as JSON for download. `eval/score.mjs` prints the table.
10. **Docs:** README (setup, camera permission, key, replay, tests), sample replay file labelled synthetic, then the post after Kanak's recordings.
