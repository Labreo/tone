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
const ORDER = QUICK ? ['happy', 'neutral', 'surprise'] : FULL_ORDER; // quick keeps the relaxed face so teaching works
const PACED_CYCLES = QUICK ? 6 : 24; // full: 2 min at 12 breaths/min
const IN_MS = 2000, OUT_MS = 3000;
const FREE_MS = QUICK ? 15000 : 60000;

let ws, faceOk = false, exprOk = false, hint = '', file = '', aborted = false, started = false;
let errorShown = false, lastBreathAt = 0, taught = false;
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
        if (x.breath.length) lastBreathAt = Date.now();
        $('face').textContent = faceOk ? 'face found' : `face: ${x.face.status.replace('_', ' ')}`;
        $('face').classList.toggle('bad', !faceOk);
      } else if (x.type === 'status') {
        hint = x.status.hint || '';
        errorShown = !!x.status.error;
        $('err').hidden = !errorShown;
        $('errtext').textContent = x.status.error || '';
      } else if (x.type === 'recording' && x.file) {
        file = x.file;
      } else if (x.type === 'profile' && taught) {
        const p = x.profile;
        $('teach-out').textContent = x.error ? x.error
          : p.saved ? `Learned ${p.faces.length} faces (${p.faces.map((f) => f.face).join(', ')}). The main page now reads your face with them; you can switch back there.`
          : '';
        $('teach').disabled = !x.error;
      }
    };
  });
}

function show(step, prompt, sub) { $('step').textContent = step; $('prompt').textContent = prompt; $('sub').textContent = sub; }
let total = 0, doneMs = 0;
function progress(ms) { doneMs += ms; $('bar').style.width = `${Math.min(100, (doneMs / total) * 100)}%`; }

// What each step needs to be worth scoring. Readings can stop when Presage's servers fail
// (seen live); a step that loses them is marked void and done again once they are back.
const NEEDS = {
  face: () => !errorShown && exprOk,
  breath: () => !errorShown && Date.now() - lastBreathAt < 2000,
};
const GRACE_MS = 1500; // short gaps between packets are normal

/** Resolves true if the time ran out with readings present, false if they dropped. */
async function countdown(ms, need) {
  const end = Date.now() + ms;
  let badSince = 0;
  while (!aborted && Date.now() < end) {
    if (need) {
      badSince = need() ? 0 : badSince || Date.now();
      if (badSince && Date.now() - badSince > GRACE_MS) { $('count').textContent = ''; return false; }
    }
    $('count').textContent = Math.ceil((end - Date.now()) / 1000);
    await sleep(100);
  }
  $('count').textContent = '';
  progress(ms);
  return true;
}

// Ready = face framed with chest in view AND expression readings flowing (the expression model
// downloads from Presage once a face is seen, which can take a while or fail on their side).
async function waitForReadings(title = 'Getting ready') {
  show(title, 'Look at the camera', '');
  let okSince = 0;
  while (!aborted) {
    const framed = hint === 'Face found' || hint.startsWith('Replay');
    const ready = faceOk && exprOk && framed && !errorShown;
    okSince = ready ? okSince || Date.now() : 0;
    if (okSince && Date.now() - okSince > 2000) break; // steady for 2 s
    $('sub').textContent = errorShown ? 'Waiting for Presage to come back. This step will start again.'
      : !faceOk || !framed ? (hint || 'Starting the camera…')
      : !exprOk ? 'Face found. Waiting for expression readings (Presage is loading its model)…'
      : 'Readings coming in…';
    await sleep(200);
  }
}

/** Runs one step; if its readings drop, voids it, waits for readings and runs it again. */
async function step(body) {
  while (!aborted) {
    if (await body()) return;
    if (aborted) return;
    mark('void');
    await waitForReadings('Paused: readings stopped');
  }
}

async function breathe(ms, label) {
  const c = $('circle');
  c.hidden = false;
  const start = performance.now();
  let lastPhase = '', badSince = 0, ok = true;
  while (!aborted) {
    const el = performance.now() - start;
    if (el >= ms) break;
    badSince = NEEDS.breath() ? 0 : badSince || Date.now();
    if (badSince && Date.now() - badSince > GRACE_MS) { ok = false; break; }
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
  if (ok) progress(ms);
  return ok;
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

  await step(async () => {
    show('Step 1 of 4', 'Relax your face', 'Breathe normally and look at the camera.');
    mark('calibrate-start');
    if (!(await countdown(5000, NEEDS.face))) return false;
    mark('calibrate-end');
    return true;
  });

  for (let i = 0; i < ORDER.length && !aborted; i++) {
    const [name, how] = FACES[ORDER[i]];
    const label = `Step 2 of 4 · expression ${i + 1} of ${ORDER.length}`;
    await step(async () => {
      show(label, `Next: ${name}`, how);
      await countdown(2000);
      show(label, `${name}: hold it`, how);
      mark(`hold:${ORDER[i]}`);
      if (!(await countdown(4000, NEEDS.face))) return false;
      mark('hold-end');
      show(label, 'Relax', '');
      await countdown(2000);
      return true;
    });
  }

  if (!aborted) await step(async () => {
    show('Step 3 of 4 · paced breathing', 'Breathe in', 'In while the circle grows, out while it shrinks. Through the nose or mouth, whichever is easy.');
    mark('paced-start');
    if (!(await breathe(PACED_CYCLES * (IN_MS + OUT_MS), 'exhale'))) return false;
    mark('paced-end');
    return true;
  });
  if (!aborted) await step(async () => {
    show('Step 4 of 4 · normal breathing', 'Breathe normally', 'Sit still and breathe however you like.');
    mark('free-start');
    if (!(await countdown(FREE_MS, NEEDS.breath))) return false;
    mark('free-end');
    return true;
  });
  if (!aborted) finish();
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
    $('teach-box').hidden = true;
    return;
  }
  $('file').textContent = file || 'recordings/tone-check-….jsonl';
}

$('teach').onclick = () => { taught = true; $('teach').disabled = true; $('teach-out').textContent = 'Learning…'; send({ type: 'teach' }); };
$('retry').onclick = () => { $('err').hidden = true; send({ type: 'start' }); };

// The check page starts the preview with the check (one click), rather than on the checkbox.
async function previewStart() {
  $('pv-video').classList.toggle('blurred', $('pv-blur').checked);
  return TonePreview.start($('pv-video'), $('pv-status'));
}
$('pv-blur').onchange = () => $('pv-video').classList.toggle('blurred', $('pv-blur').checked);
$('begin').onclick = run;
$('abort').onclick = () => { aborted = true; finish(); };
