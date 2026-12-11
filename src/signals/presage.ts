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
  kFaceNotForward: 'Face the camera.',
  kFrameRateTooLow: 'Camera frame rate too low. Add light on your face.',
  kCameraTuning: 'Camera adjusting...',
};

export function faceStatusFor(name: string): FaceStatus {
  switch (name) {
    case 'kOk': return 'ok';
    case 'kNoFaceFound': return 'no_face';
    case 'kTooDark': case 'kTooBright': return 'bad_light';
    case 'kExcessiveMotion': return 'moving';
    case 'kCameraTuning': return 'warming_up';
    default: return 'adjust';
  }
}

export class LivePresage {
  private ss: SDKModule = require('@smartspectra/node-sdk');
  private sdk: InstanceType<SDKModule['SmartSpectraSDK']> | null = null;
  private decoder = new PacketDecoder();
  private validationNames: Record<number, string>;
  status: PresageStatus = { processing: 0, validation: null, hint: 'Camera off', error: null };

  constructor(
    private apiKey: string,
    private now: () => number,
    private onSignal: (e: SignalEvent) => void,
    private onStatus: (s: PresageStatus) => void,
  ) {
    this.validationNames = Object.fromEntries(Object.entries(this.ss.ValidationCode).map(([k, v]) => [v as number, k]));
  }

  cameras(): { id: string; name: string }[] {
    try { return this.ss.SmartSpectraSDK.availableCameras().map((c) => ({ id: c.id, name: c.name ?? 'Camera' })); } catch { return []; }
  }

  async start(cameraHint = 'FaceTime') {
    await this.stop();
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
      this.update({ error: code === 7 ? 'Camera unavailable. Allow Camera for the app that runs Tone (System Settings > Privacy & Security > Camera), then start again.' : `${message} (code ${code})` });
      this.onSignal({ kind: 'face', t: this.now(), status: 'no_face' });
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
      this.update({ error: err.code === 7 ? 'Camera unavailable. Allow Camera for the app that runs Tone (System Settings > Privacy & Security > Camera), then start again.' : err.message });
    }
  }

  async stop() {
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
