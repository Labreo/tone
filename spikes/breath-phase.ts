// Where do detected turns fall relative to the paced exhale cues? Usage:
// node --experimental-strip-types spikes/breath-phase.ts recordings/<check>.jsonl
import { readFileSync } from 'node:fs';
import { ExhaleDetector } from '../src/engine/breath.ts';
const L = readFileSync(process.argv[2], 'utf8').trim().split('\n').slice(1).map((l) => JSON.parse(l));
const marks = L.filter((x) => x.kind === 'mark');
let ps = 0, pe = 0;
for (let i = 0; i < marks.length; i++) if (marks[i].label === 'paced-start') { const e = marks.slice(i + 1).find((m) => m.label === 'paced-end' || m.label === 'void'); if (e?.label === 'paced-end') { ps = marks[i].t; pe = e.t; } }
const cues = marks.filter((m) => m.label === 'exhale' && m.t >= ps && m.t <= pe).map((m) => m.t);
const d = new ExhaleDetector();
const turns: { type: string; t: number }[] = [];
for (const x of L) if (x.kind === 'breath' && x.t <= pe) { const r = d.push(x.t, x.value); if (r && r.t >= ps) turns.push(r); }
const period = 5000;
for (const type of ['peak', 'trough']) {
  const ph = turns.filter((t) => t.type === type).map((t) => {
    const c = cues.reduce((a, b) => (Math.abs(b - t.t) < Math.abs(a - t.t) ? b : a));
    return ((t.t - c) % period + period + period / 2) % period - period / 2; // -2.5..2.5 s around nearest cue
  });
  ph.sort((a, b) => a - b);
  console.log(type, ph.length, 'offset from nearest exhale cue (s): median', (ph[Math.floor(ph.length / 2)] / 1000).toFixed(2), 'IQR', (ph[Math.floor(ph.length / 4)] / 1000).toFixed(2), (ph[Math.floor(ph.length * 3 / 4)] / 1000).toFixed(2));
}
// trace lag: cross-correlate the trace with the cue square wave (exhale = 1)
const br = L.filter((x) => x.kind === 'breath' && x.t >= ps && x.t <= pe);
const inEx = (t: number) => cues.some((c) => t >= c && t < c + 3000) ? 1 : -1;
let best = { lag: 0, r: -Infinity }, worst = { lag: 0, r: Infinity };
const mean = br.reduce((a, x) => a + x.value, 0) / br.length;
for (let lag = -2500; lag <= 2500; lag += 100) {
  let r = 0; for (const x of br) r += (x.value - mean) * inEx(x.t - lag);
  if (r > best.r) best = { lag, r }; if (r < worst.r) worst = { lag, r };
}
console.log('trace vs exhale window: best positive corr at lag', best.lag, 'ms; best negative at lag', worst.lag, 'ms');
console.log('samples', br.length, 'over', ((pe - ps) / 1000).toFixed(0), 's');
