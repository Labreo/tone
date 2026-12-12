// Teaches Tone your faces from a finished camera check (same as the button on the check page).
// Usage: npm run teach -- recordings/tone-check-<time>.jsonl [profiles/face.json]
import { teachFromRecording } from '../src/profile-store';

const rec = process.argv[2];
const out = process.argv[3] ?? 'profiles/face.json';
if (!rec) { console.error('usage: npm run teach -- recordings/tone-check-<time>.jsonl [profiles/face.json]'); process.exit(1); }
const p = teachFromRecording(rec, out);
console.log(`Saved ${out}: ${p.faces.map((f) => `${f.target} (${f.holds} holds)`).join(', ')}`);
