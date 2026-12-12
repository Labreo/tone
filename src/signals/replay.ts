import { closeSync, openSync, readFileSync, writeSync } from 'node:fs';
import type { SignalEvent } from '../types';

/** Appends signal events (values only, never video or audio) to a JSONL file. */
export class Recorder {
  private fd: number;

  constructor(path: string, meta: Record<string, unknown> = {}) {
    this.fd = openSync(path, 'a');
    writeSync(this.fd, JSON.stringify({ type: 'header', app: 'tone', version: 1, createdAt: new Date().toISOString(), ...meta }) + '\n');
  }

  write(e: SignalEvent) { writeSync(this.fd, JSON.stringify(e) + '\n'); }

  /** A protocol marker (guided check), on the same clock as the signals. */
  mark(t: number, label: string) { writeSync(this.fd, JSON.stringify({ kind: 'mark', t, label }) + '\n'); }

  close() { closeSync(this.fd); }
}

/** Reads a Tone (or Peek) JSONL run into events, sorted by time. Unknown lines are skipped. */
export function readRecording(path: string): SignalEvent[] {
  const out: SignalEvent[] = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (r.kind === 'expression' && r.scores) out.push({ kind: 'expression', t: r.t, scores: r.scores });
    else if (r.kind === 'expression') out.push({ kind: 'expression', t: r.t, scores: Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'kind' && k !== 't')) });
    else if (r.kind === 'breath' || r.kind === 'breathRate') out.push(r);
    else if (r.kind === 'face') out.push({ kind: 'face', t: r.t, status: r.status, ...(r.code != null ? { code: r.code } : {}) });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Plays recorded events on the live clock, keeping their spacing. */
export class Replayer {
  private i = 0;
  private offset = 0;
  private span: number;

  constructor(private events: SignalEvent[], private emit: (e: SignalEvent) => void, private opts: { loop?: boolean } = {}) {
    this.span = events.length ? events[events.length - 1].t - events[0].t + 33 : 0;
  }

  get done() { return !this.opts.loop && this.i >= this.events.length; }

  start(now: number) {
    this.i = 0;
    this.offset = this.events.length ? now - this.events[0].t : 0;
  }

  /** Emit everything due by `now`. */
  advance(now: number) {
    if (!this.events.length) return;
    for (;;) {
      if (this.i >= this.events.length) {
        if (!this.opts.loop) return;
        this.i = 0;
        this.offset += this.span;
      }
      const e = this.events[this.i];
      const t = e.t + this.offset;
      if (t > now) return;
      this.emit({ ...e, t } as SignalEvent);
      this.i++;
    }
  }
}
