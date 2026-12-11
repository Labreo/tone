import { createRequire } from 'node:module';
import type { ExpressionName, ExpressionScores, SignalEvent } from '../types';

// The SDK ships CommonJS; load it the same way in the bundle and in tests.
const { decodeMetrics } = createRequire(import.meta.url)('@smartspectra/node-sdk/messages') as typeof import('@smartspectra/node-sdk/messages');

/** ExpressionType values from the SDK protobuf. */
const EXPRESSION_BY_ID: Record<number, ExpressionName> = {
  1: 'angry', 2: 'contempt', 3: 'disgust', 4: 'fear', 5: 'happy', 6: 'neutral', 7: 'sad', 8: 'surprise',
};

type Long = { toNumber(): number };
const num = (x: unknown): number =>
  x == null ? 0 : typeof x === 'number' ? x : typeof x === 'bigint' ? Number(x) : (x as Long).toNumber?.() ?? Number(x);

/**
 * Turns SDK metrics packets into SignalEvents on the local millisecond clock.
 * Each packet is the slice since the previous one; SDK timestamps are microseconds.
 * The newest sample in a packet is placed at `now`, the rest keep their real spacing
 * (the same mapping Peek used).
 */
export class PacketDecoder {
  private lastSdkTs = 0;

  decode(buf: Uint8Array, now: number): SignalEvent[] {
    const m = decodeMetrics(buf);
    let latest = 0;
    const scan = (arr?: { timestamp?: unknown }[] | null) => arr?.forEach((x) => { latest = Math.max(latest, num(x.timestamp)); });
    scan(m.breathing?.upperTrace); scan(m.breathing?.rate); scan(m.face?.expression);
    if (!latest) latest = this.lastSdkTs;
    this.lastSdkTs = latest;
    const at = (ts: unknown) => now - Math.max(0, (latest - num(ts)) / 1000);

    const out: SignalEvent[] = [];
    for (const b of m.breathing?.upperTrace ?? []) out.push({ kind: 'breath', t: at(b.timestamp), value: b.value ?? 0 });
    for (const r of m.breathing?.rate ?? []) out.push({ kind: 'breathRate', t: at(r.timestamp), bpm: r.value ?? 0, stable: !!r.stable });
    for (const x of m.face?.expression ?? []) {
      const scores: ExpressionScores = {};
      for (const sc of x.scores ?? []) {
        const name = EXPRESSION_BY_ID[sc.type ?? 0];
        if (name) scores[name] = sc.confidence ?? 0;
      }
      out.push({ kind: 'expression', t: at(x.timestamp), scores });
    }
    return out;
  }
}
