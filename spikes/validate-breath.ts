// Run the real detector over a recorded run (Peek or Tone JSONL with {kind:'breath', t, value}).
// Usage: node --experimental-strip-types spikes/validate-breath.ts FILE
import { readFileSync } from 'node:fs';
import { ExhaleDetector, estimatePolarity, type Turn } from '../src/engine/breath.ts';

const rows = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const breath = rows.filter((r) => r.kind === 'breath').sort((a, b) => a.t - b.t);
const rates = rows.filter((r) => r.kind === 'breathRate');
const d = new ExhaleDetector();
const turns: Turn[] = [];
for (const b of breath) { const x = d.push(b.t, b.value); if (x) turns.push(x); }
const pol = estimatePolarity(turns) ?? 'peak';
const on = turns.filter((x) => x.type === pol).map((x) => x.t);
const iv = on.slice(1).map((t, i) => (t - on[i]) / 1000).filter((s) => s < 15).sort((a, b) => a - b);
const med = iv[Math.floor(iv.length / 2)];
console.log(`samples ${breath.length}, turns ${turns.length}, polarity ${pol}, onsets ${on.length}`);
console.log(`median onset interval ${med?.toFixed(2)} s = ${(60 / med).toFixed(1)} breaths/min`);
console.log('SDK rates', rates.map((r) => `${r.bpm.toFixed(1)}${r.stable ? '' : '?'}`).join(' '));
