// Renders the listening-test clips with macOS `say` into web/listen/clips/ (git-ignored).
// Three tone-neutral sentences x four voices, each as plain `say` and as Tone (24 trials).
// The plain clip of a sentence is the same audio for every intended tone: that is what
// typed speech sounds like today, so listeners can only guess. Usage: npm run clips
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitPhrases } from '../src/engine/phrases';
import { prosodyFor, toSayText } from '../src/engine/prosody';
import { TONES } from '../src/types';

const VOICE = process.env.TONE_VOICE ?? 'Samantha';
const SENTENCES = ['Really?', 'I will see you on Monday.', 'The results came in today.'];
const OUT = join(process.cwd(), 'web/listen/clips');
mkdirSync(OUT, { recursive: true });

const say = (text: string, file: string) =>
  execFileSync('say', ['-v', VOICE, '-o', join(OUT, file), '--data-format=LEI16@22050', text]);

const clips: { file: string; sentence: string; intended: string; condition: 'plain' | 'tone' }[] = [];
SENTENCES.forEach((sentence, si) => {
  const plain = `s${si}-plain.wav`;
  say(sentence, plain);
  for (const tone of TONES) {
    clips.push({ file: plain, sentence, intended: tone, condition: 'plain' });
    const file = `s${si}-${tone}.wav`;
    say(splitPhrases(sentence).map((p) => toSayText(p, prosodyFor(tone, 1))).join(' '), file);
    clips.push({ file, sentence, intended: tone, condition: 'tone' });
  }
});
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ voice: VOICE, tones: TONES, clips }, null, 2));
console.log(`${clips.length} trials, ${new Set(clips.map((c) => c.file)).size} audio files in ${OUT}`);
