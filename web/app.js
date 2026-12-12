// Tone page: talks to the local server over WebSocket. Holds no data beyond what is on screen.
const $ = (id) => document.getElementById(id);
const EXPRS = ['happy', 'surprise', 'sad', 'angry', 'contempt', 'disgust', 'fear'];
const REASONS = {
  no_face: 'face not found', bad_light: 'lighting', moving: 'moving', warming_up: 'camera warming up',
  adjust: 'face position', no_expression: 'no recent expression reading',
};
let ws;
let override = '';
const trace = []; // {t, v}
const onsets = []; // t
const phraseStarts = []; // t (server clock)
let serverNow = 0;

function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onmessage = (m) => handle(JSON.parse(m.data));
  ws.onclose = () => { $('mode').textContent = 'disconnected'; setTimeout(connect, 1500); };
}
const send = (o) => ws && ws.readyState === 1 && ws.send(JSON.stringify(o));

function handle(m) {
  switch (m.type) {
    case 'hello':
      $('mode').textContent = m.mode === 'replay' ? 'replay (recorded signals)' : `live · voice ${m.voice}`;
      // In replay the readings come from a file, not from the face in the preview: say so on it.
      $('pv-badge').textContent = m.mode === 'replay' ? 'Replay: readings from a recording' : 'Live · Presage SmartSpectra';
      if (m.running) showApp();
      showProfile(m.profile);
      break;
    case 'profile': showProfile(m.profile, m.error); break;
    case 'status': {
      const s = m.status;
      $('face-hint').textContent = s.error || s.hint;
      if (s.error) banner(s.error); else if (!lastFallback) banner('');
      break;
    }
    case 'signals': onSignals(m); break;
    case 'engine': onEngine(m.event); break;
    case 'calibrating': countdown(m.ms); break;
    case 'recording': $('record').checked = m.on; break;
    case 'deleted': $('calib').textContent = `Deleted ${m.count} saved file${m.count === 1 ? '' : 's'}${m.profile ? ' and your taught faces' : ''}.`; break;
    case 'stopped': $('face-hint').textContent = 'Camera off'; break;
  }
}

function showApp() { $('consent').hidden = true; $('app').hidden = false; $('text').focus(); }

let lastFallback = '';
function banner(text) {
  const b = $('banner');
  b.hidden = !text;
  b.textContent = text;
}

function onSignals(m) {
  serverNow = m.t;
  for (const p of m.breath) trace.push(p);
  for (const x of m.turns) if (x.onset) onsets.push(x.t);
  const cut = m.t - 20000;
  while (trace.length && trace[0].t < cut) trace.shift();
  while (onsets.length && onsets[0] < cut) onsets.shift();
  while (phraseStarts.length && phraseStarts[0] < cut) phraseStarts.shift();

  const faceOk = m.face.status === 'ok';
  $('tone-now').textContent = faceOk && m.tone ? m.tone.tone : '–';
  $('pv-tone').textContent = faceOk && m.tone ? `${m.tone.tone}${m.tone.tone !== 'neutral' ? ` ${Math.round(m.tone.strength * 100)}%` : ''}` : '';
  $('tone-strength').textContent = faceOk && m.tone && m.tone.tone !== 'neutral' ? `${Math.round(m.tone.strength * 100)}%` : '';
  const lifted = (m.tone && m.tone.lifted) || {};
  $('bars').innerHTML = EXPRS.map((e) => {
    const v = Math.min(100, Math.round(lifted[e] || 0));
    return `<span>${e}</span><span class="bar"><i style="width:${v}%"></i></span><span class="muted">${v}</span>`;
  }).join('');

  const timer = m.pacing === 'timer';
  $('pacing').textContent = timer ? 'timer pacing' : 'breath pacing';
  $('pacing').classList.toggle('timer', timer);
  $('rate').textContent = m.rate ? `SDK breathing rate ${m.rate.bpm.toFixed(1)}/min${m.rate.stable ? '' : ' (settling)'}` : 'breathing rate –';
  const fallback = !faceOk ? `Face not readable (${REASONS[m.face.status] || m.face.status}): speaking in a neutral voice.`
    : timer ? 'No out-breath seen for 8 s: phrases are paced by a 1 s pause instead.' : '';
  if (fallback !== lastFallback) { lastFallback = fallback; banner(fallback); }
  draw();
}

