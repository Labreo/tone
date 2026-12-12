import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LivePresage, type PresageStatus } from '../src/signals/presage';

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

  it('gives up after three retries and asks the user to try again', async () => {
    const { mod, made } = fakeModule();
    const statuses: PresageStatus[] = [];
    const p = new LivePresage('k', () => 0, () => {}, (s) => statuses.push({ ...s }), mod as never);
    await p.start();
    for (let i = 0; i < 4; i++) {
      made.at(-1)!.emit('error', 3, 'Model load failed', true);
      await vi.advanceTimersByTimeAsync(30000);
    }
    expect(made).toHaveLength(4);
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
    for (let i = 0; i < 4; i++) { made.at(-1)!.emit('error', 3, 'x', true); await vi.advanceTimersByTimeAsync(30000); }
    await p.start();
    made.at(-1)!.emit('error', 3, 'x', true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(made).toHaveLength(6);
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
