import { describe, expect, it } from 'vitest';
import { ExpressionWindow } from '../src/engine/expression';

function feed(w: ExpressionWindow, from: number, to: number, scores: Record<string, number>, step = 33) {
  for (let t = from; t <= to; t += step) w.add(t, scores);
}

describe('ExpressionWindow', () => {
  it('maps a smile to happy with a strength', () => {
    const w = new ExpressionWindow();
    feed(w, 0, 2000, { happy: 80, neutral: 10 });
    const r = w.toneAt(2000)!;
    expect(r.tone).toBe('happy');
    expect(r.strength).toBeGreaterThan(0.9);
  });

  it('folds sad, angry, contempt and disgust into low, and surprise and fear into asking', () => {
    for (const [expr, tone] of [['contempt', 'low'], ['disgust', 'low'], ['angry', 'low'], ['sad', 'low'], ['surprise', 'asking'], ['fear', 'asking']]) {
      const w = new ExpressionWindow();
      feed(w, 0, 2000, { [expr]: 70 });
      expect(w.toneAt(2000)!.tone).toBe(tone);
    }
  });

  it('removes a resting bias with calibration', () => {
    const w = new ExpressionWindow();
    feed(w, 0, 5000, { sad: 40, neutral: 50 }); // resting face reads a little sad
    w.calibrate(0, 5000);
    feed(w, 5033, 7000, { sad: 42, neutral: 50 });
    expect(w.toneAt(7000)!.tone).toBe('neutral');
  });

  it('only averages the last windowMs', () => {
    const w = new ExpressionWindow();
    feed(w, 0, 3000, { angry: 90 });
    feed(w, 3033, 5000, { happy: 90 });
    expect(w.toneAt(5000, 1500)!.tone).toBe('happy');
  });

  it('returns null when the window has no samples', () => {
    const w = new ExpressionWindow();
    feed(w, 0, 1000, { happy: 90 });
    expect(w.toneAt(10000)).toBeNull();
  });

  it('weak expressions stay neutral', () => {
    const w = new ExpressionWindow();
    feed(w, 0, 2000, { happy: 6, neutral: 80 });
    expect(w.toneAt(2000)!.tone).toBe('neutral');
  });

  it('drops samples older than the retention horizon', () => {
    const w = new ExpressionWindow(10_000);
    feed(w, 0, 60_000, { happy: 50 });
    expect(w.size).toBeLessThan(400);
  });
});
