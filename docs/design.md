# Tone: design

> 2026-12-11. Challenge: [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09). Deadline Dec 27, 11:59 PM PST (Dec 28, 1:29 PM IST). Idea and originality check: [../presage-round-two/ideas.md](../presage-round-two/ideas.md). Presentation targets: [../research/presentation-playbook.md](../research/presentation-playbook.md) (on the `rattle` branch).
>
> Kanak said "first finish everything", then do the camera recordings and the listening test last. So the calls below are mine, made without a question round, and marked as such. Every one can be changed.

## Intent

People who type to speak get a voice that sounds the same whether they are joking, asking or upset. Tone gives the typed sentence the tone your face is making, and speaks long text in phrases timed to your out-breaths, the way spoken phrases follow breath.

**For:** people who can type but cannot use their voice, and whose face and breathing still work: after a laryngectomy, on prescribed voice rest, people with selective mutism. Not for people whose facial movement is affected; the post says so.

**Prize fit:** Best Accessibility or Wellbeing Use (primary), Best Overall.

**10-second wow:** type "Really?" once; say it with a smile, with raised brows, with a frown; hear three different "Really?"s.

## Goals, non-goals, anti-goals

- Goals: two live Presage signals that each decide something you hear; works with no network after the SDK starts; a replay mode that runs the same engine from a recording; honest fallbacks shown on screen; a measured listening test in the post.
- Non-goals: voice cloning, neural TTS, other languages, mobile.
- Anti-goals (a failure even if it works): the face forces a tone the user didn't want (override always wins); anything recorded or sent without consent; any claim about health, emotion diagnosis or therapy; a demo that only works in replay.

## Constraints

- Presage rules: at least one live signal; DEV post with the six template headings in order; public repo, setup, demo video; Consent and Data Handling section naming storage, sharing, retention, deletion, SDK telemetry, AI services. No diagnosis or treatment claims, no covert monitoring. Individual entry.
- Hardware: MacBook Air (FaceTime camera), macOS `say`.
- Time: about 3 build days; camera validation and the listening test need Kanak and come last.

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| A. Node process with native SDK capture + local web UI over WebSocket + macOS `say` | Proven SDK path from Peek (main-process capture, telemetry off); `say` is offline; UI in any browser | **Chosen** (my call) |
| B. Electron app like Peek | One window, but adds packaging weight and nothing Tone needs | Rejected |
| C. Browser Web Speech API for speech | Prosody control is pitch/rate/volume per utterance only, voice set varies by browser | Rejected: per-word pitch steps are what give contour |

## Measured facts the design rests on (spikes, 2026-12-11)

- SDK `@smartspectra/node-sdk` 3.5.0 installs and loads; expression scores come as 8 types (ANGRY, CONTEMPT, DISGUST, FEAR, HAPPY, NEUTRAL, SAD, SURPRISE), confidence 0 to 100. Camera access must be granted to the app that launches Node (System Settings > Privacy & Security > Camera).
- macOS `say` (voice Samantha; also Moira, Rishi): `[[pbas]]` moves median pitch from 103 Hz (30) to 380 Hz (60); `[[rate]]` and `[[volm]]` work; `[[pmod]]` and `[[emph]]` do nothing; a final `?` rises (191 to 264 Hz), `.` and `!` fall (192 to 109 Hz); per-word `[[pbas]]` steps draw a contour (256 to 356 Hz across three words); `[[slnc]]` inserts pauses.
- Exhale-onset detection prototype on Kanak's Peek recording (gappy game session): 9 to 15 breaths/min against the SDK's 7 to 12. Not yet validated on a clean sitting recording.

## How it works

**Signals and what they decide**

| Signal | SDK field | What Tone does with it |
|---|---|---|
| Expressions | `face.expression[].scores` | Average over the 1.5 s before Speak, minus your neutral calibration, picks the tone and its strength |
| Upper breathing trace | `breathing.upperTrace` | Exhale onsets start each phrase of a long text |
| Validation status | `validationStatus` | Face not readable: neutral voice, banner says why |
| Breathing rate stable | `breathing.rate[].stable` | Not stable or no onset for 8 s: phrases go on a plain 2.5 s timer, banner says so |

**Tones (my call):** neutral, happy, surprised/asking, sad, angry/firm, worried (fear). Contempt and disgust fold into angry/firm. Each tone is a row in one prosody table: pitch base, contour shape (rise, fall, arch, flat), contour span (pitch steps across the phrase), rate, volume, and the ending (`?`, `.`, `!` or kept as typed). Strength scales the distance from neutral. A typed `?` is kept unless the tone says otherwise.

**Calibration (5 s):** neutral face and resting breath. Expression scores are taken relative to your own neutral, because a resting face often scores non-zero on one expression.

**Phrasing:** text is split into breath groups at sentence ends, then commas, then every 10 words at most.

**Override:** keys 1 to 6 (or buttons) pick a tone for the next phrase; 0 returns to the face. The override always wins.

**Modes:** live (SDK + camera) and replay (`--replay file.jsonl`), same engine. Every live session can be recorded to JSONL (only signal values, no video) when the user ticks Record; nothing is recorded otherwise.

## Consent and data handling (my call; goes in the post)

- The camera stays off until the user presses "Start camera" on a consent screen that says what is measured (expressions, upper-chest breathing), what is not (no video kept, no audio recorded), and what leaves the Mac. Video is processed on the Mac by the SDK (as established for Peek); SDK telemetry is off (`enableTelemetry: false`, which per Presage's Telemetry and Privacy doc transmits nothing for telemetry); the SDK still contacts Presage's servers to authenticate the API key and may download its model file.
- Storage: nothing by default. Optional local recording of signal values, deleted by deleting the file. Typed text is never stored.
- No AI service. Speech is made locally by macOS.

> [!NOTE]
> The SDK log said "Unable to resolve configured model path. Falling back to remote delivery if available": the model file is fetched from Presage, not frames sent. Re-read Presage's Telemetry and Privacy doc before publishing and quote it.

## Evaluation (needs Kanak, last)

1. Camera validation (about 20 min): 20 deliberate expressions (does the top expression separate?), 3 minutes of breathing at rest and while typing (onset agreement with the SDK's breathing rate).
2. Listening test: 5 listeners, 12 clips of the same sentences in plain `say` vs Tone, guess the intended tone from 6 choices. Report the hit rate whatever it is. A local page plays clips in random order and saves guesses to a local file.

## Left to the builder

File layout, test fixtures, exact prosody numbers (tuned by ear and by measured pitch), UI styling.
