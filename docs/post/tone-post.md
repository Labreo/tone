---
title: "My webcam thought my raised eyebrows were \"neutral\", so I taught it my face. Now my typed words come out in my tone of voice."
published: false
tags: devchallenge, presagechallenge, accessibility, webdev
cover_image: <!-- NEEDS: cover image (face with three expression thumbnails and the three waveforms of "Really?") -->
---

<!--
DRAFT. Everything marked NEEDS waits on a recording or a decision from Kanak.
Every number below comes from spikes/NOTES.md or `npm run check-report`; none is estimated.
Check the challenge tag name on the live challenge page before publishing.
-->

*This is a submission for the [Presage SmartSpectra Challenge: Round Two](https://dev.to/challenges/presage).*

## What I Built

Type "Really?" into a text-to-speech app and it says "Really?" the same way every time. It can't tell whether you're surprised, delighted or fed up, because the person typing can't say it out loud. Text-to-speech is the voice of people who can type but can't speak: after a laryngectomy, on prescribed voice rest, or with selective mutism. Their face still does what a voice would do.

**Tone** reads your face and your breathing through an ordinary webcam with the Presage SmartSpectra SDK, then speaks what you typed in the tone your face is making. Smile and "Really?" comes out high and bright. Raise your eyebrows and it comes out as a question. Frown and it comes out low and flat. Long text is spoken in phrases, and each phrase starts as you breathe out, the way spoken phrases follow breath.

Two things I didn't plan for turned out to matter most, and both came from measuring my own face:

1. **The SDK's labels didn't match my faces.** My raised eyebrows scored "neutral" 79 out of 100, and my relaxed face scored "sad" 55. Using the labels directly, Tone read only **6 of 18** held faces right. So Tone now learns *your* faces in a one-minute step and matches against all 8 expression scores: **12 of 18**, scored on holds it did not learn from.
2. **The out-breath is the peak of the chest trace, not the longer half.** My first rule picked the wrong turn of the breathing trace and found 1 of 24 paced out-breaths. Measured against the cue, peaks land 0.41 s after it, so Tone now uses peaks: **22 of 24**.

It runs on a Mac with the built-in camera and the macOS voice. Nothing is uploaded by Tone.

## Demo

<!-- NEEDS: one continuous live take, real camera, sound on, 60 to 90 s:
  1. consent screen, Start camera, preview with "Live · Presage SmartSpectra" badge
  2. type "Really?", say it three ways with the face: smile, raised brows, frown. Three voices.
  3. paste a paragraph; it is spoken phrase by phrase on each out-breath, breath trace visible
  4. press a tone button to show the override wins over the face
-->
{% youtube VIDEO_ID %}

<!-- NEEDS: GIF row from the same take: Smile | Raised brows | Frown, each with its tone readout -->

| Smile | Raised brows | Frown |
|---|---|---|
| ![Smiling at the camera; Tone shows "Happy 100%" and speaks "Really!" with a high, arched pitch](GIF_URL_1) | ![Eyebrows raised; Tone shows "Asking" and speaks "Really?" with a rising pitch](GIF_URL_2) | ![Frowning; Tone shows "Firm" and speaks "Really." low and falling](GIF_URL_3) |

What happened in that take, from the page's own readout: <!-- NEEDS: numbers from the take (tone and strength per say, phrases paced by breath vs fixed pause) -->

## Code

{% github Labreo/tone %} <!-- NEEDS: repo URL once Kanak approves creating it -->

```bash
git clone https://github.com/Labreo/tone && cd tone
npm install
echo "PRESAGE_API_KEY=your-key" > .env       # free key from physiology.presagetech.com
npm start                                     # opens the consent page on 127.0.0.1:8780
npm run check                                 # optional 6-minute camera check, then "Teach Tone these faces"
npm test                                      # 91 tests
```

No camera? `npm run replay` plays a recorded signal file through the same engine.

Stack: TypeScript on Node 22, `@smartspectra/node-sdk` 3.5.0 for the camera and signals, a local WebSocket to the page, and macOS `say` with inline pitch and rate commands for speech.

## How It Responds to Human Signals

| Signal | SmartSpectra field | What Tone does with it |
|---|---|---|
| Facial expressions | `face.expression[].scores` (8 types, 0 to 100) | The 1.5 s before each phrase picks the tone and its strength: nearest of your taught faces, or the SDK's labels if you haven't taught it |
| Upper-chest breathing trace | `breathing.upperTrace` | Each phrase after the first starts at the next peak of the trace (your out-breath) |
| Face validation | `validationStatus` | Face not readable: neutral voice, and the page says what to fix ("sit back so the top of your chest is in view") |
| Breathing rate | `breathing.rate` | Shown on the page. No out-breath for 8 s switches pacing to a fixed pause, and the page says so |

### Face to voice

Each tone sets macOS `say`'s base pitch, pitch shape, rate and volume, scaled by how strong the expression is:

| Tone | Your face | Base pitch | Shape | Rate (wpm) | Volume |
|---|---|---|---|---|---|
| Neutral | relaxed | 46 | flat | 180 | 0.8 |
| Happy | smile | 52 | arch | 200 | 0.9 |
| Asking | raised brows | 48 | rise | 185 | 0.85 |
| Sad | sad | 40 | fall | 145 | 0.6 |
| Firm | frown | 43 | fall | 170 | 1.0 |
| Worried | worried | 50 | rise | 210 | 0.7 |

I measured the rendered clips instead of trusting my ears. For "Really?", the asking voice rises 81 Hz from start to end, firm falls 77 Hz, and sad is the lowest (114 Hz) and quietest. Over a longer sentence, asking rises 120 Hz.

<!-- NEEDS (optional): listening test result, labelled "Listener: me (the author, who knew the design)". Measured table above carries the claim without it. -->

### What my face actually scores

I built a 6-minute camera check: hold each of six faces three times, breathe to a pacing circle for 2 minutes, then breathe normally for 1 minute. Here is what SmartSpectra scored for each face I made:

![Heatmap of mean SmartSpectra expression scores for six faces held three times each. Smile scores happy 99. Raised brows score neutral 79, not surprise. The relaxed face scores sad 55. Sad scores sad 64. The firm frown splits between angry 48 and sad 38. Worried scores neutral 51.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/sdk-scores-by-face.png)

A smile is unmistakable. Everything else lands somewhere I didn't expect. My raised eyebrows, the face that should mean "asking", score as **neutral**. My resting face scores as **sad**, which would make Tone sound glum whenever I stop smiling. Calibrating against the resting face helps a little, but not enough: Tone read 6 of 18 holds right.

Each face still has its own pattern across the 8 scores, even when the top label is wrong. So the check now ends with **Teach Tone these faces**: Tone keeps the average 8-score pattern of each face (48 numbers, no image), and live it picks the nearest one. Strength is how far along the line from your relaxed face to that face you are, so a half-smile still sounds like half a smile.

![Bar chart of holds read as the intended tone, out of 3 per face. SDK labels against taught faces: relaxed 0 to 2, smile 3 to 3, raised brows 0 to 3, sad 2 to 2, firm frown 1 to 2, worried 0 to 0. Total 6 of 18 to 12 of 18.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/taught-vs-sdk.png)

Every hold in that chart was scored by faces learned from the *other* 17 holds, so no hold grades itself. <!-- NEEDS (optional, stronger): "Taught once, then a day later: X of 18", from a second check scored with `npm run check-report -- <new check> --profile profiles/face.json`. If it comes out lower, report it as it is. --> Worried is the one face Tone still can't place: on my face it looks like raised brows, so it comes out as asking.

### Breath sets the pace

A paragraph read in one breath sounds like a machine. Tone splits long text at punctuation and waits for your next out-breath before each phrase, so the voice pauses where you would.

![Thirty seconds of SmartSpectra's upper-chest breathing trace during paced breathing at 12 breaths a minute. Dashed lines mark each "breathe out" cue; orange dots mark the out-breath starts Tone found, each just after its cue at the top of the trace.](https://raw.githubusercontent.com/Labreo/tone/main/docs/post/figures/breath-paced.png)

| Measured in my camera check | Result |
|---|---|
| Paced out-breaths found (within 1.5 s of the cue) | 22 of 24, 1 extra |
| Median delay after the cue | 0.41 s |
| SDK breathing rate while I paced at 12 a minute | 11.8 a minute |
| Normal breathing: Tone's out-breaths vs SDK rate | 13.0 vs 12.5 a minute |

Two fixes got it there, both from my own recording. My first rule treated the longer half of each breath as the out-breath. I pause at the bottom of each breath, so that picked the wrong turn and found 1 of 24. And when deep paced breaths gave way to shallow normal ones, the detector's 12 s memory of the deep swings hid the small breaths (7 a minute against the SDK's 12.5). An 8 s window fixed that without changing the paced result. Both are tuned on one person's recording; the next person is the real test.

### What it can't do (yet)

- **It needs Presage's servers for the whole session.** The SDK checks usage while the camera is on and downloads its expression model each session. During my first runs their model server returned 503 and readings stopped mid-check. Tone now restarts the SDK after 15 s of silence, retries for about 3 minutes, and the check pauses and redoes the interrupted step.
- **Framing matters.** Breathing needs your head and the top of your chest in view. Sitting too close gave 918 "chest not visible" warnings in my first run, so the page now tells you how to sit.
- **Worried merges into asking** on my face, and every number here is from one person.
- **It's for people whose face moves freely.** It isn't suited to anyone whose facial movement is affected.
- **macOS only**, because the voice is macOS `say`.

## Prize Categories

**Best Accessibility or Wellbeing Use.** Tone gives tone of voice back to people who speak by typing. It uses two live SmartSpectra signals at once: expressions for what to say it like, breathing for when to say it. And it adapts to the person's own face instead of assuming everyone's face matches the labels.

## Consent and Data Handling

- **Consent:** the camera stays off until you press Start camera on a screen that says what is read and why. Stop camera turns it off. The tone buttons always win over your face.
- **What is read:** facial expression scores and the upper-chest breathing trace, through the SmartSpectra SDK, only to choose a voice and pace phrases. Tone makes no judgement about health or feelings.
- **Processing:** on your Mac. Tone never asks the SDK for video and never records audio. Speech is made by macOS.
- **Camera preview:** optional and off by default. It's the browser's own copy of the camera, shown only on that page, with a blur option, never sent or saved.
- **Storage:** nothing by default, and typed text is never stored. If you tick "Save signal values", numbers only (expression scores, breathing trace, face status) go to `recordings/`. If you teach Tone your faces, it keeps 48 numbers (8 average scores for each of 6 faces) in `profiles/face.json`. No image of your face is kept.
- **Sharing:** none. Tone uploads nothing and its page listens on 127.0.0.1 only.
- **Retention and deletion:** saved files and your taught faces stay until you press "Delete my saved files", which removes both.
- **SDK telemetry:** off (`enableTelemetry: false`). The SDK still contacts Presage to check the API key, to check usage during the session, and to download its expression model.
- **AI services:** none. No language model is involved.

<!-- NEEDS (Kanak's call): AI-assistance line, e.g. "I built Tone with help from Claude Code; I ran every camera check and recording myself and checked every number against the recordings." -->
