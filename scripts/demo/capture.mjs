// Captures Tone's page replaying the evening camera check, for the demo video.
// Run it through scripts/demo/make.sh, which starts Tone in replay mode with --speech-out first.
// Writes frames/<ms>.jpg (screencast frames, wall-clock ms) and timeline.json.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const [url, out] = process.argv.slice(2);
mkdirSync(`${out}/frames`, { recursive: true });
process.on('unhandledRejection', (e) => { console.error(e); chrome.kill(); process.exit(1); });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${out}/.chrome`, '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) { try { const l = await (await fetch('http://127.0.0.1:9334/json')).json(); const p = l.find((x) => x.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {} if (!ws) await sleep(200); }
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); let frames = 0;
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === 'Page.screencastFrame') {
    const ms = Math.round(d.params.metadata.timestamp * 1000);
    writeFileSync(`${out}/frames/${ms}.jpg`, Buffer.from(d.params.data, 'base64')); frames++;
    send('Page.screencastFrameAck', { sessionId: d.params.sessionId });
  }
});
// Every request gets 5 s; a request Chrome never answers is retried once, then the run stops with an error instead of hanging.
const send1 = (method, params) => new Promise((r, j) => { const i = ++id; const to = setTimeout(() => { pending.delete(i); j(new Error(`${method} timed out`)); }, 5000); pending.set(i, (d) => { clearTimeout(to); r(d); }); ws.send(JSON.stringify({ id: i, method, params })); });
const send = async (method, params = {}) => { try { return await send1(method, params); } catch (e) { console.error(String(e), '- retrying'); return send1(method, params); } };
const js = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const caption = (text) => js(`window.__cap(${JSON.stringify(text)})`);
const card = (html) => js(`window.__card(${JSON.stringify(html)})`);
const timeline = { marks: [] };
const mark = (label) => { timeline.marks.push({ label, t: Date.now() }); console.log(label); };

await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send('Page.enable');
await send('Page.navigate', { url });
await sleep(1500);
// Caption bar and full-screen card, drawn into the page so the screencast records them.
await js(`(() => {
  const s = document.createElement('style');
  s.textContent = 'body{margin:0 40px 0 auto!important}#__cap{position:fixed;left:56px;top:50%;transform:translateY(-50%);width:600px;color:#f2eee8;font:600 38px/1.35 -apple-system,Helvetica,sans-serif;z-index:99;border-left:6px solid #6fb8a0;padding:6px 0 6px 28px}#__cap:empty{display:none}#__card{position:fixed;inset:0;background:#1b1a18;color:#f2eee8;z-index:100;display:flex;flex-direction:column;justify-content:center;padding:0 170px;font:400 34px/1.45 -apple-system,Helvetica,sans-serif}#__card:empty{display:none}#__card h1{font-size:110px;margin:0 0 24px}#__card p{margin:10px 0;color:#d8d2c8}';
  document.head.appendChild(s);
  const c = document.createElement('div'); c.id = '__cap'; document.body.appendChild(c);
  const k = document.createElement('div'); k.id = '__card'; document.body.appendChild(k);
  window.__cap = (t) => { c.textContent = t; };
  window.__card = (h) => { k.innerHTML = h; };
})()`);
await send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1920, maxHeight: 1200 });
mark('title');
await card(`<h1>Tone</h1><p>Your face sets the tone of typed speech. Your breath sets the pace.</p><p style="margin-top:40px;font-size:24px;color:#b8b2a8">This is Tone replaying a camera check I recorded live with the Presage SmartSpectra SDK on 12 Dec 2026. The face and breathing signals are that recording, unchanged; Tone's voice is generated as it plays. My face isn't shown because Tone never saves video.</p>`);
await sleep(7000);
await card('');
mark('consent');
await caption('Tone asks first: the camera stays off until you press Start.');
await sleep(5500);
await js(`document.getElementById('agree').click()`);
const T0 = Date.now(); timeline.T0 = T0; mark('start');
await js(`(() => { const c = document.getElementById('use-profile'); if (c && !c.checked) c.click(); })()`);
await caption('Reading my face with the faces I taught Tone 6 hours earlier.');
const at = async (sec) => { const w = T0 + sec * 1000 - Date.now(); if (w > 0) await sleep(w); };
const type = async (text, ms = 70) => { await js(`(() => { const t = document.getElementById('text'); t.focus(); t.value = ''; t.dispatchEvent(new Event('input')); })()`); for (const ch of text) { await send('Input.insertText', { text: ch }); await sleep(ms); } };
const speak = async (label) => { mark(label); await js(`document.getElementById('speak').click()`); };
const key = (digit) => js(`document.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, code: 'Digit${digit}', key: '${digit}' }))`);

await at(236); mark('cut-in');
await caption('Four minutes into the recording. I smile, then press Speak.');
await at(238.5); await type('Really?');
await at(243.4); await speak('speak-happy');
await at(244.5); await caption('Same smile, but I press Low (Option+4). The button always wins over the face.');
await key(4);
await at(245.6); await speak('speak-override');
await at(248.5); await key(0);
await caption('Back to my face. Relaxed: the plain voice.');
await at(251.0); await speak('speak-neutral');
await at(253.5); await caption('A frown: the low voice.');
await at(259.6); await speak('speak-low');
await at(262.5); await caption('Raised eyebrows: the voice rises on the last word, like a question.');
await at(268.0); await speak('speak-asking');
await at(271.0); mark('cut-out');
// Skip to the middle of the paced-breathing part, once Tone has the breath rhythm again.
await at(306.0); mark('cut-in-2');
await caption('A minute later, breathing at 12 a minute. Now a paragraph: each phrase waits for my next out-breath.');
await at(306.5); await type('I got the results back today, and honestly, I did better than I expected. Can we celebrate on Friday? I will bring the cake.', 35);
await at(313.0); await speak('speak-paragraph');
await at(322.0); await caption('Green dots: my out-breaths. Orange lines: where each phrase started.');
await at(343.0); mark('end-card');
await caption('');
await card(`<h1>Tone</h1><p>github.com/Labreo/tone</p><p style="font-size:24px;color:#b8b2a8;margin-top:30px">Four voices from your face, phrases paced by your breath, all on your Mac.<br>Both camera checks are in the repo: <code>npm run reproduce</code> re-runs every number in the write-up.</p>`);
await sleep(6000); mark('done');
await send('Page.stopScreencast');
writeFileSync(`${out}/timeline.json`, JSON.stringify(timeline, null, 2));
console.log('frames', frames);
ws.close(); chrome.kill();
process.on('exit', () => chrome.kill());
