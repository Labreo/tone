import type { FaceStatus, SignalEvent, Tone } from '../types';
import { BreathGate, ExhaleDetector, estimatePolarity, type Turn } from './breath';
import { ExpressionWindow } from './expression';
import { splitPhrases, type Phrase } from './phrases';
import { prosodyFor, toSayText, type Prosody } from './prosody';

export interface SpeechRunner { speak(text: string): Promise<void>; stop(): void }

export type EngineEvent =
  | { type: 'phrase'; text: string; tone: Tone; strength: number; source: 'face' | 'override' | 'fallback'; reason?: string; prosody: Prosody; sayText: string; pacing: 'start' | 'breath' | 'timer'; t: number }
  | { type: 'idle'; t: number }
  | { type: 'turn'; turn: Turn; onset: boolean }
  | { type: 'pacing'; mode: 'breath' | 'timer'; t: number }
  | { type: 'calibrated'; polarity: 'peak' | 'trough' | null; t: number };

export interface EngineDeps {
  runner: SpeechRunner;
  now: () => number;
  onEvent?: (e: EngineEvent) => void;
}

interface Item { phrase: Phrase; override: Tone | null; first: boolean }

/** How recent a face reading must be for the face to set the tone, ms. */
export const FACE_FRESH_MS = 1000;

export class Engine {
  readonly expressions = new ExpressionWindow();
  readonly detector = new ExhaleDetector();
  readonly gate = new BreathGate();
  private queue: Item[] = [];
  private speaking = false;
  private prevEnd = -Infinity;
  private face: { status: FaceStatus; t: number } = { status: 'no_face', t: -Infinity };
  private lastExprT = -Infinity;
  private turns: Turn[] = [];
  private lastMode: 'breath' | 'timer' = 'breath';

  constructor(private deps: EngineDeps) {}

  private emit(e: EngineEvent) { this.deps.onEvent?.(e); }

  ingest(ev: SignalEvent) {
    switch (ev.kind) {
      case 'expression':
        this.expressions.add(ev.t, ev.scores);
        this.lastExprT = ev.t;
        break;
      case 'face':
        this.face = { status: ev.status, t: ev.t };
        break;
      case 'breath': {
        const turn = this.detector.push(ev.t, ev.value);
        if (turn) this.onTurn(turn);
        break;
      }
      default:
        break;
    }
  }

  onTurn(turn: Turn) {
    this.turns.push(turn);
    if (this.turns.length > 40) this.turns.shift();
    this.gate.onTurn(turn);
    this.emit({ type: 'turn', turn, onset: turn.type === this.gate.polarity });
  }

  /** Resting face and breath between two times become the baseline. */
  calibrate(from: number, to: number) {
    this.expressions.calibrate(from, to);
    const pol = estimatePolarity(this.turns.filter((x) => x.t >= from && x.t <= to));
    if (pol) this.gate.polarity = pol;
    this.emit({ type: 'calibrated', polarity: pol, t: to });
  }

  /** Signals are starting (camera on or replay started). */
  start(now: number) {
    this.gate.restart(now);
    this.detector.reset(now);
    this.face = { status: 'no_face', t: now };
  }

  speak(text: string, override: Tone | null = null) {
    const phrases = splitPhrases(text);
    phrases.forEach((phrase, i) => this.queue.push({ phrase, override, first: i === 0 }));
  }

  cancel() {
    this.queue = [];
    this.deps.runner.stop();
  }

  get busy() { return this.speaking || this.queue.length > 0; }

  private toneNow(now: number, override: Tone | null): Pick<Extract<EngineEvent, { type: 'phrase' }>, 'tone' | 'strength' | 'source' | 'reason'> {
    if (override) return { tone: override, strength: 1, source: 'override' };
    if (this.face.status !== 'ok') return { tone: 'neutral', strength: 0, source: 'fallback', reason: this.face.status };
    if (now - this.lastExprT > FACE_FRESH_MS) return { tone: 'neutral', strength: 0, source: 'fallback', reason: 'no_expression' };
    const r = this.expressions.toneAt(now);
    if (!r) return { tone: 'neutral', strength: 0, source: 'fallback', reason: 'no_expression' };
    return { tone: r.tone, strength: r.strength, source: 'face' };
  }

  tick() {
    const now = this.deps.now();
    this.gate.tick(now);
    if (this.gate.mode !== this.lastMode) {
      this.lastMode = this.gate.mode;
      this.emit({ type: 'pacing', mode: this.gate.mode, t: now });
    }
    if (this.speaking || !this.queue.length) return;
    const item = this.queue[0];
    // The first phrase of a Speak goes at once when nothing was just said; later phrases wait for breath.
    const freshStart = item.first && now - this.prevEnd > 1500;
    if (!freshStart && !this.gate.ready(this.prevEnd, now)) return;
    this.queue.shift();
    const tone = this.toneNow(now, item.override);
    const prosody = prosodyFor(tone.tone, tone.strength);
    const sayText = toSayText(item.phrase, prosody);
    this.speaking = true;
    this.emit({ type: 'phrase', text: item.phrase.text, ...tone, prosody, sayText, pacing: freshStart ? 'start' : this.gate.mode, t: now });
    this.deps.runner.speak(sayText).finally(() => {
      this.speaking = false;
      this.prevEnd = this.deps.now();
      if (!this.queue.length) this.emit({ type: 'idle', t: this.prevEnd });
    });
  }
}
