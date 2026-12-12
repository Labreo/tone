import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeBreath, analyzeExpressions, extractHolds, matchOnsets, readMarks, scoreWithProfile, type Mark } from '../src/check/analyze';
import { buildProfile } from '../src/engine/profile';
import type { ExpressionScores, SignalEvent } from '../src/types';

function expressions(from: number, to: number, scores: (t: number) => ExpressionScores): SignalEvent[] {
  const out: SignalEvent[] = [];
  for (let t = from; t < to; t += 66) out.push({ kind: 'expression', t, scores: scores(t) });
  return out;
}

describe('readMarks', () => {
  it('reads only mark lines, in time order', () => {
    const p = join(mkdtempSync(join(tmpdir(), 'tone-')), 'r.jsonl');
    writeFileSync(p, [
      '{"type":"header","app":"tone"}',
      '{"kind":"mark","t":200,"label":"hold-end"}',
      '{"kind":"breath","t":150,"value":1}',
      '{"kind":"mark","t":100,"label":"hold:happy"}',
    ].join('\n'));
    expect(readMarks(p)).toEqual([{ t: 100, label: 'hold:happy' }, { t: 200, label: 'hold-end' }]);
  });
});

describe('analyzeExpressions', () => {
  // Resting face scores 20 sad; holds lift one expression.
  const marks: Mark[] = [
    { t: 0, label: 'calibrate-start' }, { t: 5000, label: 'calibrate-end' },
    { t: 6000, label: 'hold:happy' }, { t: 10000, label: 'hold-end' },
    { t: 12000, label: 'hold:surprise' }, { t: 16000, label: 'hold-end' },
    { t: 18000, label: 'hold:neutral' }, { t: 22000, label: 'hold-end' },
  ];
  const events = expressions(0, 23000, (t) => {
    if (t >= 6000 && t < 10000) return { happy: 90, sad: 20 };
    if (t >= 12000 && t < 16000) return { surprise: 70, sad: 20 };
    return { neutral: 80, sad: 20 };
  });

  it('gives one row per hold with the expected and detected tone', () => {
    const rows = analyzeExpressions(events, marks);
    expect(rows.map((r) => [r.target, r.expected, r.got])).toEqual([
      ['happy', 'happy', 'happy'],
      ['surprise', 'asking', 'asking'],
      ['neutral', 'neutral', 'neutral'],
    ]);
    expect(rows[0].strength).toBe(1);
  });

  it('subtracts the calibrated resting face', () => {
    // sad sits at 20 throughout; without calibration a 20-point sad would read as sad 0.33
    const rows = analyzeExpressions(events, marks);
    expect(rows[2].got).toBe('neutral');
  });

  it('skips the first second of each hold as reaction time', () => {
    const late = expressions(0, 11000, (t) => (t >= 6000 && t < 7000 ? { sad: 90 } : t >= 7000 && t < 10000 ? { happy: 90 } : { neutral: 80 }));
    const rows = analyzeExpressions(late, marks.slice(0, 4));
    expect(rows[0].got).toBe('happy');
  });

  it('drops a hold the page voided and scores its redo', () => {
    const voided: Mark[] = [
      { t: 0, label: 'calibrate-start' }, { t: 5000, label: 'calibrate-end' },
      { t: 6000, label: 'hold:happy' }, { t: 7500, label: 'void' },
      { t: 12000, label: 'hold:happy' }, { t: 16000, label: 'hold-end' },
    ];
    const ev = expressions(0, 17000, (t) => (t >= 12000 && t < 16000 ? { happy: 90 } : { neutral: 80 }));
    const rows = analyzeExpressions(ev, voided);
    expect(rows).toHaveLength(1);
    expect(rows[0].got).toBe('happy');
  });

  it('calibrates on the last calibration that was not voided', () => {
    const m: Mark[] = [
      { t: 0, label: 'calibrate-start' }, { t: 2000, label: 'void' },
      { t: 3000, label: 'calibrate-start' }, { t: 5000, label: 'calibrate-end' },
      { t: 6000, label: 'hold:neutral' }, { t: 10000, label: 'hold-end' },
    ];
    // The voided try saw sad 0; the real resting face is sad 30. A sad-30 hold is then neutral,
    // which it would not be against the voided baseline of 0.
    const ev = expressions(0, 11000, (t) => (t < 2000 ? { sad: 0 } : { sad: 30 }));
    expect(analyzeExpressions(ev, m)[0].got).toBe('neutral');
  });

  it('reports no reading when the face was lost during a hold', () => {
    const gap = events.filter((e) => !(e.t >= 6000 && e.t < 10000));
    const rows = analyzeExpressions(gap, marks);
    expect(rows[0].got).toBeNull();
  });
});

