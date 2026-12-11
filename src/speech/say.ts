import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import type { SpeechRunner } from '../engine/engine';

type Spawn = (cmd: string, args: string[], opts: SpawnOptions) => ChildProcess;

/** Speaks with macOS `say`. Text is one argument and no shell runs, so typed text cannot run commands. */
export class SayRunner implements SpeechRunner {
  private child: ChildProcess | null = null;

  constructor(private voice = 'Samantha', private spawn: Spawn = nodeSpawn) {}

  speak(text: string): Promise<void> {
    return new Promise((resolve) => {
      const child = this.spawn('say', ['-v', this.voice, text], { shell: false, stdio: 'ignore' });
      this.child = child;
      const done = () => { if (this.child === child) this.child = null; resolve(); };
      child.once('exit', done);
      child.once('error', done);
    });
  }

  stop() {
    this.child?.kill();
  }
}
