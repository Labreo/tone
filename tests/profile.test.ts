import { describe, expect, it } from 'vitest';
import { ExpressionWindow } from '../src/engine/expression';
import { buildProfile, classify, crossValidate, vectorOf, type Hold } from '../src/engine/profile';

// Patterns seen live (spikes/NOTES.md): raised brows score neutral ~90, the relaxed face scores sad ~55.
const RELAXED = { neutral: 30, sad: 60, angry: 7 };
const BROWS = { neutral: 90, contempt: 5, sad: 3 };
const SMILE = { happy: 99 };
const SAD = { sad: 85, angry: 13 };

const hold = (target: Hold['target'], s: Record<string, number>, n = 3): Hold => ({ target, vectors: Array.from({ length: n }, () => vectorOf(s)) });

describe('vectorOf', () => {
  it('orders the 8 SDK scores and fills missing ones with 0', () => {
    expect(vectorOf({ happy: 99 })).toEqual([0, 0, 0, 0, 99, 0, 0, 0]);
  });
});

describe('buildProfile and classify', () => {
  const p = buildProfile([hold('neutral', RELAXED), hold('surprise', BROWS), hold('happy', SMILE), hold('sad', SAD)], 'test');

  it('tells apart faces the fixed labels confuse: raised brows are not neutral, the relaxed face is not sad', () => {
    expect(classify(p, vectorOf(BROWS)).tone).toBe('asking');
    expect(classify(p, vectorOf(RELAXED)).tone).toBe('neutral');
    expect(classify(p, vectorOf(SAD)).tone).toBe('low');
  });

  it('gives full strength at the taught face and less part of the way to it', () => {
    expect(classify(p, vectorOf(SMILE)).strength).toBeCloseTo(1);
    const most = vectorOf(RELAXED).map((v, i) => 0.25 * v + 0.75 * vectorOf(SMILE)[i]);
    const r = classify(p, most);
    expect(r.tone).toBe('happy');
    expect(r.strength).toBeCloseTo(0.75, 1);
  });

  it('reads the resting face as neutral with no strength', () => {
    expect(classify(p, vectorOf(RELAXED))).toMatchObject({ tone: 'neutral', strength: 0 });
  });

  it('reads profiles saved before the four voices: a stored "firm" face speaks low', () => {
    const old = JSON.parse(JSON.stringify(p));
    for (const f of old.faces) if (f.target === 'sad') f.tone = 'firm';
    expect(classify(old, vectorOf(SAD)).tone).toBe('low');
  });

  it('needs a neutral face', () => {
    expect(() => buildProfile([hold('happy', SMILE)], 'x')).toThrow(/neutral/);
  });
});

describe('ExpressionWindow with a profile', () => {
  it('reads tone through the profile when one is set', () => {
    const w = new ExpressionWindow();
    w.profile = buildProfile([hold('neutral', RELAXED), hold('surprise', BROWS)], 'test');
    for (let t = 0; t < 1500; t += 66) w.add(t, BROWS);
    expect(w.toneAt(1500)!.tone).toBe('asking');
    w.profile = null;
    expect(w.toneAt(1500)!.tone).toBe('neutral'); // fixed labels: "neutral 90" is no expression
  });
});

describe('crossValidate', () => {
  it('scores each hold with a profile built from the other holds', () => {
    const holds = [
      hold('neutral', RELAXED), hold('neutral', RELAXED),
      hold('surprise', BROWS), hold('surprise', BROWS),
      hold('happy', SMILE), hold('happy', SMILE),
    ];
    const r = crossValidate(holds);
    expect(r.right).toBe(6);
    expect(r.rows).toHaveLength(6);
  });
});

describe('profile store', () => {
  it('saves, loads and deletes a profile built from a check recording', async () => {
    const { mkdtempSync, writeFileSync, existsSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { teachFromRecording, loadProfile, deleteProfile } = await import('../src/profile-store');
    const dir = mkdtempSync(join(tmpdir(), 'tone-prof-'));
    const rec = join(dir, 'tone-check-x.jsonl');
    const lines = [{ type: 'header', app: 'tone', version: 1 }];
    const add = (from: number, label: string, s: Record<string, number>) => {
      lines.push({ kind: 'mark', t: from, label: `hold:${label}` } as never);
      for (let t = from; t < from + 4000; t += 66) lines.push({ kind: 'expression', t, scores: s } as never);
      lines.push({ kind: 'mark', t: from + 4000, label: 'hold-end' } as never);
    };
    add(0, 'neutral', RELAXED); add(10000, 'surprise', BROWS); add(20000, 'happy', SMILE);
    writeFileSync(rec, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    const file = join(dir, 'profiles', 'face.json');
    const p = teachFromRecording(rec, file);
    expect(p.faces.map((f) => f.target).sort()).toEqual(['happy', 'neutral', 'surprise']);
    expect(loadProfile(file)!.label).toBe(p.label);
    expect(deleteProfile(file)).toBe(true);
    expect(existsSync(file)).toBe(false);
    expect(loadProfile(file)).toBeNull();
  });

  it('refuses a recording without the relaxed face', async () => {
    const { mkdtempSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { teachFromRecording } = await import('../src/profile-store');
    const dir = mkdtempSync(join(tmpdir(), 'tone-prof-'));
    const rec = join(dir, 'r.jsonl');
    writeFileSync(rec, [JSON.stringify({ type: 'header' }), JSON.stringify({ kind: 'mark', t: 0, label: 'hold:happy' }), JSON.stringify({ kind: 'expression', t: 1500, scores: SMILE }), JSON.stringify({ kind: 'mark', t: 4000, label: 'hold-end' })].join('\n'));
    expect(() => teachFromRecording(rec, join(dir, 'p.json'))).toThrow(/relaxed/);
  });
});
