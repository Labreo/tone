import type { Tone } from '../types';
import type { Ending, Phrase } from './phrases';

/**
 * One row per voice, in macOS `say` pitch-base units (Samantha: 30 ≈ 103 Hz, 46 ≈ 207 Hz,
 * 60 ≈ 380 Hz, measured in spikes/NOTES.md; `[[pmod]]` has no effect, so pitch is set word by word).
 * body: pitch of every word but the last. last: pitch of the last word (a one-word phrase uses it).
 * rate is words per minute. ending: what a strong tone does to the phrase's last punctuation
 * (null keeps what was typed). `say` speaks "!" like "." (a fall), which is what happy needs.
 *
 * The four rows are kept far apart on purpose, measured on rendered clips (spikes/NOTES.md):
 * happy is high, fast, loud and falls at the end; asking is mid and jumps up on the last word;
 * low is about half the pitch, slow and quiet; neutral is flat.
 */
export interface ProsodyRow { body: number; last: number; rate: number; volm: number; ending: Ending | null }

export const PROSODY: Record<Tone, ProsodyRow> = {
  neutral: { body: 46, last: 46, rate: 180, volm: 0.8, ending: null },
  happy: { body: 60, last: 56, rate: 215, volm: 1.0, ending: '!' },
  asking: { body: 44, last: 56, rate: 175, volm: 0.85, ending: '?' },
  low: { body: 36, last: 32, rate: 135, volm: 0.55, ending: '.' },
};

/** Below this strength the typed punctuation stands. */
export const ENDING_FROM_STRENGTH = 0.4;
const PBAS_MIN = 30;
const PBAS_MAX = 65;

export interface Prosody { tone: Tone; strength: number; body: number; last: number; rate: number; volm: number; ending: Ending | null }

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const round1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (p: number) => Math.max(PBAS_MIN, Math.min(PBAS_MAX, round1(p)));

export function prosodyFor(tone: Tone, strength: number): Prosody {
  const k = Math.max(0, Math.min(1, strength));
  const n = PROSODY.neutral;
  const r = PROSODY[tone];
  return {
    tone,
    strength: k,
    body: lerp(n.body, r.body, k),
    last: lerp(n.last, r.last, k),
    rate: Math.round(lerp(n.rate, r.rate, k)),
    volm: round1(lerp(n.volm, r.volm, k)),
    ending: k >= ENDING_FROM_STRENGTH ? r.ending : null,
  };
}

/** Text for `say`: rate and volume once, then a pitch base before each word, then the ending. */
export function toSayText(phrase: Phrase, p: Prosody): string {
  const words = phrase.text.split(/\s+/).filter(Boolean);
  const ending = p.ending ?? phrase.ending;
  const parts = words.map((w, i) => {
    const isLast = i === words.length - 1;
    return `[[pbas ${clamp(isLast ? p.last : p.body)}]] ${w}${isLast ? ending : ''}`;
  });
  return `[[rate ${p.rate}]] [[volm ${p.volm}]] ${parts.join(' ')}`;
}
