// Exports the numbers behind the post's figures from check recordings (numbers only, no video).
// Usage: npm run figure-data -- <check A>.jsonl [<check B>.jsonl] > docs/post/figures/data.json
// With two checks, accuracy also scores each check with faces taught from the other one.
import { analyzeExpressions, extractHolds, readMarks } from '../src/check/analyze';
import { ExhaleDetector } from '../src/engine/breath';
import { buildProfile, crossValidate, SCORE_ORDER } from '../src/engine/profile';
import { scoreWithProfile } from '../src/check/analyze';
import { readRecording } from '../src/signals/replay';

const file = process.argv[2];
const events = readRecording(file);
const marks = readMarks(file);
const holds = extractHolds(events, marks);

// Mean raw SDK score per asked face (rows) and SDK expression (columns).
const faces = [...new Set(holds.map((h) => h.target))];
const heat = faces.map((f) => {
  const vs = holds.filter((h) => h.target === f).flatMap((h) => h.vectors);
  return SCORE_ORDER.map((_, i) => vs.reduce((a, v) => a + v[i], 0) / vs.length);
});
const right = (rs: { target: string; got: string | null; expected: string }[], f: string) => rs.filter((r) => r.target === f && r.got === r.expected).length;
const sdk = analyzeExpressions(events, marks);
const cv = crossValidate(holds).rows;
let accuracy = faces.map((f) => ({ face: f, holds: holds.filter((h) => h.target === f).length, sdk: right(sdk, f), taught: right(cv, f), other: 0 }));
const second = process.argv[3];
if (second) {
  const ev2 = readRecording(second), mk2 = readMarks(second), h2 = extractHolds(ev2, mk2);
  const sdk2 = analyzeExpressions(ev2, mk2), cv2 = crossValidate(h2).rows;
  const ab = scoreWithProfile(buildProfile(holds, 'A'), ev2, mk2); // taught on A, tested on B
  const ba = scoreWithProfile(buildProfile(h2, 'B'), events, marks); // taught on B, tested on A
  accuracy = faces.map((f) => ({
    face: f,
    holds: holds.filter((h) => h.target === f).length + h2.filter((h) => h.target === f).length,
    sdk: right(sdk, f) + right(sdk2, f),
    taught: right(cv, f) + right(cv2, f),
    other: right(ab, f) + right(ba, f),
  }));
}

// A 30 s excerpt of paced breathing: trace, cues and detected out-breath starts.
let ps = 0, pe = 0;
for (let i = 0; i < marks.length; i++) if (marks[i].label === 'paced-start') { const e = marks.slice(i + 1).find((m) => m.label === 'paced-end' || m.label === 'void'); if (e?.label === 'paced-end') { ps = marks[i].t; pe = e.t; } }
const from = ps + 40000, to = from + 30000;
const d = new ExhaleDetector();
const peaks: number[] = [];
const trace: [number, number][] = [];
for (const e of events) if (e.kind === 'breath' && e.t <= to) {
  const r = d.push(e.t, e.value);
  if (r?.type === 'peak' && r.t >= from) peaks.push(r.t);
  if (e.t >= from) trace.push([e.t, e.value]);
}
const cues = marks.filter((m) => m.label === 'exhale' && m.t >= from && m.t <= to).map((m) => m.t);
console.log(JSON.stringify({ source: file.split('/').pop(), second: second?.split('/').pop() ?? null, scoreOrder: SCORE_ORDER, faces, heat, accuracy, breath: { from, to, trace, cues, peaks: peaks.filter((t) => t <= to) } }));
