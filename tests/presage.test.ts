import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LivePresage, RETRY_DELAYS_MS, type PresageStatus } from '../src/signals/presage';

// Minimal stand-in for the SDK module: records instances so tests can fire their events.
function fakeModule() {
  const made: FakeSDK[] = [];
  class FakeSDK extends EventEmitter {
    started = false; destroyed = false;
    constructor(public opts: object) { super(); made.push(this); }
    static availableCameras() { return [{ id: 'cam1', name: 'FaceTime HD Camera' }]; }
    useCamera() {}
    start() { this.started = true; }
    async stopAsync() { this.started = false; }
    async destroy() { this.destroyed = true; }
  }
  const mod = {
    SmartSpectraSDK: FakeSDK,
    ValidationCode: { kOk: 0, kNoFaceFound: 1 },
    MetricType: { EXPRESSIONS: 99 },
    breathingMetrics: [1],
    CameraSelection: { byId: (id: string) => id },
  };
  return { mod, made };
}

describe('LivePresage retries', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('restarts a fresh SDK after a server error, and says so', async () => {
    const { mod, made } = fakeModule();
    const statuses: PresageStatus[] = [];
    const p = new LivePresage('k', () => 0, () => {}, (s) => statuses.push({ ...s }), mod as never);
    await p.start();
    made[0].emit('error', 3, 'Model load failed', true);
    expect(statuses.at(-1)!.error).toMatch(/Presage.*retrying/i);
    await vi.advanceTimersByTimeAsync(5000);
    expect(made).toHaveLength(2);
    expect(made[0].destroyed).toBe(true);
    expect(made[1].started).toBe(true);
  });

  it('gives up after the last retry and asks the user to try again', async () => {
    const { mod, made } = fakeModule();
    const statuses: PresageStatus[] = [];
    const p = new LivePresage('k', () => 0, () => {}, (s) => statuses.push({ ...s }), mod as never);
    await p.start();
    for (let i = 0; i <= RETRY_DELAYS_MS.length; i++) {
      made.at(-1)!.emit('error', 3, 'Model load failed', true);
      await vi.advanceTimersByTimeAsync(31000);
    }
    expect(made).toHaveLength(RETRY_DELAYS_MS.length + 1);
    expect(statuses.at(-1)!.error).toMatch(/try again/i);
  });

  it('does not retry when the camera is not allowed', async () => {
    const { mod, made } = fakeModule();
    const statuses: PresageStatus[] = [];
    const p = new LivePresage('k', () => 0, () => {}, (s) => statuses.push({ ...s }), mod as never);
    await p.start();
    made[0].emit('error', 7, 'Camera access was not granted', false);
    await vi.advanceTimersByTimeAsync(30000);
    expect(made).toHaveLength(1);
    expect(statuses.at(-1)!.error).toMatch(/Allow Camera/);
  });

  it('a manual start resets the retry count', async () => {
    const { mod, made } = fakeModule();
    const p = new LivePresage('k', () => 0, () => {}, () => {}, mod as never);
    await p.start();
    for (let i = 0; i <= RETRY_DELAYS_MS.length; i++) { made.at(-1)!.emit('error', 3, 'x', true); await vi.advanceTimersByTimeAsync(31000); }
    const before = made.length;
    await p.start();
    made.at(-1)!.emit('error', 3, 'x', true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(made).toHaveLength(before + 2);
  });

  it('restarts when readings stop for 15 s without an error (seen live: 55 s of silence before the SDK reported one)', async () => {
    const { mod, made } = fakeModule();
    const statuses: PresageStatus[] = [];
    const p = new LivePresage('k', () => 0, () => {}, (s) => statuses.push({ ...s }), mod as never);
    await p.start();
    made[0].emit('metrics', new Uint8Array(0));
    await vi.advanceTimersByTimeAsync(14000);
    expect(made).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(statuses.some((s) => /no readings/i.test(s.error ?? ''))).toBe(true);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]);
    expect(made).toHaveLength(2);
  });

  it('readings flowing again reset the retry count', async () => {
    const { mod, made } = fakeModule();
    const p = new LivePresage('k', () => 0, () => {}, () => {}, mod as never);
    await p.start();
    for (let i = 0; i < RETRY_DELAYS_MS.length; i++) { made.at(-1)!.emit('error', 3, 'x', true); await vi.advanceTimersByTimeAsync(31000); }
    made.at(-1)!.emit('metrics', new Uint8Array(0)); // recovered
    const before = made.length;
    made.at(-1)!.emit('error', 3, 'x', true);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]);
    expect(made).toHaveLength(before + 1);
  });
});

describe('validation codes', () => {
  it('has a plain hint for every code the SDK can send', async () => {
    const { HINTS } = await import('../src/signals/presage');
    const ss = await import('@smartspectra/node-sdk');
    for (const name of Object.keys(ss.ValidationCode)) expect(HINTS[name], name).toBeTruthy();
  });

  it('chest not visible still counts as a readable face: expressions work without the chest', async () => {
    const { faceStatusFor } = await import('../src/signals/presage');
    expect(faceStatusFor('kChestNotVisible')).toBe('ok');
    expect(faceStatusFor('kFaceTooLow')).toBe('adjust');
  });
});

describe('ReadingWatch', () => {
  it('flags silence after readings started', async () => {
    const { ReadingWatch } = await import('../src/signals/presage');
    const w = new ReadingWatch(15000);
    expect(w.check(60000)).toBeNull(); // nothing yet: still starting up
    w.onMetrics(1000, true);
    expect(w.check(15000)).toBeNull();
    expect(w.check(16500)).toMatch(/no readings/);
  });

  it('flags missing expressions while the face is found and other readings flow', async () => {
    const { ReadingWatch } = await import('../src/signals/presage');
    const w = new ReadingWatch(15000);
    w.onFace(0, true);
    for (let t = 0; t <= 20000; t += 1000) w.onMetrics(t, t < 4000);
    expect(w.check(20000)).toMatch(/no expression readings/);
  });

  it('does not flag missing expressions while the face is away', async () => {
    const { ReadingWatch } = await import('../src/signals/presage');
    const w = new ReadingWatch(15000);
    w.onFace(0, true);
    w.onMetrics(0, true);
    w.onFace(1000, false);
    for (let t = 1000; t <= 30000; t += 1000) w.onMetrics(t, false);
    expect(w.check(30000)).toBeNull();
    w.onFace(30000, true); // face back: the 15 s starts again from here
    for (let t = 30000; t <= 44000; t += 1000) w.onMetrics(t, false);
    expect(w.check(44000)).toBeNull();
    w.onMetrics(46000, false);
    expect(w.check(46000)).toMatch(/no expression readings/);
  });
});
