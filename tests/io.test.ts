import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SayRunner } from '../src/speech/say';
import { Recorder, readRecording, Replayer } from '../src/signals/replay';
import type { SignalEvent } from '../src/types';

/** A mono 16-bit WAV of silence. */
function wav(rate: number, seconds: number): Buffer {
  const data = Buffer.alloc(Math.round(rate * seconds) * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

class FakeChild extends EventEmitter { killed = false; kill() { this.killed = true; this.emit('exit', null); return true; } }

describe('Recorder marks', () => {
  it('writes protocol marks as their own lines', () => {
    const p = join(mkdtempSync(join(tmpdir(), 'tone-')), 'r.jsonl');
    const r = new Recorder(p);
    r.mark(1234, 'hold:happy');
    r.close();
    const lines = readFileSync(p, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines[1]).toEqual({ kind: 'mark', t: 1234, label: 'hold:happy' });
  });
});

describe('SayRunner', () => {
  it('runs say with the voice and the text as separate arguments, no shell', async () => {
    const calls: { cmd: string; args: string[]; opts: object }[] = [];
    const child = new FakeChild();
    const r = new SayRunner('Samantha', (cmd, args, opts) => { calls.push({ cmd, args, opts }); return child as never; });
    const p = r.speak('[[rate 180]] hi; rm -rf ~');
    child.emit('exit', 0);
    await p;
    expect(calls[0].cmd).toBe('say');
    expect(calls[0].args).toEqual(['-v', 'Samantha', '[[rate 180]] hi; rm -rf ~']);
    expect(calls[0].opts).toMatchObject({ shell: false });
  });

  it('stop kills the running say and resolves', async () => {
    const child = new FakeChild();
    const r = new SayRunner('Samantha', () => child as never);
    const p = r.speak('hello');
    r.stop();
    await p;
    expect(child.killed).toBe(true);
  });

  it('with an output folder, renders speech to a WAV named by its start time instead of playing it, then waits as long as it lasts', async () => {
    const { writeFileSync: wf } = await import('node:fs');
    const dir = mkdtempSync(join(tmpdir(), 'tone-say-'));
    const calls: string[][] = [];
    const waited: number[] = [];
    const child = new FakeChild();
    const r = new SayRunner('Samantha', (_cmd, args) => {
      calls.push(args);
      wf(args[3], wav(22050, 0.5)); // say would write the file; this fake writes 0.5 s of silence
      setTimeout(() => child.emit('exit', 0), 0);
      return child as never;
    }, { outDir: dir, now: () => 1234567, wait: async (ms) => { waited.push(ms); } });
    await r.speak('hello');
    expect(calls[0]).toEqual(['-v', 'Samantha', '-o', join(dir, '1234567.wav'), '--data-format=LEI16@22050', 'hello']);
    expect(waited[0]).toBeCloseTo(500, 0);
  });

  it('resolves even when say fails to start', async () => {
    const child = new FakeChild();
    const r = new SayRunner('Samantha', () => child as never);
    const p = r.speak('hello');
    child.emit('error', new Error('ENOENT'));
    await expect(p).resolves.toBeUndefined();
  });
});

describe('recording and replay', () => {
  const events: SignalEvent[] = [
    { kind: 'face', t: 1000, status: 'ok' },
    { kind: 'expression', t: 1000, scores: { happy: 50 } },
    { kind: 'breath', t: 1033, value: 0.4 },
  ];

  it('writes a header then one event per line, and reads them back', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tone-'));
    const file = join(dir, 'run.jsonl');
    const rec = new Recorder(file, { source: 'test' });
    events.forEach((e) => rec.write(e));
    rec.close();
    const lines = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines[0]).toMatchObject({ type: 'header', app: 'tone', source: 'test' });
    expect(readRecording(file)).toEqual(events);
  });

  it('replays events with their original spacing, shifted to now', () => {
    const out: SignalEvent[] = [];
    const rp = new Replayer(events, (e) => out.push(e));
    rp.start(50_000);
    rp.advance(50_010);
    expect(out.map((e) => e.t)).toEqual([50_000, 50_000]);
    rp.advance(50_040);
    expect(out.map((e) => e.t)).toEqual([50_000, 50_000, 50_033]);
    expect(rp.done).toBe(true);
  });

  it('loops when asked', () => {
    const out: SignalEvent[] = [];
    const rp = new Replayer(events, (e) => out.push(e), { loop: true });
    rp.start(0);
    rp.advance(40);
    rp.advance(2000);
    expect(out.length).toBeGreaterThan(3);
    expect(rp.done).toBe(false);
  });
});