describe('extractHolds', () => {
  const ev = [
    ...expressions(0, 5000, () => ({ neutral: 30, sad: 60 })),
    ...expressions(10000, 14000, () => ({ neutral: 90 })),
    ...expressions(20000, 24000, () => ({ happy: 99 })),
    ...expressions(30000, 34000, () => ({ neutral: 90 })),
  ];
  const marks: Mark[] = [
    { t: 0, label: 'hold:neutral' }, { t: 4000, label: 'hold-end' },
    { t: 10000, label: 'hold:surprise' }, { t: 14000, label: 'hold-end' },
    { t: 20000, label: 'hold:happy' }, { t: 22000, label: 'void' },
    { t: 30000, label: 'hold:surprise' }, { t: 34000, label: 'hold-end' },
  ];

  it('keeps each completed hold\'s score vectors after reaction time, and skips voided holds', () => {
    const h = extractHolds(ev, marks);
    expect(h.map((x) => x.target)).toEqual(['neutral', 'surprise', 'surprise']);
    expect(h[1].vectors.length).toBe(45); // samples at 11056 to 13960 ms: after 1 s reaction time, helper steps 66 ms
    expect(h[1].vectors.every((v) => v[5] === 90)).toBe(true);
  });

  it('scores a later session with a profile taught earlier', () => {
    const p = buildProfile(extractHolds(ev, marks), 'earlier');
    const later = [...expressions(0, 4000, () => ({ neutral: 88, sad: 4 })), ...expressions(10000, 14000, () => ({ neutral: 32, sad: 58 }))];
    const rows = scoreWithProfile(p, later, [
      { t: 0, label: 'hold:surprise' }, { t: 4000, label: 'hold-end' },
      { t: 10000, label: 'hold:neutral' }, { t: 14000, label: 'hold-end' },
    ]);
    expect(rows.map((r) => [r.target, r.got])).toEqual([['surprise', 'asking'], ['neutral', 'neutral']]);
  });
});

describe('matchOnsets', () => {
  it('pairs each cue with the nearest unused onset within the tolerance', () => {
    const m = matchOnsets([1000, 6000, 11000], [1400, 6100, 6300, 20000], 1500);
    expect(m.hits).toEqual([{ cue: 1000, onset: 1400 }, { cue: 6000, onset: 6100 }]);
    expect(m.missed).toEqual([11000]);
    expect(m.extra).toEqual([6300, 20000]);
  });
});

describe('analyzeBreath', () => {
  // Paced breathing at 12/min: inhale 2 s (trace rises), exhale 3 s (trace falls). Cues at exhale starts.
  function paced(from: number, cycles: number) {
    const ev: SignalEvent[] = [];
    const cues: Mark[] = [];
    for (let t = from; t < from + cycles * 5000; t += 33) {
      const ph = ((t - from) % 5000) / 5000;
      ev.push({ kind: 'breath', t, value: ph < 0.4 ? -1 + 2 * (ph / 0.4) : 1 - 2 * ((ph - 0.4) / 0.6) });
    }
    for (let c = 0; c < cycles; c++) cues.push({ t: from + c * 5000 + 2000, label: 'exhale' });
    return { ev, cues };
  }

  it('finds most paced exhale starts, with small latency, and the right polarity', () => {
    const { ev, cues } = paced(0, 24);
    const r = analyzeBreath(ev, [{ t: 0, label: 'paced-start' }, ...cues, { t: 120000, label: 'paced-end' }]);
    expect(r.polarity).toBe('peak');
    expect(r.cues).toBe(24);
    expect(r.hits).toBeGreaterThanOrEqual(21); // detector warm-up costs the first cue or so
    expect(Math.abs(r.medianLatencyMs!)).toBeLessThan(800);
    expect(r.extra).toBe(0);
  });

  it('keeps the detector warm across sections, so a section start loses no breaths', () => {
    const { ev } = paced(0, 24); // breathing runs before the free section starts
    const r = analyzeBreath(ev, [{ t: 60000, label: 'free-start' }, { t: 120000, label: 'free-end' }]);
    expect(r.freeOnsetsPerMin).toBe(12);
  });

  it('scores the last paced section that finished without a void', () => {
    const { ev, cues } = paced(0, 36);
    const marks: Mark[] = [
      { t: 0, label: 'paced-start' }, ...cues.filter((c) => c.t < 30000), { t: 30000, label: 'void' },
      { t: 60000, label: 'paced-start' }, ...cues.filter((c) => c.t >= 60000), { t: 180000, label: 'paced-end' },
    ];
    const r = analyzeBreath(ev, marks);
    expect(r.cues).toBe(cues.filter((c) => c.t >= 60000).length);
  });

  it('uses peaks as out-breath starts even when the bottom of each breath is a long pause (measured live)', () => {
    // Inhale 2 s up, exhale: down in 1 s, then a 2 s noisy pause at the bottom. Troughs land anywhere
    // in the pause, so "the longer phase is the exhale" picks troughs. Peaks stay sharp.
    const ev: SignalEvent[] = [];
    const cues: Mark[] = [];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
    for (let t = 0; t < 120000; t += 33) {
      const ph = (t % 5000) / 5000;
      const v = ph < 0.4 ? -1 + 2 * (ph / 0.4) : ph < 0.6 ? 1 - 2 * ((ph - 0.4) / 0.2) : -1 + 0.25 * rnd();
      ev.push({ kind: 'breath', t, value: v });
    }
    for (let c = 0; c < 24; c++) cues.push({ t: c * 5000 + 2000, label: 'exhale' });
    const r = analyzeBreath(ev, [{ t: 0, label: 'paced-start' }, ...cues, { t: 120000, label: 'paced-end' }]);
    expect(r.hits).toBeGreaterThanOrEqual(21);
    expect(Math.abs(r.medianLatencyMs!)).toBeLessThan(800);
  });

  it('counts free-breathing onsets per minute', () => {
    const { ev } = paced(0, 12); // 60 s at 12/min
    const r = analyzeBreath(ev, [{ t: 0, label: 'free-start' }, { t: 60000, label: 'free-end' }]);
    expect(r.freeOnsetsPerMin).toBeGreaterThanOrEqual(10);
    expect(r.freeOnsetsPerMin).toBeLessThanOrEqual(13);
  });
});
