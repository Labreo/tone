import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { Engine, type EngineEvent } from './engine/engine';
import type { Turn } from './engine/breath';
import { LivePresage, type PresageStatus } from './signals/presage';
import { readRecording, Recorder, Replayer } from './signals/replay';
import { SayRunner } from './speech/say';
import { deleteProfile, loadProfile, teachFromRecording } from './profile-store';
import type { FaceProfile } from './engine/profile';
import { TONES, type FaceStatus, type SignalEvent, type Tone } from './types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'web');
const REC_DIR = join(ROOT, 'recordings');
const PROFILE_FILE = join(ROOT, 'profiles', 'face.json');
const CALIBRATE_MS = 5000;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function loadEnv() {
  const p = join(ROOT, '.env');
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^(\w+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

loadEnv();
const replayIdx = process.argv.indexOf('--replay');
const replayFile = replayIdx >= 0 ? (process.argv[replayIdx + 1] && !process.argv[replayIdx + 1].startsWith('--') ? process.argv[replayIdx + 1] : join(ROOT, 'samples/synthetic-demo.jsonl')) : undefined;
const port = Number(arg('port') ?? process.env.PORT ?? 8780);
const voice = arg('voice') ?? 'Samantha';
const now = () => performance.now();

const clients = new Set<WebSocket>();
const send = (msg: object) => { const s = JSON.stringify(msg); for (const c of clients) if (c.readyState === 1) c.send(s); };

// Recent signal state for the UI.
let breathBuf: { t: number; v: number }[] = [];
let turnBuf: (Turn & { onset: boolean })[] = [];
let face: { status: FaceStatus; t: number } = { status: 'no_face', t: 0 };
let rate: { bpm: number; stable: boolean } | null = null;
let recorder: Recorder | null = null;
let recorderFile: string | null = null;
let running = false;
let lastCheckFile: string | null = null;
// The taught face profile (profiles/face.json, git-ignored). Used unless the user switches to the SDK's labels.
let savedProfile: FaceProfile | null = null;
try { savedProfile = loadProfile(arg('profile') ?? PROFILE_FILE); } catch { savedProfile = null; }
let useProfile = !!savedProfile;

const engine = new Engine({
  // --speech-out <dir> saves each utterance as a WAV instead of playing it (used to make the demo video).
  runner: new SayRunner(voice, undefined, arg('speech-out') ? { outDir: arg('speech-out')! } : undefined),
  now,
  onEvent: (e: EngineEvent) => {
    if (e.type === 'turn') turnBuf.push({ ...e.turn, onset: e.onset });
    else send({ type: 'engine', event: e });
  },
});
engine.expressions.profile = useProfile ? savedProfile : null;

function profileInfo() {
  return savedProfile
    ? { saved: true, on: useProfile, label: savedProfile.label, createdAt: savedProfile.createdAt, faces: savedProfile.faces.map((f) => ({ face: f.target, tone: f.tone, holds: f.holds })) }
    : { saved: false, on: false, lastCheck: lastCheckFile ? basename(lastCheckFile) : null };
}
const sendProfile = (error?: string) => send({ type: 'profile', profile: profileInfo(), error });

function onSignal(e: SignalEvent) {
  if (!running) return;
  engine.ingest(e);
  recorder?.write(e);
  if (e.kind === 'breath') breathBuf.push({ t: e.t, v: e.value });
  else if (e.kind === 'face') face = { status: e.status, t: e.t };
  else if (e.kind === 'breathRate') rate = { bpm: e.bpm, stable: e.stable };
}

const onStatus = (s: PresageStatus) => send({ type: 'status', status: s });
let live: LivePresage | null = null;
let replayer: Replayer | null = null;
if (replayFile) {
  replayer = new Replayer(readRecording(replayFile), onSignal, { loop: true });
} else {
  const key = process.env.PRESAGE_API_KEY;
  if (!key) { console.error('PRESAGE_API_KEY missing: put it in .env, or run with --replay'); process.exit(1); }
  live = new LivePresage(key, now, onSignal, onStatus);
}

async function start() {
  running = true;
  engine.start(now());
  if (replayer) { replayer.start(now()); onStatus({ processing: 0, validation: null, hint: `Replay: ${basename(replayFile!)}`, error: null }); }
  else await live!.start();
}

async function stop() {
  running = false;
  engine.cancel();
  await live?.stop();
  recorder?.close();
  recorder = null;
}

function setRecording(on: boolean, kind: 'session' | 'check' = 'session') {
  if (on && !recorder) {
    mkdirSync(REC_DIR, { recursive: true });
    const file = join(REC_DIR, `tone-${kind === 'check' ? 'check-' : ''}${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);
    recorder = new Recorder(file, { source: replayer ? 'replay' : 'live', kind });
    recorderFile = file;
    if (kind === 'check') lastCheckFile = file;
    send({ type: 'recording', on: true, file: basename(file) });
  } else if (!on && recorder) {
    recorder.close();
    recorder = null;
    send({ type: 'recording', on: false });
  }
}

function deleteRecordings(): number {
  setRecording(false);
  if (!existsSync(REC_DIR)) return 0;
  let n = 0;
  for (const f of readdirSync(REC_DIR)) if (/^tone-.*\.jsonl$/.test(f)) { unlinkSync(join(REC_DIR, f)); n++; }
  return n;
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.wav': 'audio/wav' };
const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let file = resolve(WEB, decodeURIComponent(url.pathname.slice(1)) || 'index.html');
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!(file === WEB || file.startsWith(WEB + '/')) || !existsSync(file)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
});

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  clients.add(ws);
  ws.send(JSON.stringify({ type: 'hello', mode: replayer ? 'replay' : 'live', voice, tones: TONES, running, profile: profileInfo() }));
  ws.on('close', () => clients.delete(ws));
  ws.on('message', async (raw) => {
    let m: { type?: string; text?: string; override?: string | null; on?: boolean; kind?: string; label?: string };
    try { m = JSON.parse(String(raw)); } catch { return; }
    switch (m.type) {
      case 'start': await start(); break;
      case 'stop': await stop(); send({ type: 'stopped' }); break;
      case 'calibrate': {
        const from = now();
        send({ type: 'calibrating', ms: CALIBRATE_MS });
        setTimeout(() => engine.calibrate(from, now()), CALIBRATE_MS);
        break;
      }
      case 'speak': {
        const override = m.override && (TONES as string[]).includes(m.override) ? (m.override as Tone) : null;
        if (typeof m.text === 'string' && m.text.length <= 2000) engine.speak(m.text, override);
        break;
      }
      case 'cancel': engine.cancel(); break;
      case 'record': setRecording(!!m.on, m.kind === 'check' ? 'check' : 'session'); break;
      case 'mark':
        if (typeof m.label === 'string' && /^[\w:-]{1,40}$/.test(m.label)) recorder?.mark(now(), m.label);
        break;
      case 'delete': {
        const count = deleteRecordings();
        const profile = deleteProfile(PROFILE_FILE);
        savedProfile = null; useProfile = false; lastCheckFile = null;
        engine.expressions.profile = null;
        send({ type: 'deleted', count, profile });
        sendProfile();
        break;
      }
      case 'teach': {
        // Teach Tone the faces from the camera check that just finished.
        if (recorder) setRecording(false);
        if (!lastCheckFile || !existsSync(lastCheckFile)) { sendProfile('No finished camera check to learn from.'); break; }
        try {
          savedProfile = teachFromRecording(lastCheckFile, PROFILE_FILE);
          useProfile = true;
          engine.expressions.profile = savedProfile;
          sendProfile();
        } catch (err) { sendProfile((err as Error).message); }
        break;
      }
      case 'use-profile':
        useProfile = !!m.on && !!savedProfile;
        engine.expressions.profile = useProfile ? savedProfile : null;
        sendProfile();
        break;
      case 'profile': sendProfile(); break;
      case 'delete-last': {
        // A check stopped before it began: drop its file, it holds no protocol.
        const f = recorder ? recorderFile : null;
        setRecording(false);
        if (f && existsSync(f)) unlinkSync(f);
        break;
      }
    }
  });
});

setInterval(() => {
  if (running) replayer?.advance(now());
  engine.tick();
}, 20);

setInterval(() => {
  if (!clients.size) return;
  const t = now();
  const tone = engine.expressions.toneAt(t);
  send({ type: 'signals', t, tone, face, rate, pacing: engine.gate.mode, polarity: engine.gate.polarity, breath: breathBuf, turns: turnBuf, lastOnset: engine.gate.lastOnsetAt });
  breathBuf = [];
  turnBuf = [];
}, 100);

// Local only: the page and the camera never face the network.
server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${port}/${arg('open') ?? ''}`;
  console.log(`Tone on ${url} (${replayer ? 'replay' : 'live'}, voice ${voice})`);
  if (arg('open') !== undefined) spawn('open', [url], { stdio: 'ignore' });
});

const shutdown = async () => { await stop(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
