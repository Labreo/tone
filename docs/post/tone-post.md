---
title: "My webcam thought my raised eyebrows were \"neutral\", so I taught it my face. Now my typed words come out in my tone of voice."
published: false
tags: devchallenge, presagechallenge, accessibility, webdev
cover_image: https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/cover.png
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09)*

## What I Built

Type "Really?" into a text-to-speech app and it says "Really?" the same way every time. It can't tell whether you're surprised, delighted or fed up, because the person typing can't say it out loud. Text-to-speech is the voice of people who can type but can't speak: after a laryngectomy, on prescribed voice rest, or with selective mutism. Their face still does what a voice would do.

**Tone** reads your face and your breathing through an ordinary webcam with the Presage SmartSpectra SDK, then speaks what you typed in the tone your face is making. Smile and "Really?" comes out high and bright. Raise your eyebrows and it comes out as a question. Frown and it comes out low and slow. Long text is spoken in phrases, and each phrase starts as you breathe out, the way spoken phrases follow breath.

![Tone's page replaying my recorded camera check. A smile is read as Happy 95% through my taught faces; the breathing trace marks out-breath starts; the Spoken list says "Really" was said in the happy voice, started at once, pitch 60 to 56, 215 words a minute.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/page-replay.png)

Three things I didn't plan for turned out to matter most, and all three came from measuring myself:

1. **The SDK's labels didn't match my faces.** My raised eyebrows scored "neutral" 79 out of 100, and my relaxed face scored "sad" 55. Using the labels directly, Tone gave the intended voice for **25 of 36** held faces over two sessions, and only 10 of 18 in one of them. So Tone now learns *your* faces from one camera check and matches against all 8 expression scores. Taught in one session and tested in the other, it got **31 of 36**.
2. **Six voices were too many to hear.** In my first listening test I named the right tone for 1 of 12 clips: I could hear the voice change, but happy and asking sounded the same. So Tone now has four voices built to be far apart. Same test again: **8 of 12**, against 3 of 12 for plain speech (chance is 3).
3. **The out-breath is the peak of the chest trace, not the longer half.** My first rule picked the wrong turn of the breathing trace and found 1 of 24 paced out-breaths. Measured against the cue, peaks land about 0.4 s after it, so Tone now uses peaks: **22 of 24**, then **23 of 24** in a second session it was never tuned on.

It runs on a Mac with the built-in camera and the macOS voice. Nothing is uploaded by Tone.

## Demo

{% youtube Y2yCrRGzXpA %}

This is Tone replaying my second camera check, recorded live with the SmartSpectra SDK on 12 December. The face and breathing signals are that recording, unchanged. Tone reads the face with the faces I taught it six hours earlier, in the morning check, and its voice is generated as the replay plays. My face isn't in the video because Tone never saves video. One cut skips four minutes of held faces, and a second cut skips half a minute of breathing. Near the end it shows the SDK call in `src/signals/presage.ts` and lines from the recording itself. `npm run demo-video` re-makes the video from the files in the repo.

| Smile | Raised brows | Frown |
|---|---|---|
| ![Smile read as Happy, rising from 87% to 100%. Tone says "Really" in the happy voice: pitch 60 falling to 56, 215 words a minute.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/demo-smile.gif) | ![Raised brows read as Asking 78%. Tone says "Really" in the asking voice: pitch 44, rising to 55 on the last word.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/demo-brows.gif) | ![Frown read as Low 100%. Tone says "Really" in the low voice: pitch 36 falling to 32, 135 words a minute, volume 0.6.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/demo-frown.gif) |

What happened in that take, from the page's own Spoken list:

| # | Said | Voice | Why | Started |
|---|---|---|---|---|
| 1 | "Really?" | happy | smile, 100% | at once |
| 2 | "Really?" | low | I pressed Low while still smiling | after a pause |
| 3 | "Really?" | neutral | relaxed face | at once |
| 4 | "Really?" | low | frown, 100% | at once |
| 5 | "Really?" | asking | raised brows, 87% | at once |
| 6 to 10 | the paragraph, 5 phrases | neutral ×3, then asking ×2 (52%, 71%) | my face as read during the breathing part | first at once, the other 4 each on an out-breath |

The paragraph was spoken while I breathed at 12 a minute (the SDK read 12.0). I wasn't trying to look like I was asking in the last two phrases; that's how the taught faces read my face at that moment, and the replay keeps it as recorded.

### Using it

- **Type, then speak.** Cmd+Enter speaks. Your face picks one of four voices and how strongly; the 1.5 s before each phrase decides, so you can set your face, then press Speak.
- **You can always overrule it.** Four tone buttons (Option+1 to 4) win over your face until you hand control back with Option+0. A face read wrongly never gets the last word.
- **It tells you why.** Every spoken phrase is listed with its voice, whether your face or a button chose it, how strong it was, whether it waited for an out-breath, and the pitch and speed used.
- **It says what's wrong.** If your face or chest isn't in view, the page says how to sit instead of guessing. If no out-breath shows for 8 s, pacing falls back to a fixed pause and the page says so.
- **Teach it once.** A 6-minute camera check ends with "Teach Tone these faces"; after that the page reads your face with your own faces. You can switch back to the SDK's labels with one tick.

## Code

{% github Labreo/tone %}

```bash
git clone https://github.com/Labreo/tone && cd tone
npm install
echo "PRESAGE_API_KEY=your-key" > .env       # free key from physiology.presagetech.com
npm start                                     # opens the consent page on 127.0.0.1:8780
npm run check                                 # optional 6-minute camera check, then "Teach Tone these faces"
npm test                                      # 95 tests
```

No camera? `npm run replay` plays a recorded signal file through the same engine.

**You can re-run the results.** Both of my camera checks (numbers only: expression scores and the breathing trace, no video) and both listening-test answer files are in the repo, and `npm run reproduce` prints the face, breathing and listening results below from them, no camera or API key needed.

Stack: TypeScript on Node 22, `@smartspectra/node-sdk` 3.5.0 for the camera and signals, a local WebSocket to the page, and macOS `say` with inline pitch and rate commands for speech.

## How It Responds to Human Signals

| Signal | SmartSpectra field | What Tone does with it |
|---|---|---|
| Facial expressions | `face.expression[].scores` (8 types, 0 to 100) | The 1.5 s before each phrase picks the tone and its strength: nearest of your taught faces, or the SDK's labels if you haven't taught it |
| Upper-chest breathing trace | `breathing.upperTrace` | Each phrase after the first starts at the next peak of the trace (your out-breath) |
| Face validation | `validationStatus` | Face not readable: neutral voice, and the page says what to fix ("sit back so the top of your chest is in view") |
| Breathing rate | `breathing.rate` | Shown on the page. No out-breath for 8 s switches pacing to a fixed pause, and the page says so |

### Wiring the SDK

Tone asks for two things, breathing and expressions, and lets the SDK open the camera itself, so no video frame ever reaches Tone's code. Shortened from [`src/signals/presage.ts`](https://github.com/Labreo/tone/blob/main/src/signals/presage.ts):

```ts
const sdk = new ss.SmartSpectraSDK({
  apiKey: this.apiKey,
  requestedMetrics: [...ss.breathingMetrics, ss.MetricType.EXPRESSIONS],
  enableTelemetry: false,
});
sdk.on('validationStatus', (code) => { /* tell the user how to sit */ });
sdk.on('metrics', (buf) => { /* decode, then feed the voice and the pacing */ });
sdk.useCamera(ss.CameraSelection.byId(cam.id), { width: 1280, height: 720, fps: 30 });
sdk.start();
```

The same file holds the watchdog. In an early live run the expression readings stopped 16 seconds in with no error at the time, while breathing carried on. Tone now notices the silence itself and reopens the SDK.

### Face to voice

Tone started with six voices: neutral, happy, asking, sad, firm and worried. Each set macOS `say`'s pitch, pitch shape, rate and volume, and on a pitch tracker they were all different. Then I took my own blind listening test: 24 clips in random order, half plain `say`, half Tone. I named the intended tone for **1 of 12** Tone clips, worse than guessing. I could hear that something changed (I never heard a happy, asking, sad, firm or worried clip as neutral), but happy and asking swapped every time, and sad, firm and worried blurred together.

So I cut to four voices and pushed them apart, each on more than one dimension:

| Voice | Your face | Pitch set: words, then last word | Speed (wpm) | Volume | Measured pitch | Start to end |
|---|---|---|---|---|---|---|
| Neutral | relaxed | 46, 46 | 180 | 0.8 | 193 Hz | falls 43 Hz |
| Happy | smile | 60, 56 | 215 | 1.0 | 356 Hz | **falls 139 Hz** |
| Asking | raised brows, worried | 44, 56 | 175 | 0.85 | 185 Hz | **rises 155 Hz** |
| Low | sad, frown | 36, 32 | 135 | 0.55 | 97 Hz | falls 15 Hz |

*The last two columns are measured on the rendered clips of "I will see you on Monday."*

The key change is the last word. Happy used to rise like a question; now it starts high and comes down. Asking stays level and jumps on the last word.

Then the same blind test again, 24 clips in random order, now three sentences and four choices:

| Listening test (listener: me, the author) | Plain `say` | Tone |
|---|---|---|
| Round 1, six voices (chance 2 of 12) | 2 of 12 | **1 of 12** |
| Round 2, four voices (chance 3 of 12) | 3 of 12 | **8 of 12** |

In round 2, low was right 3 of 3, happy and neutral 2 of 3 each, and asking only 1 of 3: I heard it as happy twice, because both now have a high word in them. Plain speech stayed at chance, as it should, since it's the same clip whatever the intended tone. One listener who knew the design is weak evidence, so the measured pitch in the table above is the stronger claim; the listening test is what told me which voices to fix.

### What my face actually scores

I built a 6-minute camera check: hold each of six faces three times, breathe to a pacing circle for 2 minutes, then breathe normally for 1 minute. Here is what SmartSpectra scored for each face I made:

![Heatmap of mean SmartSpectra expression scores for six faces held three times each. Smile scores happy 99. Raised brows score neutral 79, not surprise. The relaxed face scores sad 55. Sad scores sad 64. The firm frown splits between angry 48 and sad 38. Worried scores neutral 51.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/sdk-scores-by-face.png)

A smile is unmistakable. Everything else lands somewhere I didn't expect. My raised eyebrows, the face that should mean "asking", score as **neutral**. My resting face scores as **sad**, which would make Tone sound glum whenever I stop smiling. Calibrating against the resting face helps a little, but not enough: in that session the labels gave the intended voice for 10 of 18 holds, and never for my resting face or my raised brows.

Each face still has its own pattern across the 8 scores, even when the top label is wrong. So the check now ends with **Teach Tone these faces**: Tone keeps the average 8-score pattern of each face (48 numbers, no image), and live it picks the nearest one. Strength is how far along the line from your relaxed face to that face you are, so a half-smile still sounds like half a smile.

![Bar chart of holds given the intended voice over two camera checks, 6 holds per face. SDK labels, then taught in the same session, then taught in the other session: relaxed 1, 2, 4; smile 6, 6, 6; raised brows 2, 5, 4; sad 6, 5, 5; firm frown 6, 6, 6; worried 4, 5, 6. Totals 25, 29 and 31 of 36.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/taught-vs-sdk.png)

I ran the camera check twice, six hours apart, and scored three ways. No hold is ever scored by faces learned from itself:

| Reading the 36 holds with | Right |
|---|---|
| The SDK's labels | 25 |
| Faces taught from the other holds of the same session | 29 |
| **Faces taught in the other session** | **31** |

The last row is the one that matters, because it's how Tone is used: teach it once, use it later. The SDK's labels swing with the session: 10 of 18 in the morning, 15 of 18 in the evening, when they did slightly better than my taught faces (14). The taught faces were steadier (17 and 14), and they help most on the two faces that matter most for a voice: across sessions my resting face was right 4 times in 6, up from 1, and raised brows 4 in 6, up from 2. Those two are still the weakest.

### Breath sets the pace

A paragraph read in one breath sounds like a machine. Tone splits long text at punctuation and waits for your next out-breath before each phrase, so the voice pauses where you would.

![Thirty seconds of SmartSpectra's upper-chest breathing trace during paced breathing at 12 breaths a minute. Dashed lines mark each "breathe out" cue; orange dots mark the out-breath starts Tone found, each just after its cue at the top of the trace.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/breath-paced.png)

| Measured in my camera checks | Morning (tuned on) | Evening (untouched) |
|---|---|---|
| Paced out-breaths found (within 1.5 s of the cue) | 22 of 24, 1 extra | 23 of 24, 1 extra |
| Median delay after the cue | 0.41 s | 0.38 s |
| SDK breathing rate while I paced at 12 a minute | 11.8 a minute | 12.3 a minute |
| Normal breathing: Tone's out-breaths vs SDK rate | 13.0 vs 12.5 a minute | 9.0 vs 11.6 a minute |

Two fixes got it there, both from my own recording. My first rule treated the longer half of each breath as the out-breath. I pause at the bottom of each breath, so that picked the wrong turn and found 1 of 24. And when deep paced breaths gave way to shallow normal ones, the detector's 12 s memory of the deep swings hid the small breaths (7 a minute against the SDK's 12.5). An 8 s window fixed that without changing the paced result. Both were tuned on the morning recording; the evening one shows the paced result holds, while normal breathing is still undercounted some of the time (9 against 11.6). Every number here is one person.

### What it can't do (yet)

- **It needs Presage's servers for the whole session.** The SDK checks usage while the camera is on and downloads its expression model each session. During my first runs their model server returned 503 and readings stopped mid-check. Tone now restarts the SDK after 15 s of silence, retries for about 3 minutes, and the check pauses and redoes the interrupted step.
- **Framing matters.** Breathing needs your head and the top of your chest in view. Sitting too close gave 918 "chest not visible" warnings in my first run, so the page now tells you how to sit.
- **Four voices, not six.** The macOS voice can only move so far; sad and firm share the low voice, and worried shares asking. Asking is still the voice I mistook most (for happy).
- **One person so far.** Every number here is from my face and my ears. Next I want to put it in front of people who rely on text-to-speech every day.
- **It's for people whose face moves freely.** It isn't suited to anyone whose facial movement is affected.
- **macOS only**, because the voice is macOS `say`.
- **The SDK's breathing rate needs time to settle.** Right after the face holds it read 58 a minute; the page marks it "settling", and Tone paces phrases from the breathing trace itself, not from that number.

## Prize Categories

**Best Accessibility or Wellbeing Use.** Tone is for people who can type but can't speak, for now or for good, and whose face still moves freely. Typed speech gives them one tone for a joke, a question and bad news; Tone is built to give them back the choice. It uses two live SmartSpectra signals at once: expressions for what to say it like, breathing for when to say it. It adapts to the person's own face instead of assuming everyone's face matches the labels, a button always overrules it, and the camera stays off until you agree.

## Consent and Data Handling

![Tone's consent screen, shown before the camera turns on: what Tone reads, what it does with it, what it does not do, what leaves the Mac, saving, taught faces, camera preview, and that the tone buttons always win.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/consent.png)

- **Consent:** the camera stays off until you press Start camera on a screen that says what is read and why. Stop camera turns it off. The tone buttons always win over your face.
- **What is read:** facial expression scores and the upper-chest breathing trace, through the SmartSpectra SDK, only to choose a voice and pace phrases. Tone makes no judgement about health or feelings.
- **Processing:** on your Mac. Tone never asks the SDK for video and never records audio. Speech is made by macOS.
- **Camera preview:** optional and off by default. It's the browser's own copy of the camera, shown only on that page, with a blur option, never sent or saved.
- **Storage:** nothing by default, and typed text is never stored. If you tick "Save signal values", numbers only (expression scores, breathing trace, face status) go to `recordings/`. If you teach Tone your faces, it keeps 48 numbers (8 average scores for each of the 6 faces it asks for) in `profiles/face.json`. No image of your face is kept.
- **Sharing:** none. Tone uploads nothing and its page listens on 127.0.0.1 only.
- **Retention and deletion:** saved files and your taught faces stay until you press "Delete my saved files", which removes both.
- **SDK telemetry:** off (`enableTelemetry: false`). The SDK still contacts Presage to check the API key, to check usage during the session, and to download its expression model.
- **AI services:** none. No language model is involved.

## Agent Session

Trimmed excerpts from the build, in order: the camera check that showed my breathing rule was wrong, the listening test I failed, the four-voice redesign and its retest, and the Spoken list bug that making the demo video exposed. Cuts are marked […]. The early face scores (6 of 18) use the six voices Tone had then; the scores above use today's four.

{% agent_session building-tone-my-own-data-proved-me-wrong-three-times-yxc5xd %}
