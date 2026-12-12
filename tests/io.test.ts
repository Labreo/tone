import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SayRunner } from '../src/speech/say';
import { Recorder, readRecording, Replayer } from '../src/signals/replay';
import type { SignalEvent } from '../src/types';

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
