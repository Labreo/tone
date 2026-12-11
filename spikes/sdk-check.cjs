// Spike: does the key work, which expression types exist, what does a packet hold.
// Usage: node spikes/sdk-check.cjs [seconds] [camera-name-part]
require('fs').readFileSync('.env', 'utf8').split('\n').forEach((l) => { const m = l.match(/^(\w+)=(.*)$/); if (m) process.env[m[1]] = m[2]; });
const s = require('@smartspectra/node-sdk');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');
const secs = Number(process.argv[2] || 20);
const camName = process.argv[3] || 'FaceTime';
console.log('MetricType', Object.keys(s.MetricType).join(' '));
const msgs = require('@smartspectra/node-sdk/messages');
console.log('messages exports', Object.keys(msgs).join(' '));
const cams = s.SmartSpectraSDK.availableCameras();
console.log('cameras', cams.map((c) => c.name));
const cam = cams.find((c) => (c.name || '').includes(camName)) || cams[0];
const V = Object.fromEntries(Object.entries(s.ValidationCode).map(([k, v]) => [v, k]));
const sdk = new s.SmartSpectraSDK({ apiKey: process.env.PRESAGE_API_KEY, enableTelemetry: false,
  requestedMetrics: [...s.breathingMetrics, s.MetricType.EXPRESSIONS, s.MetricType.LANDMARKS].filter((x) => x !== undefined) });
const seen = new Set(); let n = 0; const exprTypes = new Map();
sdk.on('processingStatus', (st) => console.log('status', st));
sdk.on('validationStatus', (c) => { if (!seen.has(c)) { seen.add(c); console.log('validation', V[c]); } });
sdk.on('error', (c, m, r) => console.log('ERROR', c, m, r));
sdk.on('metrics', (buf) => {
  const o = decodeMetrics(buf).toJSON(); n++;
  for (const x of (o.face && o.face.expression) || []) for (const sc of x.scores || []) exprTypes.set(sc.type, (exprTypes.get(sc.type) || 0) + 1);
  if (n === 5) console.log('packet keys', JSON.stringify(o, (k, v) => (Array.isArray(v) && v.length > 2 ? [v[0], `..${v.length}`] : v)).slice(0, 1500));
});
sdk.useCamera(s.CameraSelection.byId(cam.id), { width: 1280, height: 720, fps: 30 });
sdk.start();
setTimeout(async () => { await sdk.stopAsync(); await sdk.destroy(); console.log('packets', n, 'expression types seen', [...exprTypes]); process.exit(0); }, secs * 1000);
