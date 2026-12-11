// Scores listening-test result files (downloaded from /listen/). Usage: npm run score -- results/*.json
import { readFileSync } from 'node:fs';

type Answer = { file: string; intended: string; condition: 'plain' | 'tone'; guess: string };
const files = process.argv.slice(2);
const all: Answer[] = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).answers as Answer[]);
const tones = [...new Set(all.map((a) => a.intended))];
const rate = (xs: Answer[]) => (xs.length ? xs.filter((a) => a.guess === a.intended).length / xs.length : 0);
const pct = (x: number) => `${Math.round(x * 100)}%`;
console.log(`${files.length} listeners, ${all.length} answers. Chance is ${pct(1 / tones.length)}.\n`);
console.log('| Intended tone | Plain say | Tone |');
console.log('|---|---|---|');
for (const t of tones) {
  const p = all.filter((a) => a.intended === t && a.condition === 'plain');
  const q = all.filter((a) => a.intended === t && a.condition === 'tone');
  console.log(`| ${t} | ${pct(rate(p))} (${p.length}) | ${pct(rate(q))} (${q.length}) |`);
}
const P = all.filter((a) => a.condition === 'plain'), Q = all.filter((a) => a.condition === 'tone');
console.log(`| **All** | **${pct(rate(P))}** (${P.length}) | **${pct(rate(Q))}** (${Q.length}) |`);
console.log('\nConfusion (Tone clips): rows intended, columns guessed');
console.log(`| | ${tones.join(' | ')} |\n|---|${tones.map(() => '---').join('|')}|`);
for (const t of tones) console.log(`| ${t} | ${tones.map((g) => Q.filter((a) => a.intended === t && a.guess === g).length).join(' | ')} |`);
