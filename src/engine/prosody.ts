import type { Tone } from '../types';
import type { Ending, Phrase } from './phrases';

export type Shape = 'flat' | 'rise' | 'fall' | 'arch';

/**
 * One row per tone. pbas is macOS `say` pitch base (Samantha: 30 ≈ 103 Hz, 46 ≈ 207 Hz,
 * 60 ≈ 380 Hz, measured in spikes/NOTES.md). span is the pitch-base swing across a phrase,
 * drawn word by word because `[[pmod]]` has no effect. rate is words per minute.
 * ending: what a strong tone does to the phrase's last punctuation (null keeps what was typed).
 */
export interface ProsodyRow { pbas: number; shape: Shape; span: number; rate: number; volm: number; ending: Ending | null }

export const PROSODY: Record<Tone, ProsodyRow> = {
  neutral: { pbas: 46, shape: 'flat', span: 0, rate: 180, volm: 0.8, ending: null },
  happy: { pbas: 52, shape: 'arch', span: 6, rate: 200, volm: 0.9, ending: '!' },
  asking: { pbas: 48, shape: 'rise', span: 8, rate: 185, volm: 0.85, ending: '?' },
  sad: { pbas: 40, shape: 'fall', span: 4, rate: 145, volm: 0.6, ending: '.' },
  firm: { pbas: 43, shape: 'fall', span: 5, rate: 170, volm: 1.0, ending: '.' },
  worried: { pbas: 50, shape: 'rise', span: 4, rate: 210, volm: 0.7, ending: '?' },
};

/** Below this strength the typed punctuation stands. */
export const ENDING_FROM_STRENGTH = 0.4;
const PBAS_MIN = 30;
const PBAS_MAX = 65;

export interface Prosody { tone: Tone; strength: number; pbas: number; shape: Shape; span: number; rate: number; volm: number; ending: Ending | null }

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const round1 = (x: number) => Math.round(x * 10) / 10;

export function prosodyFor(tone: Tone, strength: number): Prosody {
  const k = Math.max(0, Math.min(1, strength));
  const n = PROSODY.neutral;
  const r = PROSODY[tone];
  return {
    tone,
    strength: k,
    pbas: lerp(n.pbas, r.pbas, k),
    shape: k > 0 ? r.shape : 'flat',
    span: lerp(0, r.span, k),
    rate: Math.round(lerp(n.rate, r.rate, k)),
    volm: round1(lerp(n.volm, r.volm, k)),
    ending: k >= ENDING_FROM_STRENGTH ? r.ending : null,
  };
}

/** Pitch offset for word i of n, from -span/2 to +span/2. */
function offset(shape: Shape, span: number, i: number, n: number): number {
  if (n < 2 || span === 0) return 0;
  const x = i / (n - 1);
  switch (shape) {
    case 'rise': return span * (x - 0.5);
    case 'fall': return span * (0.5 - x);
    case 'arch': return span * (Math.sin(Math.PI * x) - 0.5);
    default: return 0;
  }
}

/** Text for `say`: rate and volume once, then a pitch base before each word, then the ending. */
export function toSayText(phrase: Phrase, p: Prosody): string {
  const words = phrase.text.split(/\s+/).filter(Boolean);
  const ending = p.ending ?? phrase.ending;
  const parts = words.map((w, i) => {
    const pb = Math.max(PBAS_MIN, Math.min(PBAS_MAX, round1(p.pbas + offset(p.shape, p.span, i, words.length))));
    return `[[pbas ${pb}]] ${w}${i === words.length - 1 ? ending : ''}`;
  });
  return `[[rate ${p.rate}]] [[volm ${p.volm}]] ${parts.join(' ')}`;
}
