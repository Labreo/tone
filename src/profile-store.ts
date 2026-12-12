import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { extractHolds, readMarks } from './check/analyze';
import { buildProfile, type FaceProfile } from './engine/profile';
import { readRecording } from './signals/replay';

/** Builds a face profile from a camera-check recording and saves it (8 average scores per face, nothing else). */
export function teachFromRecording(recording: string, out: string): FaceProfile {
  const holds = extractHolds(readRecording(recording), readMarks(recording));
  const p = buildProfile(holds, `taught from ${basename(recording)}`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(p, null, 2) + '\n');
  return p;
}

export function loadProfile(file: string): FaceProfile | null {
  if (!existsSync(file)) return null;
  const p = JSON.parse(readFileSync(file, 'utf8')) as FaceProfile;
  return p.version === 1 && Array.isArray(p.faces) && Array.isArray(p.neutral) ? p : null;
}

export function deleteProfile(file: string): boolean {
  if (!existsSync(file)) return false;
  unlinkSync(file);
  return true;
}
