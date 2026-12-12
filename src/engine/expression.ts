import type { ExpressionName, ExpressionScores, Tone } from '../types';
import { classify, vectorOf, type FaceProfile } from './profile';

/** Which tone each SDK expression votes for. */
export const EXPRESSION_TONE: Record<ExpressionName, Tone> = {
  happy: 'happy',
  surprise: 'asking',
  sad: 'sad',
  angry: 'firm',
  contempt: 'firm',
  disgust: 'firm',
  fear: 'worried',
  neutral: 'neutral',
};
const NAMES = Object.keys(EXPRESSION_TONE) as ExpressionName[];

/** Points above your own resting level that count as a full-strength expression. */
export const FULL_STRENGTH_POINTS = 60;
/** Below this strength the tone is neutral. */
export const NEUTRAL_BELOW = 0.15;

export interface ToneReading {
  tone: Tone;
  strength: number; // 0 to 1
  /** Window-average score above calibration, per expression. */
  lifted: Partial<Record<ExpressionName, number>>;
  samples: number;
}

/** Rolling expression scores; tone is read relative to the user's calibrated neutral face. */
export class ExpressionWindow {
  private buf: { t: number; s: ExpressionScores }[] = [];
  private base: Partial<Record<ExpressionName, number>> = {};
  /** When set, the user's taught faces set the tone instead of the SDK's labels. */
  profile: FaceProfile | null = null;

  constructor(private retainMs = 30_000) {}

  get size() { return this.buf.length; }

  add(t: number, scores: ExpressionScores) {
    this.buf.push({ t, s: scores });
    const cut = t - this.retainMs;
    let i = 0;
    while (i < this.buf.length && this.buf[i].t < cut) i++;
    if (i) this.buf.splice(0, i);
  }

  private mean(from: number, to: number) {
    const sel = this.buf.filter((x) => x.t >= from && x.t <= to);
    const m: Partial<Record<ExpressionName, number>> = {};
    for (const n of NAMES) m[n] = sel.length ? sel.reduce((a, x) => a + (x.s[n] ?? 0), 0) / sel.length : 0;
    return { m, n: sel.length };
  }

  /** Record the resting face between two times as the baseline. */
  calibrate(from: number, to: number) {
    this.base = this.mean(from, to).m;
  }

  toneAt(t: number, windowMs = 1500): ToneReading | null {
    const { m, n } = this.mean(t - windowMs, t);
    if (!n) return null;
    const lifted: Partial<Record<ExpressionName, number>> = {};
    const byTone = new Map<Tone, number>();
    for (const name of NAMES) {
      if (name === 'neutral') continue;
      const v = Math.max(0, (m[name] ?? 0) - (this.base[name] ?? 0));
      lifted[name] = v;
      const tone = EXPRESSION_TONE[name];
      byTone.set(tone, Math.max(byTone.get(tone) ?? 0, v)); // max, so three "firm" signals don't add up
    }
    if (this.profile) {
      const r = classify(this.profile, vectorOf(m));
      return { tone: r.tone, strength: r.strength, lifted, samples: n };
    }
    let tone: Tone = 'neutral';
    let best = 0;
    for (const [k, v] of byTone) if (v > best) { best = v; tone = k; }
    const strength = Math.min(1, best / FULL_STRENGTH_POINTS);
    if (strength < NEUTRAL_BELOW) return { tone: 'neutral', strength: 0, lifted, samples: n };
    return { tone, strength, lifted, samples: n };
  }
}
