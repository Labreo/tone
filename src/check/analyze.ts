import { readFileSync } from 'node:fs';
import { ExhaleDetector, estimatePolarity, type Turn } from '../engine/breath';
import { EXPRESSION_TONE, ExpressionWindow } from '../engine/expression';
import type { ExpressionName, SignalEvent, Tone } from '../types';

/** A protocol marker the check page sent, on the server clock. */
export interface Mark { t: number; label: string }

/** Marks from a recording, in time order. */
export function readMarks(path: string): Mark[] {
  const out: Mark[] = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (r.kind === 'mark') out.push({ t: r.t, label: r.label });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Time to react to a prompt; the start of each hold is not scored. */
const REACTION_MS = 1000;

export interface ExpressionRow { target: ExpressionName; expected: Tone; got: Tone | null; strength: number; samples: number }

/** For each held expression: the tone Tone would have used, read over the hold after reaction time. */
export function analyzeExpressions(events: SignalEvent[], marks: Mark[]): ExpressionRow[] {
  const w = new ExpressionWindow(Infinity);
  for (const e of events) if (e.kind === 'expression') w.add(e.t, e.scores);
  const cs = marks.find((m) => m.label === 'calibrate-start');
  const ce = marks.find((m) => m.label === 'calibrate-end');
  if (cs && ce) w.calibrate(cs.t, ce.t);
  const rows: ExpressionRow[] = [];
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i];
    if (!m.label.startsWith('hold:')) continue;
    const end = marks.slice(i + 1).find((x) => x.label === 'hold-end');
    if (!end) continue;
    const target = m.label.slice(5) as ExpressionName;
    const r = w.toneAt(end.t, end.t - m.t - REACTION_MS);
    rows.push({ target, expected: EXPRESSION_TONE[target], got: r?.tone ?? null, strength: r?.strength ?? 0, samples: r?.samples ?? 0 });
  }
  return rows;
}

/** One-to-one pairing of cues with the nearest unused onset within tolerance, cues in order. */
export function matchOnsets(cues: number[], onsets: number[], toleranceMs: number) {
  const used = new Set<number>();
  const hits: { cue: number; onset: number }[] = [];
  const missed: number[] = [];
  for (const c of cues) {
    let best = -1;
    for (let i = 0; i < onsets.length; i++) {
      if (used.has(i) || Math.abs(onsets[i] - c) > toleranceMs) continue;
      if (best < 0 || Math.abs(onsets[i] - c) < Math.abs(onsets[best] - c)) best = i;
    }
    if (best < 0) missed.push(c);
    else { used.add(best); hits.push({ cue: c, onset: onsets[best] }); }
  }
  return { hits, missed, extra: onsets.filter((_, i) => !used.has(i)) };
}

export interface BreathResult {
  polarity: 'peak' | 'trough' | null;
  cues: number;
  hits: number;
  missed: number;
  extra: number;
  medianLatencyMs: number | null;
  latenciesMs: number[];
  sdkRateMedian: number | null;
  freeOnsetsPerMin: number | null;
  freeSdkRateMedian: number | null;
}

const median = (x: number[]) => (x.length ? [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)] : null);

/** Runs the detector over the whole recording (as the live app does) and keeps the turns inside [from, to]. */
function turnsBetween(events: SignalEvent[], from: number, to: number): Turn[] {
  const d = new ExhaleDetector();
  const turns: Turn[] = [];
  for (const e of events) {
    if (e.kind !== 'breath' || e.t > to) continue;
    const x = d.push(e.t, e.value);
    if (x && x.t >= from && x.t <= to) turns.push(x);
  }
  return turns;
}

const rates = (events: SignalEvent[], from: number, to: number) =>
  median(events.filter((e): e is Extract<SignalEvent, { kind: 'breathRate' }> => e.kind === 'breathRate' && e.t >= from && e.t <= to).map((e) => e.bpm));

/** Paced section: detected exhale onsets against the page's exhale cues. Free section: onsets per minute. */
export function analyzeBreath(events: SignalEvent[], marks: Mark[], toleranceMs = 1500): BreathResult {
  const at = (label: string) => marks.find((m) => m.label === label)?.t;
  const ps = at('paced-start'), pe = at('paced-end'), fs = at('free-start'), fe = at('free-end');
  const r: BreathResult = { polarity: null, cues: 0, hits: 0, missed: 0, extra: 0, medianLatencyMs: null, latenciesMs: [], sdkRateMedian: null, freeOnsetsPerMin: null, freeSdkRateMedian: null };
  if (ps != null && pe != null) {
    const turns = turnsBetween(events, ps, pe);
    r.polarity = estimatePolarity(turns);
    const onsets = turns.filter((t) => t.type === (r.polarity ?? 'peak')).map((t) => t.t);
    const cues = marks.filter((m) => m.label === 'exhale' && m.t >= ps && m.t <= pe).map((m) => m.t);
    const m = matchOnsets(cues, onsets, toleranceMs);
    r.cues = cues.length; r.hits = m.hits.length; r.missed = m.missed.length; r.extra = m.extra.length;
    r.latenciesMs = m.hits.map((h) => h.onset - h.cue);
    r.medianLatencyMs = median(r.latenciesMs);
    r.sdkRateMedian = rates(events, ps, pe);
  }
  if (fs != null && fe != null) {
    const turns = turnsBetween(events, fs, fe);
    const pol = r.polarity ?? estimatePolarity(turns) ?? 'peak';
    r.freeOnsetsPerMin = turns.filter((t) => t.type === pol).length / ((fe - fs) / 60000);
    r.freeSdkRateMedian = rates(events, fs, fe);
  }
  return r;
}