function onEngine(e) {
  if (e.type === 'phrase') {
    phraseStarts.push(e.t);
    const li = document.createElement('li');
    const why = e.source === 'override' ? 'you picked it'
      : e.source === 'fallback' ? `neutral: ${REASONS[e.reason] || e.reason}`
      : `face, ${Math.round(e.strength * 100)}%`;
    const p = e.prosody;
    li.innerHTML = `<span class="t" style="color:var(--${e.tone})">${e.tone}</span> “${escapeHtml(e.text)}” <span class="why">· ${why} · ${e.pacing === 'start' ? 'started at once' : e.pacing === 'breath' ? 'started on your out-breath' : 'started after a pause'} · pitch ${p.body.toFixed(0)}→${p.last.toFixed(0)}, ${p.rate} wpm, volume ${p.volm}</span>`;
    $('log').prepend(li); // newest first, so it is never scrolled out of view
    $('log').scrollTop = 0;
  } else if (e.type === 'calibrated') {
    $('calib').textContent = `Calibrated. Out-breath starts at the ${e.polarity === 'trough' ? 'low' : 'high'} point of the trace${e.polarity ? '' : ' (default, not enough breaths seen)'}.`;
  }
}

function escapeHtml(s) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

function countdown(ms) {
  const end = Date.now() + ms;
  const tick = () => {
    const left = Math.ceil((end - Date.now()) / 1000);
    if (left > 0) { $('calib').textContent = `Calibrating: relax your face and breathe normally… ${left}`; setTimeout(tick, 250); }
  };
  tick();
}

function draw() {
  const c = $('trace');
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const t1 = serverNow, t0 = t1 - 20000;
  const x = (t) => ((t - t0) / (t1 - t0)) * w;
  const css = getComputedStyle(document.documentElement);
  if (trace.length > 1) {
    let lo = Infinity, hi = -Infinity;
    for (const p of trace) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }
    const span = hi - lo || 1;
    const y = (v) => h - 10 - ((v - lo) / span) * (h - 20);
    g.strokeStyle = css.getPropertyValue('--muted');
    g.lineWidth = 1.5;
    g.beginPath();
    trace.forEach((p, i) => (i ? g.lineTo(x(p.t), y(p.v)) : g.moveTo(x(p.t), y(p.v))));
    g.stroke();
  }
  g.fillStyle = css.getPropertyValue('--accent');
  for (const t of onsets) { g.beginPath(); g.arc(x(t), 8, 4, 0, 7); g.fill(); }
  g.fillStyle = css.getPropertyValue('--happy');
  for (const t of phraseStarts) { g.fillRect(x(t) - 1, 14, 2, h - 14); }
}

function setOverride(t) {
  override = t;
  document.querySelectorAll('.tone').forEach((b) => {
    const on = b.dataset.tone === t;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
}

$('agree').onclick = () => { send({ type: 'start' }); showApp(); };
$('speak').onclick = () => send({ type: 'speak', text: $('text').value, override: override || null });
$('cancel').onclick = () => send({ type: 'cancel' });
$('calibrate').onclick = () => send({ type: 'calibrate' });
$('record').onchange = (e) => send({ type: 'record', on: e.target.checked });
$('delete').onclick = () => send({ type: 'delete' });
$('use-profile').onchange = () => send({ type: 'use-profile', on: $('use-profile').checked });

// The taught face profile: the nearest taught face sets the tone, instead of the SDK's own labels.
function showProfile(p, error) {
  if (!p) return;
  const box = $('use-profile');
  box.disabled = !p.saved;
  box.checked = !!p.on;
  const when = p.createdAt ? new Date(p.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  $('profile-note').innerHTML = error ? '' : p.saved
    ? `Taught ${when}: ${p.faces.length} faces. ${p.on ? 'Tone matches your face to them.' : 'Using the SDK\'s own labels.'}`
    : 'Not taught yet: run the <a href="/check/">camera check</a>.';
  if (error) $('profile-note').textContent = error;
}
TonePreview.attach({ toggle: $('pv-toggle'), blur: $('pv-blur'), box: $('pv-box'), video: $('pv-video'), status: $('pv-status') });
$('stop').onclick = () => { $('pv-toggle').checked = false; $('pv-box').hidden = true; TonePreview.stop($('pv-video')); send({ type: 'stop' }); $('consent').hidden = false; $('app').hidden = true; };
document.querySelectorAll('.tone').forEach((b) => (b.onclick = () => setOverride(b.dataset.tone)));
const ORDER = ['', 'neutral', 'happy', 'asking', 'low'];
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); $('speak').click(); }
  else if (e.key === 'Escape') $('cancel').click();
  else if (e.altKey && /^Digit[0-4]$/.test(e.code)) { e.preventDefault(); setOverride(ORDER[Number(e.code.slice(5))]); }
});
connect();
