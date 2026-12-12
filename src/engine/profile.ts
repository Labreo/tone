import type { ExpressionName, ExpressionScores, Tone } from '../types';
import { EXPRESSION_TONE, NEUTRAL_BELOW } from './expression';

/**
 * A personal face profile: the average of the SDK's 8 expression scores for each face the user
 * taught Tone. Live, the nearest taught face sets the tone. Needed because the SDK's labels do not
 * match every face: in the first full check, raised brows scored "neutral" 70 to 93 and the relaxed
 * face scored "sad" 41 to 63, while each face still had its own pattern across all 8 scores
 * (spikes/NOTES.md).
 */
export const SCORE_ORDER: ExpressionName[] = ['angry', 'contempt', 'disgust', 'fear', 'happy', 'neutral', 'sad', 'surprise'];

export function vectorOf(s: ExpressionScores): number[] {
  return SCORE_ORDER.map((n) => s[n] ?? 0);
}

/** One held face: which face was asked for, and the score vectors read while it was held. */
export interface Hold { target: ExpressionName; vectors: number[][] }

export interface FaceCentroid { target: ExpressionName; tone: Tone; vector: number[]; holds: number }

export interface FaceProfile {
  version: 1;
  label: string;
  createdAt: string;
  neutral: number[];
  faces: FaceCentroid[]; // includes the neutral face
}

const mean = (vs: number[][]) => vs[0].map((_, i) => vs.reduce((a, v) => a + v[i], 0) / vs.length);
const dist = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i]));

export function buildProfile(holds: Hold[], label: string, createdAt = new Date().toISOString()): FaceProfile {
  const by = new Map<ExpressionName, { vectors: number[][]; holds: number }>();
  for (const h of holds) {
    if (!h.vectors.length) continue;
    const g = by.get(h.target) ?? { vectors: [], holds: 0 };
    g.vectors.push(...h.vectors);
    g.holds++;
    by.set(h.target, g);
  }
  const n = by.get('neutral');
  if (!n) throw new Error('A face profile needs the relaxed face (neutral). Run the camera check through to the end.');
  const faces = [...by].map(([target, g]) => ({ target, tone: EXPRESSION_TONE[target], vector: mean(g.vectors), holds: g.holds }));
  return { version: 1, label, createdAt, neutral: mean(n.vectors), faces };
}

/**
 * The nearest taught face sets the tone. Strength is how far along the line from the relaxed face to
 * that face the reading sits (1 at the taught face), so prosody still scales with the expression.
 */
export function classify(p: FaceProfile, v: number[]): { tone: Tone; strength: number; target: ExpressionName } {
  let best = p.faces[0];
  for (const f of p.faces) if (dist(v, f.vector) < dist(v, best.vector)) best = f;
  // The face, not the stored tone, decides: profiles saved before the four voices still say "firm".
  const tone = EXPRESSION_TONE[best.target];
  if (tone === 'neutral') return { tone: 'neutral', strength: 0, target: best.target };
  const dir = best.vector.map((x, i) => x - p.neutral[i]);
  const len2 = dir.reduce((a, x) => a + x * x, 0);
  const along = len2 ? dir.reduce((a, x, i) => a + x * (v[i] - p.neutral[i]), 0) / len2 : 0;
  const strength = Math.max(0, Math.min(1, along));
  if (strength < NEUTRAL_BELOW) return { tone: 'neutral', strength: 0, target: best.target };
  return { tone, strength, target: best.target };
}

export interface CrossRow { target: ExpressionName; expected: Tone; got: Tone; strength: number }

/** Each hold scored by a profile built from all the other holds (leave one out). */
export function crossValidate(holds: Hold[]): { rows: CrossRow[]; right: number } {
  const rows: CrossRow[] = [];
  holds.forEach((h, i) => {
    const rest = holds.filter((_, j) => j !== i);
    if (!h.vectors.length || !rest.some((r) => r.target === 'neutral')) return;
    const r = classify(buildProfile(rest, 'loo'), mean(h.vectors));
    rows.push({ target: h.target, expected: EXPRESSION_TONE[h.target], got: r.tone, strength: r.strength });
  });
  return { rows, right: rows.filter((r) => r.got === r.expected).length };
}
