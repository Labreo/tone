// SmartSpectra SDK with native camera capture (the pattern that worked for Peek):
// the SDK opens the camera itself, frames never leave this process, telemetry is off.
import { createRequire } from 'node:module';
import type { FaceStatus, SignalEvent } from '../types';
import { PacketDecoder } from './decode';

const require = createRequire(import.meta.url);
type SDKModule = typeof import('@smartspectra/node-sdk');

export interface PresageStatus { processing: number; validation: number | null; hint: string; error: string | null }

export const HINTS: Record<string, string> = {
  kOk: 'Face found',
  kNoFaceFound: 'No face found. Sit in front of the camera.',
  kMultipleFacesFound: 'More than one face. Tone only reads the person speaking.',
  kTooDark: 'Too dark. Turn on a soft light facing you.',
  kTooBright: 'Too bright. Move the light away a little.',
  kExcessiveMotion: 'Hold still for a moment.',
  kFaceTooClose: 'Move back a little.',
  kFaceTooFar: 'Move a little closer.',
  kFaceNotCentered: 'Center your face in the camera.',
  kFaceSizeOutOfRange: 'Move closer or further back until your head and upper chest fill the picture.',
  kChestNotVisible: 'Sit back so the top of your chest is in view too. Breathing is read from the chest.',
  kFaceTooHigh: 'Your face is too high in the picture. Tilt the screen up or sit a little lower.',
  kFaceTooLow: 'Your face is too low in the picture. Tilt the screen down or sit a little higher.',
  kFaceNotForward: 'Face the camera.',
  kFrameRateTooLow: 'Camera frame rate too low. Add light on your face.',
  kCameraTuning: 'Camera adjusting...',
};

export function faceStatusFor(name: string): FaceStatus {
  switch (name) {
    case 'kOk': return 'ok';
    // The face is fine; only breathing needs the chest. Tone keeps reading expressions,
    // and breath pacing falls back to its timer with its own notice.
    case 'kChestNotVisible': return 'ok';
    case 'kNoFaceFound': return 'no_face';
    case 'kTooDark': case 'kTooBright': return 'bad_light';
    case 'kExcessiveMotion': return 'moving';
    case 'kCameraTuning': return 'warming_up';
    default: return 'adjust';
  }
}

const CAMERA_DENIED = 'Camera unavailable. Allow Camera for the app that runs Tone (System Settings > Privacy & Security > Camera), then start again.';
/** Waits before each automatic retry after a server-side SDK error. */
export const RETRY_DELAYS_MS = [5000, 10000, 20000];

export class LivePresage {
  private ss: SDKModule;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private cameraHint = 'FaceTime';
  private sdk: InstanceType<SDKModule['SmartSpectraSDK']> | null = null;
  private decoder = new PacketDecoder();
  private validationNames: Record<number, string>;
  status: PresageStatus = { processing: 0, validation: null, hint: 'Camera off', error: null };

  constructor(
    private apiKey: string,
    private now: () => number,
    private onSignal: (e: SignalEvent) => void,
    private onStatus: (s: PresageStatus) => void,
    ss?: SDKModule,
  ) {
    this.ss = ss ?? require('@smartspectra/node-sdk');
    this.validationNames = Object.fromEntries(Object.entries(this.ss.ValidationCode).map(([k, v]) => [v as number, k]));
  }

  cameras(): { id: string; name: string }[] {
    try { return this.ss.SmartSpectraSDK.availableCameras().map((c) => ({ id: c.id, name: c.name ?? 'Camera' })); } catch { return []; }
  }

  /** Start (or restart) from the user's side: resets the automatic retry count. */
  async start(cameraHint = 'FaceTime') {
    this.retries = 0;
    this.cameraHint = cameraHint;
    await this.open();
  }

  private async open() {
    const cameraHint = this.cameraHint;
    await this.close();
    const cams = this.cameras().filter((c) => !/obs|virtual/i.test(c.name));
    const cam = cams.find((c) => c.name.includes(cameraHint)) ?? cams[0];
    if (!cam) { this.update({ error: 'No camera found.' }); return; }
    const ss = this.ss;
    const sdk = new ss.SmartSpectraSDK({
      apiKey: this.apiKey,
      requestedMetrics: [...ss.breathingMetrics, ss.MetricType.EXPRESSIONS],
      enableTelemetry: false, // Tone opts out of Presage's optional SDK telemetry.
    });
    this.sdk = sdk;
    this.decoder = new PacketDecoder();
    sdk.on('processingStatus', (p: number) => this.update({ processing: p }));
    sdk.on('validationStatus', (code: number) => {
      const name = this.validationNames[code] ?? String(code);
      this.update({ validation: code, hint: HINTS[name] ?? name });
      this.onSignal({ kind: 'face', t: this.now(), status: faceStatusFor(name), code });
    });
    sdk.on('error', (code: number, message: string) => {
      if (this.sdk !== sdk) return; // a replaced instance
      this.onSignal({ kind: 'face', t: this.now(), status: 'no_face' });
      if (code === 7) { this.update({ error: CAMERA_DENIED }); return; }
      // Seen live: Presage's model server answered 503 "Model not available. Please retry."
      // The SDK then stays in an invalid state, so retry with a fresh instance.
      if (this.retries < RETRY_DELAYS_MS.length) {
        const wait = RETRY_DELAYS_MS[this.retries++];
        this.update({ error: `Presage's servers did not answer (${message}). Retrying in ${wait / 1000} s (attempt ${this.retries} of ${RETRY_DELAYS_MS.length})...` });
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => { this.retryTimer = null; void this.open(); }, wait);
      } else {
        this.update({ error: `Presage's servers are still not answering (${message}). Wait a few minutes, then press Try again.` });
      }
    });
    sdk.on('metrics', (buf: ArrayBuffer | Uint8Array) => {
      for (const e of this.decoder.decode(new Uint8Array(buf), this.now())) this.onSignal(e);
    });
    try {
      sdk.useCamera(ss.CameraSelection.byId(cam.id), { width: 1280, height: 720, fps: 30 });
      sdk.start();
      this.update({ error: null, hint: 'Starting camera...' });
    } catch (e) {
      const err = e as Error & { code?: number };
      this.update({ error: err.code === 7 ? CAMERA_DENIED : err.message });
    }
  }

  async stop() {
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
    await this.close();
  }

  private async close() {
    const sdk = this.sdk;
    this.sdk = null;
    if (!sdk) return;
    try { await sdk.stopAsync(); } catch { /* already stopped */ }
    try { await sdk.destroy(); } catch { /* ignore */ }
    this.update({ hint: 'Camera off', validation: null });
  }

  private update(p: Partial<PresageStatus>) {
    this.status = { ...this.status, ...p };
    this.onStatus(this.status);
  }
}
