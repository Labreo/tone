import { describe, expect, it } from 'vitest';
import { PROSODY, prosodyFor, toSayText } from '../src/engine/prosody';
import { TONES } from '../src/types';

const pitches = (s: string) => [...s.matchAll(/\[\[pbas ([\d.]+)\]\]/g)].map((m) => Number(m[1]));

describe('prosody', () => {
  it('has four voices', () => {
    expect(TONES).toEqual(['neutral', 'happy', 'asking', 'low']);
    expect(Object.keys(PROSODY).sort()).toEqual([...TONES].sort());
  });

  it('strength 0 gives the neutral row whatever the tone', () => {
    const p = prosodyFor('happy', 0);
    expect(p.body).toBe(PROSODY.neutral.body);
    expect(p.last).toBe(PROSODY.neutral.last);
    expect(p.rate).toBe(PROSODY.neutral.rate);
    expect(p.volm).toBe(PROSODY.neutral.volm);
  });

  it('strength scales the distance from neutral', () => {
    const half = prosodyFor('low', 0.5);
    expect(half.body).toBeCloseTo((PROSODY.neutral.body + PROSODY.low.body) / 2);
    expect(half.last).toBeCloseTo((PROSODY.neutral.last + PROSODY.low.last) / 2);
    expect(Math.abs(half.rate - (PROSODY.neutral.rate + PROSODY.low.rate) / 2)).toBeLessThanOrEqual(0.5); // rate is a whole number
  });

  it('asking lifts only the last word and ends with a question mark', () => {
    const s = toSayText({ text: 'are you coming home', ending: '.' }, prosodyFor('asking', 1));
    const p = pitches(s);
    expect(new Set(p.slice(0, 3)).size).toBe(1);
    expect(p[3] - p[0]).toBeGreaterThanOrEqual(10);
    expect(s).toMatch(/home\?$/);
  });

  it('happy is high and comes down on the last word, so it does not sound like a question', () => {
    const s = toSayText({ text: 'see you on Monday', ending: '?' }, prosodyFor('happy', 1));
    const p = pitches(s);
    expect(p[0]).toBeGreaterThan(PROSODY.neutral.body + 10);
    expect(p[3]).toBeLessThan(p[0]);
    expect(s).toMatch(/Monday!$/);
  });

  it('low is the lowest, slowest and quietest voice, and turns a typed question into a statement', () => {
    for (const t of TONES.filter((t) => t !== 'low')) {
      expect(PROSODY.low.body).toBeLessThan(PROSODY[t].body);
      expect(PROSODY.low.rate).toBeLessThan(PROSODY[t].rate);
      expect(PROSODY.low.volm).toBeLessThan(PROSODY[t].volm);
    }
    expect(toSayText({ text: 'Really', ending: '?' }, prosodyFor('low', 1))).toMatch(/Really\.$/);
  });

  it('a one-word phrase takes the last-word pitch', () => {
    expect(pitches(toSayText({ text: 'Really', ending: '?' }, prosodyFor('asking', 1)))).toEqual([PROSODY.asking.last]);
  });

  it('neutral keeps the typed ending and a flat pitch', () => {
    const s = toSayText({ text: 'I am coming home', ending: '?' }, prosodyFor('neutral', 1));
    expect(s).toMatch(/home\?$/);
    expect(new Set(pitches(s)).size).toBe(1);
    expect(toSayText({ text: 'ok then', ending: '' }, prosodyFor('neutral', 1))).toMatch(/then$/);
  });

  it('a weak tone keeps the typed ending', () => {
    expect(toSayText({ text: 'Really', ending: '?' }, prosodyFor('low', 0.2))).toMatch(/Really\?$/);
  });

  it('sets rate and volume once at the start', () => {
    const s = toSayText({ text: 'hello there', ending: '' }, prosodyFor('happy', 1));
    expect(s.startsWith(`[[rate ${PROSODY.happy.rate}]] [[volm ${PROSODY.happy.volm}]]`)).toBe(true);
  });

  it('keeps every pitch inside what say accepts', () => {
    for (const tone of TONES) {
      const s = toSayText({ text: 'one two three four five six seven eight nine ten', ending: '' }, prosodyFor(tone, 1));
      for (const p of pitches(s)) expect(p).toBeGreaterThanOrEqual(30), expect(p).toBeLessThanOrEqual(65);
    }
  });
});
