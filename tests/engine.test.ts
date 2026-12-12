import { describe, expect, it } from 'vitest';
import { Engine, type EngineEvent, type SpeechRunner } from '../src/engine/engine';

class FakeRunner implements SpeechRunner {
  said: string[] = [];
  private done: (() => void)[] = [];
  speak(text: string) { this.said.push(text); return new Promise<void>((r) => this.done.push(r)); }
  stop() { this.done.splice(0).forEach((r) => r()); }
  finish() { this.done.shift()?.(); }
}

function setup() {
  let now = 0;
  const runner = new FakeRunner();
  const events: EngineEvent[] = [];
  const engine = new Engine({ runner, now: () => now, onEvent: (e) => events.push(e) });
  const at = (t: number) => { now = t; engine.tick(); };
  const face = (from: number, to: number, scores: Record<string, number>) => {
    for (let t = from; t <= to; t += 33) engine.ingest({ kind: 'face', t, status: 'ok' }), engine.ingest({ kind: 'expression', t, scores });
  };
  const phrases = () => events.filter((e): e is Extract<EngineEvent, { type: 'phrase' }> => e.type === 'phrase');
  return { runner, engine, at, face, phrases, events, flush: () => new Promise((r) => setTimeout(r, 0)) };
}

describe('Engine', () => {
  it('keeps peaks as out-breath starts after calibration, whatever the phase lengths', () => {
    const s = setup();
    // Rises (3 s) longer than falls (2 s): the old duration rule would switch to troughs.
    for (let t = 0; t < 30000; t += 33) {
      const ph = (t % 5000) / 5000;
      s.engine.ingest({ kind: 'breath', t, value: ph < 0.6 ? -1 + 2 * (ph / 0.6) : 1 - 2 * ((ph - 0.6) / 0.4) });
    }
    s.engine.calibrate(0, 30000);
    expect(s.engine.gate.polarity).toBe('peak');
  });

  it('speaks the first phrase at once in the tone of the face', async () => {
    const s = setup();
    s.face(0, 2000, { happy: 90 });
    s.at(2000);
    s.engine.speak('Really?');
    s.at(2010);
    expect(s.runner.said).toHaveLength(1);
    expect(s.runner.said[0]).toMatch(/Really!$/);
    expect(s.phrases()[0]).toMatchObject({ tone: 'happy', source: 'face' });
  });

  it('the override wins over the face', () => {
    const s = setup();
    s.face(0, 2000, { happy: 90 });
    s.at(2000);
    s.engine.speak('Really?', 'firm');
    s.at(2010);
    expect(s.runner.said[0]).toMatch(/Really\.$/);
    expect(s.phrases()[0]).toMatchObject({ tone: 'firm', source: 'override' });
  });

  it('falls back to neutral when the face is lost, and says why', () => {
    const s = setup();
    s.face(0, 1000, { happy: 90 });
    s.engine.ingest({ kind: 'face', t: 1100, status: 'no_face' });
    s.at(1200);
    s.engine.speak('Really?');
    s.at(1210);
    expect(s.phrases()[0]).toMatchObject({ tone: 'neutral', source: 'fallback', reason: 'no_face' });
    expect(s.runner.said[0]).toMatch(/Really\?$/);
  });

  it('waits for the next exhale onset before the second phrase', async () => {
    const s = setup();
    s.face(0, 1000, { neutral: 90 });
    s.at(1000);
    s.engine.speak('First part. Second part.');
    s.at(1010);
    expect(s.runner.said).toHaveLength(1);
    s.runner.finish(); await s.flush();
    s.at(1500);
    expect(s.runner.said).toHaveLength(1); // no onset yet
    s.engine.onTurn({ type: 'peak', t: 2000 });
    s.at(2010);
    expect(s.runner.said).toHaveLength(2);
    expect(s.phrases()[1]).toMatchObject({ pacing: 'breath' });
  });

  it('paces by timer when no onset has come for 8 s', async () => {
    const s = setup();
    s.at(0);
    s.engine.speak('One. Two.');
    s.at(10);
    s.runner.finish(); await s.flush();
    s.at(9000);
    s.at(10_500);
    expect(s.runner.said).toHaveLength(2);
    expect(s.phrases()[1]).toMatchObject({ pacing: 'timer' });
  });

  it('queues a second Speak behind the first instead of interleaving', async () => {
    const s = setup();
    s.at(0);
    s.engine.speak('Alpha.');
    s.engine.speak('Beta.');
    s.at(10);
    expect(s.runner.said).toHaveLength(1);
    s.runner.finish(); await s.flush();
    s.at(9000); s.at(10_100);
    expect(s.runner.said.map((x) => x.replace(/\[\[[^\]]*\]\] ?/g, ''))).toEqual(['Alpha.', 'Beta.']);
  });

  it('reads the face again at the start of each phrase', async () => {
    const s = setup();
    s.face(0, 2000, { happy: 90 });
    s.at(2000);
    s.engine.speak('First part. Second part.');
    s.at(2010);
    s.runner.finish(); await s.flush();
    s.face(2033, 5000, { sad: 90 });
    s.engine.onTurn({ type: 'peak', t: 5000 });
    s.at(5010);
    expect(s.phrases().map((p) => p.tone)).toEqual(['happy', 'sad']);
  });

  it('cancel stops speech and clears the queue', () => {
    const s = setup();
    s.at(0);
    s.engine.speak('One. Two. Three.');
    s.at(10);
    s.engine.cancel();
    s.at(20_000);
    expect(s.runner.said).toHaveLength(1);
  });

  it('start resets the breath clock so pacing begins in breath mode', () => {
    const s = setup();
    s.at(50_000);
    expect(s.engine.gate.mode).toBe('timer');
    s.engine.start(50_000);
    s.at(50_010);
    expect(s.engine.gate.mode).toBe('breath');
  });

  it('ignores empty text', () => {
    const s = setup();
    s.at(0);
    s.engine.speak('  ?! ');
    s.at(10);
    expect(s.runner.said).toHaveLength(0);
  });
});
