import { describe, expect, it } from 'vitest';
import { PROSODY, prosodyFor, toSayText } from '../src/engine/prosody';

const pitches = (s: string) => [...s.matchAll(/\[\[pbas ([\d.]+)\]\]/g)].map((m) => Number(m[1]));

describe('prosody', () => {
  it('strength 0 gives the neutral row whatever the tone', () => {
    const p = prosodyFor('happy', 0);
    expect(p.pbas).toBe(PROSODY.neutral.pbas);
    expect(p.rate).toBe(PROSODY.neutral.rate);
    expect(p.volm).toBe(PROSODY.neutral.volm);
    expect(p.span).toBe(0);
  });

  it('strength scales the distance from neutral', () => {
    const half = prosodyFor('sad', 0.5);
    expect(half.pbas).toBeCloseTo((PROSODY.neutral.pbas + PROSODY.sad.pbas) / 2);
    expect(Math.abs(half.rate - (PROSODY.neutral.rate + PROSODY.sad.rate) / 2)).toBeLessThanOrEqual(0.5); // rate is a whole number
  });

  it('a strong asking tone ends the phrase with a question mark', () => {
    expect(toSayText({ text: 'Really', ending: '.' }, prosodyFor('asking', 1))).toMatch(/Really\?$/);
  });

  it('a strong firm tone turns a typed question into a statement', () => {
    expect(toSayText({ text: 'Really', ending: '?' }, prosodyFor('firm', 1))).toMatch(/Really\.$/);
  });

  it('neutral keeps the typed ending', () => {
    expect(toSayText({ text: 'Really', ending: '?' }, prosodyFor('neutral', 1))).toMatch(/Really\?$/);
    expect(toSayText({ text: 'ok then', ending: '' }, prosodyFor('neutral', 1))).toMatch(/then$/);
  });

  it('a weak tone keeps the typed ending', () => {
    expect(toSayText({ text: 'Really', ending: '?' }, prosodyFor('firm', 0.2))).toMatch(/Really\?$/);
  });

  it('rise steps pitch up across words, fall steps it down, neutral stays flat', () => {
    const rise = pitches(toSayText({ text: 'are you coming home', ending: '' }, prosodyFor('asking', 1)));
    const fall = pitches(toSayText({ text: 'I am not coming home', ending: '' }, prosodyFor('sad', 1)));
    const flat = pitches(toSayText({ text: 'I am coming home', ending: '' }, prosodyFor('neutral', 1)));
    expect(rise.length).toBe(4);
    expect(rise[3]).toBeGreaterThan(rise[0]);
    expect(fall[4]).toBeLessThan(fall[0]);
    expect(new Set(flat).size).toBe(1);
  });

  it('sets rate and volume once at the start', () => {
    const s = toSayText({ text: 'hello there', ending: '' }, prosodyFor('happy', 1));
    expect(s.startsWith(`[[rate ${PROSODY.happy.rate}]] [[volm ${PROSODY.happy.volm}]]`)).toBe(true);
  });

  it('keeps every value inside what say accepts', () => {
    for (const tone of Object.keys(PROSODY) as (keyof typeof PROSODY)[]) {
      const s = toSayText({ text: 'one two three four five six seven eight nine ten', ending: '' }, prosodyFor(tone, 1));
      for (const p of pitches(s)) expect(p).toBeGreaterThanOrEqual(30), expect(p).toBeLessThanOrEqual(65);
    }
  });
});
