// Guided camera check. Sends step markers to the server, which saves them beside the signals.
const $ = (id) => document.getElementById(id);
const FACES = {
  happy: ['Smile', 'a real, wide smile'],
  sad: ['Look sad', 'corners of the mouth down, brows slightly up'],
  surprise: ['Look surprised', 'eyebrows up, as if asking "really?"'],
  angry: ['Look firm', 'frown, brows down and together'],
  fear: ['Look worried', 'brows up and pulled together, eyes wide'],
  neutral: ['Relaxed face', 'no expression'],
};
// ?quick runs a 1-minute version for testing the page itself.
const QUICK = new URLSearchParams(location.search).has('quick');
const FULL_ORDER = ['happy', 'sad', 'surprise', 'angry', 'fear', 'neutral', 'surprise', 'happy', 'angry', 'sad', 'neutral', 'fear', 'sad', 'fear', 'happy', 'neutral', 'angry', 'surprise'];
const ORDER = QUICK ? FULL_ORDER.slice(0, 3) : FULL_ORDER;
const PACED_CYCLES = QUICK ? 6 : 24; // full: 2 min at 12 breaths/min
const IN_MS = 2000, OUT_MS = 3000;
const FREE_MS = QUICK ? 15000 : 60000;

let ws, faceOk = false, exprOk = false, hint = '', file = '', aborted = false, started = false;
const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
const mark = (label) => send({ type: 'mark', label });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect() {
  return new Promise((resolve) => {
    ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onopen = resolve;
    ws.onmessage = (m) => {
      const x = JSON.parse(m.data);
      if (x.type === 'signals') {
        faceOk = x.face.status === 'ok';
        exprOk = !!x.tone; // expression readings arrived in the last 1.5 s
        $('face').textContent = faceOk ? 'face found' : `face: ${x.face.status.replace('_', ' ')}`;
        $('face').classList.toggle('bad', !faceOk);
      } else if (x.type === 'status') {
        hint = x.status.hint || '';
        $('err').hidden = !x.status.error;
        $('errtext').textContent = x.status.error || '';
      } else if (x.type === 'recording' && x.file) {
        file = x.file;
      }
    };
  });
}

function show(step, prompt, sub) { $('step').textContent = step; $('prompt').textContent = prompt; $('sub').textContent = sub; }
let total = 0, doneMs = 0;
function progress(ms) { doneMs += ms; $('bar').style.width = `${Math.min(100, (doneMs / total) * 100)}%`; }

async function countdown(ms) {
  const end = Date.now() + ms;
  while (!aborted && Date.now() < end) {
    $('count').textContent = Math.ceil((end - Date.now()) / 1000);
    await sleep(100);
  }
  $('count').textContent = '';
  progress(ms);
}

// Ready = face found AND expression readings flowing (the expression model downloads from
// Presage once a face is seen, which can take a while or fail on their side).
async function waitForReadings() {
  show('Getting ready', 'Look at the camera', '');
  let okSince = 0;
  while (!aborted) {
    // The check also needs the chest in view (breathing), so wait for the SDK's plain "Face found".
    const framed = hint === 'Face found' || hint.startsWith('Replay');
    const ready = faceOk && exprOk && framed;
    okSince = ready ? okSince || Date.now() : 0;
    if (okSince && Date.now() - okSince > 2000) break; // steady for 2 s
    $('sub').textContent = !faceOk || !framed ? (hint || 'Starting the camera…')
      : !exprOk ? 'Face found. Waiting for expression readings (Presage is loading its model)…'
      : 'Readings coming in…';
    await sleep(200);
  }
}

async function breathe(ms, label) {
  const c = $('circle');
  c.hidden = false;
  const start = performance.now();
  let lastPhase = '';
  while (!aborted) {
    const el = performance.now() - start;
    if (el >= ms) break;
    const ph = el % (IN_MS + OUT_MS);
    const inhale = ph < IN_MS;
    const k = inhale ? ph / IN_MS : 1 - (ph - IN_MS) / OUT_MS;
    c.style.transform = `scale(${0.45 + 0.55 * (0.5 - 0.5 * Math.cos(Math.PI * k))})`;
    const phase = inhale ? 'in' : 'out';
    if (phase !== lastPhase) {
      if (phase === 'out' && label) mark(label);
      $('prompt').textContent = inhale ? 'Breathe in' : 'Breathe out';
      lastPhase = phase;
    }
    $('count').textContent = Math.ceil((ms - el) / 1000);
    await new Promise(requestAnimationFrame);
  }
  c.hidden = true;
  $('count').textContent = '';
  progress(ms);
}

async function run() {
  if ($('pv-toggle').checked) { $('pv-box').hidden = false; if (!(await previewStart())) $('pv-box').hidden = true; }
  total = 5000 + ORDER.length * 8000 + PACED_CYCLES * (IN_MS + OUT_MS) + FREE_MS;
  $('intro').hidden = true; $('run').hidden = false;
  await connect();
  send({ type: 'start' });
  send({ type: 'record', on: true, kind: 'check' });
  await waitForReadings();
  if (aborted) return;
  started = true;

  show('Step 1 of 4', 'Relax your face', 'Breathe normally and look at the camera.');
  mark('calibrate-start'); send({ type: 'calibrate' });
  await countdown(5000);
  mark('calibrate-end');

  for (let i = 0; i < ORDER.length && !aborted; i++) {
    const [name, how] = FACES[ORDER[i]];
    show(`Step 2 of 4 · expression ${i + 1} of ${ORDER.length}`, `Next: ${name}`, how);
    await countdown(2000);
    show(`Step 2 of 4 · expression ${i + 1} of ${ORDER.length}`, `${name}: hold it`, how);
    mark(`hold:${ORDER[i]}`);
    await countdown(4000);
    mark('hold-end');
    show(`Step 2 of 4 · expression ${i + 1} of ${ORDER.length}`, 'Relax', '');
    await countdown(2000);
  }

  if (!aborted) {
    show('Step 3 of 4 · paced breathing', 'Breathe in', 'In while the circle grows, out while it shrinks. Through the nose or mouth, whichever is easy.');
    mark('paced-start');
    await breathe(PACED_CYCLES * (IN_MS + OUT_MS), 'exhale');
    mark('paced-end');
  }
  if (!aborted) {
    show('Step 4 of 4 · normal breathing', 'Breathe normally', 'Sit still and breathe however you like.');
    mark('free-start');
    await countdown(FREE_MS);
    mark('free-end');
  }
  finish();
}

function finish() {
  TonePreview.stop($('pv-video'));
  send({ type: 'record', on: false });
  send({ type: 'stop' });
  $('run').hidden = true; $('done').hidden = false;
  if (!started) {
    $('done-h').textContent = 'Stopped before the check began';
    $('done-p').textContent = 'Nothing useful was recorded. Reload the page to start again.';
    send({ type: 'delete-last' });
    return;
  }
  $('file').textContent = file || 'recordings/tone-check-….jsonl';
}

$('retry').onclick = () => { $('err').hidden = true; send({ type: 'start' }); };

// The check page starts the preview with the check (one click), rather than on the checkbox.
async function previewStart() {
  $('pv-video').classList.toggle('blurred', $('pv-blur').checked);
  return TonePreview.start($('pv-video'), $('pv-status'));
}
$('pv-blur').onchange = () => $('pv-video').classList.toggle('blurred', $('pv-blur').checked);
$('begin').onclick = run;
$('abort').onclick = () => { aborted = true; finish(); };
