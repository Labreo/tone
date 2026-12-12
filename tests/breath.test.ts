import { describe, expect, it } from 'vitest';
import { BreathGate, ExhaleDetector, estimatePolarity, type Turn } from '../src/engine/breath';

/** Breathing trace: inhale (rise) takes 40% of the cycle, exhale (fall) 60%. */
function trace(bpm: number, seconds: number, opts: { hz?: number; noise?: number; invert?: boolean; t0?: number } = {}) {
  const hz = opts.hz ?? 30;
  const period = 60 / bpm;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const out: [number, number][] = [];
  for (let i = 0; i < seconds * hz; i++) {
    const s = i / hz;
    const ph = (s % period) / period;
    let v = ph < 0.4 ? -1 + 2 * (ph / 0.4) : 1 - 2 * ((ph - 0.4) / 0.6);
    v += (opts.noise ?? 0.1) * rnd();
    out.push([(opts.t0 ?? 0) + s * 1000, opts.invert ? -v : v]);
  }
  return out;
}

function run(samples: [number, number][], d = new ExhaleDetector()) {
  const turns: Turn[] = [];
  for (const [t, v] of samples) { const x = d.push(t, v); if (x) turns.push(x); }
  return turns;
}

describe('ExhaleDetector', () => {
  it('keeps counting when deep paced breaths give way to shallow normal ones (measured live)', () => {
    // Live check: paced breaths spanned ~9.4 units, the normal breaths after them 0.1 to 2.4.
    // A long range window kept the deep swings and missed most of the shallow breaths for seconds.
    const deep = trace(12, 30, { noise: 0.05 }).map(([t, v]) => [t, v * 4.5] as [number, number]);
    const shallow = trace(12, 30, { noise: 0.05, t0: 30000 }).map(([t, v]) => [t, v * 0.5] as [number, number]);
    const peaks = run([...deep, ...shallow]).filter((x) => x.type === 'peak' && x.t >= 30000 && x.t < 45000);
    expect(peaks.length).toBeGreaterThanOrEqual(2); // 3 breaths in those 15 s
  });

  it('finds one peak per breath at 12 breaths per minute', () => {
    const peaks = run(trace(12, 60)).filter((x) => x.type === 'peak');
    expect(peaks.length).toBeGreaterThanOrEqual(11);
    expect(peaks.length).toBeLessThanOrEqual(13);
  });

  it('ignores single-sample outliers', () => {
    const s = trace(12, 60);
    for (let i = 100; i < s.length; i += 97) s[i] = [s[i][0], i % 2 ? 41 : -40];
    const peaks = run(s).filter((x) => x.type === 'peak');
    expect(peaks.length).toBeGreaterThanOrEqual(11);
    expect(peaks.length).toBeLessThanOrEqual(13);
  });

  it('resets after a gap and reports nothing until it has seen a new rise and fall', () => {
    const d = new ExhaleDetector();
    run(trace(12, 20), d);
    const after = run(trace(12, 3, { t0: 25_000 }), d);
    expect(after).toEqual([]);
  });

  it('reports nothing for a flat trace', () => {
    expect(run(trace(12, 30, { noise: 0 }).map(([t]) => [t, 0.5] as [number, number]))).toEqual([]);
  });
});

describe('estimatePolarity', () => {
  it('picks peaks when the fall (exhale) is longer', () => {
    expect(estimatePolarity(run(trace(12, 60)))).toBe('peak');
  });
  it('picks troughs when the trace is inverted', () => {
    expect(estimatePolarity(run(trace(12, 60, { invert: true })))).toBe('trough');
  });
  it('returns null with too few turns', () => {
    expect(estimatePolarity(run(trace(12, 8)))).toBeNull();
  });
});

describe('BreathGate', () => {
  it('is ready once an exhale onset arrives after the last phrase ended', () => {
    const g = new BreathGate();
    g.onTurn({ type: 'peak', t: 1000 });
    expect(g.ready(2000, 2100)).toBe(false);
    g.onTurn({ type: 'trough', t: 3000 });
    expect(g.ready(2000, 3100)).toBe(false);
    g.onTurn({ type: 'peak', t: 5000 });
    expect(g.ready(2000, 5100)).toBe(true);
  });

  it('falls back to a timer after 8 s with no onset, and says so', () => {
    const g = new BreathGate();
    g.onTurn({ type: 'peak', t: 0 });
    g.tick(7000);
    expect(g.mode).toBe('breath');
    g.tick(8500);
    expect(g.mode).toBe('timer');
    expect(g.ready(9000, 9500)).toBe(false);
    expect(g.ready(9000, 10_000)).toBe(true);
  });

  it('returns to breath pacing after two onsets', () => {
    const g = new BreathGate();
    g.tick(9000);
    expect(g.mode).toBe('timer');
    g.onTurn({ type: 'peak', t: 10_000 });
    expect(g.mode).toBe('timer');
    g.onTurn({ type: 'peak', t: 15_000 });
    expect(g.mode).toBe('breath');
  });

  it('restart gives a fresh 8 s before falling back', () => {
    const g = new BreathGate();
    g.restart(100_000);
    g.tick(105_000);
    expect(g.mode).toBe('breath');
    g.tick(108_500);
    expect(g.mode).toBe('timer');
  });

  it('uses troughs as onsets when polarity says so', () => {
    const g = new BreathGate();
    g.polarity = 'trough';
    g.onTurn({ type: 'peak', t: 3000 });
    expect(g.ready(2000, 3100)).toBe(false);
    g.onTurn({ type: 'trough', t: 4000 });
    expect(g.ready(2000, 4100)).toBe(true);
  });
});
