// Scores a guided camera check. Usage: npm run check-report -- recordings/tone-check-<time>.jsonl
// Prints Markdown tables for spikes/NOTES.md and the post.
import { analyzeBreath, analyzeExpressions, readMarks } from '../src/check/analyze';
import { readRecording } from '../src/signals/replay';

const file = process.argv[2];
if (!file) { console.error('usage: npm run check-report -- recordings/tone-check-<time>.jsonl'); process.exit(1); }
const events = readRecording(file);
const marks = readMarks(file);
const faces = events.filter((e) => e.kind === 'face');
const okShare = faces.length ? faces.filter((e) => e.kind === 'face' && e.status === 'ok').length / faces.length : 0;
const pct = (x: number) => `${Math.round(x * 100)}%`;

console.log(`## Camera check: ${file.split('/').pop()}\n`);
console.log(`${events.length} signal events, ${marks.length} marks. Face readable in ${pct(okShare)} of status updates.\n`);

const rows = analyzeExpressions(events, marks);
const right = rows.filter((r) => r.got === r.expected).length;
console.log(`### Expressions: ${right} of ${rows.length} holds gave the intended tone\n`);
console.log('| Asked for | Tone intended | Tone got | Strength |');
console.log('|---|---|---|---|');
for (const r of rows) console.log(`| ${r.target} | ${r.expected} | ${r.got ?? 'no reading'}${r.got === r.expected ? '' : ' ✗'} | ${pct(r.strength)} |`);
const tones = [...new Set(rows.map((r) => r.expected))];
console.log('\nBy intended tone:\n\n| Tone | Right | Mean strength when right |\n|---|---|---|');
for (const t of tones) {
  const x = rows.filter((r) => r.expected === t);
  const ok = x.filter((r) => r.got === t);
  console.log(`| ${t} | ${ok.length}/${x.length} | ${ok.length ? pct(ok.reduce((a, r) => a + r.strength, 0) / ok.length) : '–'} |`);
}

const b = analyzeBreath(events, marks);
console.log(`\n### Breathing\n`);
console.log('| Measure | Value |\n|---|---|');
console.log(`| Out-breath starts scored at | the trace's high points |`);
console.log(`| Old "longer phase" rule would have picked | ${b.durationRule === 'trough' ? 'low points (wrong)' : b.durationRule === 'peak' ? 'high points' : 'not enough breaths'} |`);
console.log(`| Paced exhale cues found (within 1.5 s) | ${b.hits} of ${b.cues} |`);
console.log(`| Extra onsets (no cue nearby) | ${b.extra} |`);
console.log(`| Median detection delay after the cue | ${b.medianLatencyMs == null ? '–' : `${(b.medianLatencyMs / 1000).toFixed(2)} s`} |`);
console.log(`| SDK breathing rate while paced at 12/min | ${b.sdkRateMedian == null ? '–' : `${b.sdkRateMedian.toFixed(1)}/min`} |`);
console.log(`| Free breathing: Tone's onsets per minute | ${b.freeOnsetsPerMin == null ? '–' : b.freeOnsetsPerMin.toFixed(1)} |`);
console.log(`| Free breathing: SDK breathing rate | ${b.freeSdkRateMedian == null ? '–' : `${b.freeSdkRateMedian.toFixed(1)}/min`} |`);
if (b.latenciesMs.length) console.log(`\nDelays (s): ${b.latenciesMs.map((x) => (x / 1000).toFixed(2)).join(', ')}`);
