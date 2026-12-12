import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SpeechRunner } from '../engine/engine';

type Spawn = (cmd: string, args: string[], opts: SpawnOptions) => ChildProcess;

/**
 * Save speech instead of playing it (for making the demo video from a replay): each utterance becomes
 * <outDir>/<start time in ms>.wav, and the runner waits as long as the speech lasts so pacing is unchanged.
 */
export interface SaveOptions { outDir: string; now?: () => number; wait?: (ms: number) => Promise<void> }

/** Length of a PCM WAV file in seconds, from its fmt and data chunks. */
export function wavSeconds(buf: Buffer): number {
  let byteRate = 0;
  for (let i = 12; i + 8 <= buf.length;) {
    const id = buf.toString('ascii', i, i + 4);
    const size = buf.readUInt32LE(i + 4);
    if (id === 'fmt ') byteRate = buf.readUInt32LE(i + 16);
    if (id === 'data') return byteRate ? Math.min(size, buf.length - i - 8) / byteRate : 0;
    i += 8 + size + (size % 2);
  }
  return 0;
}

/** Speaks with macOS `say`. Text is one argument and no shell runs, so typed text cannot run commands. */
export class SayRunner implements SpeechRunner {
  private child: ChildProcess | null = null;
  private stopped = false;

  constructor(private voice = 'Samantha', private spawn: Spawn = nodeSpawn, private save?: SaveOptions) {}

  async speak(text: string): Promise<void> {
    this.stopped = false;
    const file = this.save ? join(this.save.outDir, `${(this.save.now ?? Date.now)()}.wav`) : null;
    const args = file ? ['-v', this.voice, '-o', file, '--data-format=LEI16@22050', text] : ['-v', this.voice, text];
    await new Promise<void>((resolve) => {
      const child = this.spawn('say', args, { shell: false, stdio: 'ignore' });
      this.child = child;
      const done = () => { if (this.child === child) this.child = null; resolve(); };
      child.once('exit', done);
      child.once('error', done);
    });
    if (file && !this.stopped) {
      let ms = 0;
      try { ms = wavSeconds(readFileSync(file)) * 1000; } catch { ms = 0; }
      await (this.save!.wait ?? ((t: number) => new Promise<void>((r) => setTimeout(r, t))))(ms);
    }
  }

  stop() {
    this.stopped = true;
    this.child?.kill();
  }
}
