// Sweeps detector settings over a check recording: paced cue hits/extras and free-breathing onsets/min.
// npx esbuild spikes/breath-tune.ts --bundle --platform=node --format=esm --outfile=spikes/out/breath-tune.mjs && node spikes/out/breath-tune.mjs recordings/<check>.jsonl
import { readFileSync } from 'node:fs';
import { ExhaleDetector } from '../src/engine/breath';
import { matchOnsets } from '../src/check/analyze';
const L = readFileSync(process.argv[2], 'utf8').trim().split('\n').slice(1).map((l) => JSON.parse(l));
const marks = L.filter((x) => x.kind === 'mark');
const sec = (a: string, b: string) => { let r: number[] = []; let o: number | null = null; for (const m of marks) { if (m.label === a) o = m.t; else if (m.label === 'void') o = null; else if (m.label === b && o !== null) { r = [o, m.t]; o = null; } } return r; };
const [ps, pe] = sec('paced-start', 'paced-end'); const [fs, fe] = sec('free-start', 'free-end');
const cues = marks.filter((m) => m.label === 'exhale' && m.t >= ps && m.t <= pe).map((m) => m.t);
const br = L.filter((x) => x.kind === 'breath');
const rates = L.filter((x) => x.kind === 'rate' && x.t >= fs && x.t <= fe).map((x) => x.bpm).sort((a, b) => a - b);
console.log('free SDK rate median', rates[rates.length >> 1]?.toFixed(1), 'free length s', ((fe - fs) / 1000).toFixed(0));
// raw trace amplitude per 5 s block in free section
const blk: string[] = [];
for (let t = fs; t < fe; t += 10000) { const v = br.filter((x) => x.t >= t && x.t < t + 10000).map((x) => x.value).sort((a, b) => a - b); if (v.length) blk.push((v[Math.floor(v.length * 0.9)] - v[Math.floor(v.length * 0.1)]).toFixed(2)); }
console.log('free p10-p90 range per 10 s:', blk.join(' '));
const pv = br.filter((x) => x.t >= ps && x.t <= pe).map((x) => x.value).sort((a, b) => a - b);
console.log('paced p10-p90 range:', (pv[Math.floor(pv.length * 0.9)] - pv[Math.floor(pv.length * 0.1)]).toFixed(2));
for (const hysteresis of [0.3, 0.25, 0.2, 0.15, 0.1]) for (const windowMs of [12000, 8000, 6000]) for (const alpha of [0.2, 0.35]) {
  const d = new ExhaleDetector({ hysteresis, windowMs, alpha });
  const peaks: number[] = [];
  for (const x of br) { const r = d.push(x.t, x.value); if (r?.type === 'peak') peaks.push(r.t); }
  const pp = peaks.filter((t) => t >= ps && t <= pe), fp = peaks.filter((t) => t >= fs && t <= fe);
  const m = matchOnsets(cues, pp, 1500);
  console.log(`h=${hysteresis} w=${windowMs / 1000}s a=${alpha}: paced ${m.hits.length}/${cues.length} extra ${m.extra.length} · free ${(fp.length / ((fe - fs) / 60000)).toFixed(1)}/min`);
}
