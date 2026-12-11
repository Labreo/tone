import { describe, expect, it } from 'vitest';
import { Metrics } from '@smartspectra/node-sdk/messages';
import { PacketDecoder } from '../src/signals/decode';

const enc = (m: object) => Metrics.encode(Metrics.create(m as never)).finish();

describe('PacketDecoder', () => {
  it('decodes expressions, breathing trace and rate onto the local clock', () => {
    const d = new PacketDecoder();
    const buf = enc({
      breathing: {
        upperTrace: [{ value: 0.5, timestamp: 9_000_000 }, { value: 0.7, timestamp: 10_000_000 }],
        rate: [{ value: 12.3, stable: true, timestamp: 10_000_000 }],
      },
      face: { expression: [{ timestamp: 10_000_000, scores: [{ type: 5, confidence: 80 }, { type: 7, confidence: 4 }] }] },
    });
    const ev = d.decode(buf, 50_000);
    expect(ev).toContainEqual({ kind: 'breath', t: 49_000, value: 0.5 });
    expect(ev).toContainEqual({ kind: 'breath', t: 50_000, value: expect.closeTo(0.7, 5) }); // float32 on the wire
    expect(ev).toContainEqual({ kind: 'breathRate', t: 50_000, bpm: expect.closeTo(12.3, 3), stable: true });
    expect(ev).toContainEqual({ kind: 'expression', t: 50_000, scores: { happy: 80, sad: 4 } });
  });

  it('returns nothing for an empty packet', () => {
    expect(new PacketDecoder().decode(enc({}), 1000)).toEqual([]);
  });

  it('keeps samples in order across packets', () => {
    const d = new PacketDecoder();
    d.decode(enc({ breathing: { upperTrace: [{ value: 1, timestamp: 1_000_000 }] } }), 1000);
    const ev = d.decode(enc({ breathing: { upperTrace: [{ value: 2, timestamp: 1_033_000 }] } }), 1040);
    expect(ev).toEqual([{ kind: 'breath', t: 1040, value: 2 }]);
  });
});
