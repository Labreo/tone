/** A turning point of the breathing trace: a peak (rise ended) or a trough (fall ended). */
export interface Turn { type: 'peak' | 'trough'; t: number }

export interface DetectorOptions {
  /** EMA smoothing factor per sample. */
  alpha?: number;
  /** A turn needs the trace to come back by this share of the recent range. */
  hysteresis?: number;
  /**
   * Rolling window for the range, ms. 8 s: after deep paced breaths, a 12 s window kept their swing
   * and missed shallow normal breaths (7.0/min against the SDK's 12.5); 8 s gives 13.0/min with the
   * same paced result, 22 of 24 cues (spikes/NOTES.md, breath-tune.ts).
   */
  windowMs?: number;
  /** Minimum time between two turns of the same type, ms. */
  refractoryMs?: number;
  /** A gap longer than this resets the detector, ms. */
  gapMs?: number;
  /** No turns until this much data has arrived since a reset, ms. */
  warmupMs?: number;
}

/**
 * Streaming turning-point detector for the SDK's upper breathing trace.
 * Median-of-5 removes single-sample spikes (real traces had values of -41 and +25),
 * an EMA smooths, and a turn is reported when the trace has come back from its
 * extreme by a share of the recent range (hysteresis), so small wobbles don't count.
 * Measured on a real trace in spikes/NOTES.md.
 */
export class ExhaleDetector {
  private o: Required<DetectorOptions>;
  private med: number[] = [];
  private ema: number | null = null;
  private hist: { t: number; v: number }[] = [];
  private state: 'unknown' | 'rising' | 'falling' = 'unknown';
  private ext: { t: number; v: number } | null = null;
  private prevT: number | null = null;
  private since = 0;
  private last: Record<Turn['type'], number> = { peak: -Infinity, trough: -Infinity };

  constructor(opts: DetectorOptions = {}) {
    this.o = { alpha: 0.2, hysteresis: 0.3, windowMs: 8_000, refractoryMs: 1500, gapMs: 1500, warmupMs: 4000, ...opts };
  }

  reset(t: number) {
    this.med = []; this.ema = null; this.hist = []; this.state = 'unknown'; this.ext = null; this.since = t;
  }

  push(t: number, value: number): Turn | null {
    if (this.prevT === null || t - this.prevT > this.o.gapMs) this.reset(t);
    this.prevT = t;
    if (!Number.isFinite(value)) return null;
    this.med.push(value);
    if (this.med.length > 5) this.med.shift();
    const x = [...this.med].sort((a, b) => a - b)[Math.floor(this.med.length / 2)];
    this.ema = this.ema === null ? x : this.ema + this.o.alpha * (x - this.ema);
    const v = this.ema;
    this.hist.push({ t, v });
    while (this.hist.length && this.hist[0].t < t - this.o.windowMs) this.hist.shift();
    let lo = Infinity, hi = -Infinity;
    for (const h of this.hist) { if (h.v < lo) lo = h.v; if (h.v > hi) hi = h.v; }
    const range = hi - lo;
    if (range < 1e-6) return null;
    const thr = this.o.hysteresis * range;
    let turn: Turn | null = null;
    if (this.state !== 'rising') {
      if (!this.ext || v < this.ext.v) this.ext = { t, v };
      if (v - this.ext.v > thr) {
        if (this.state === 'falling') turn = { type: 'trough', t: this.ext.t };
        this.state = 'rising'; this.ext = { t, v };
      }
    } else {
      if (v > this.ext!.v) this.ext = { t, v };
      if (this.ext!.v - v > thr) {
        turn = { type: 'peak', t: this.ext!.t };
        this.state = 'falling'; this.ext = { t, v };
      }
    }
    if (!turn) return null;
    if (t - this.since < this.o.warmupMs) return null;
    if (turn.t - this.last[turn.type] < this.o.refractoryMs) return null;
    this.last[turn.type] = turn.t;
    return turn;
  }
}

/**
 * Which turn starts an exhale. Breathing out takes longer than breathing in, so the
 * longer phase is the exhale: if falls outlast rises, peaks start exhales.
 * Needs at least 3 of each turn; returns null otherwise.
 */
export function estimatePolarity(turns: Turn[]): 'peak' | 'trough' | null {
  const rises: number[] = [], falls: number[] = [];
  for (let i = 1; i < turns.length; i++) {
    const a = turns[i - 1], b = turns[i];
    if (a.type === b.type) continue;
    (a.type === 'trough' ? rises : falls).push(b.t - a.t);
  }
  if (rises.length < 3 || falls.length < 3) return null;
  const med = (x: number[]) => [...x].sort((p, q) => p - q)[Math.floor(x.length / 2)];
  return med(falls) >= med(rises) ? 'peak' : 'trough';
}

export interface GateOptions { fallbackAfterMs?: number; timerGapMs?: number; recoverAfter?: number }

/**
 * Decides when the next phrase may start. Breath mode: at the first exhale onset after the
 * previous phrase ended. Timer mode (no onset for fallbackAfterMs): a fixed pause.
 * Two onsets in timer mode switch back to breath pacing.
 */
export class BreathGate {
  mode: 'breath' | 'timer' = 'breath';
  polarity: 'peak' | 'trough' = 'peak';
  private o: Required<GateOptions>;
  private onsets: number[] = [];
  private lastOnset = 0;
  private recovered = 0;

  constructor(opts: GateOptions = {}) {
    this.o = { fallbackAfterMs: 8000, timerGapMs: 1000, recoverAfter: 2, ...opts };
  }

  get lastOnsetAt() { return this.lastOnset; }

  /** Signals (re)start now: forget old onsets and give breath pacing a fresh fallback window. */
  restart(now: number) {
    this.onsets = [];
    this.lastOnset = now;
    this.mode = 'breath';
    this.recovered = 0;
  }

  onTurn(turn: Turn) {
    if (turn.type !== this.polarity) return;
    this.onsets.push(turn.t);
    if (this.onsets.length > 20) this.onsets.shift();
    this.lastOnset = turn.t;
    if (this.mode === 'timer' && ++this.recovered >= this.o.recoverAfter) { this.mode = 'breath'; this.recovered = 0; }
  }

  tick(now: number) {
    if (this.mode === 'breath' && now - this.lastOnset > this.o.fallbackAfterMs) { this.mode = 'timer'; this.recovered = 0; }
  }

  /** May the next phrase start, given when the previous one ended? */
  ready(prevEnd: number, now: number): boolean {
    this.tick(now);
    if (this.mode === 'timer') return now >= prevEnd + this.o.timerGapMs;
    return this.onsets.some((t) => t > prevEnd && t <= now);
  }
}
