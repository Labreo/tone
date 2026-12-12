// Checks Presage model delivery without a camera: feeds plain grey frames through custom input
// and reports SDK errors. Usage: node spikes/model-probe.cjs (reads PRESAGE_API_KEY from .env)
const fs = require('node:fs');
const ss = require('@smartspectra/node-sdk');
const key = fs.readFileSync('.env', 'utf8').match(/^PRESAGE_API_KEY=(.*)$/m)[1].trim();
const sdk = new ss.SmartSpectraSDK({ apiKey: key, requestedMetrics: [...ss.breathingMetrics, ss.MetricType.EXPRESSIONS], enableTelemetry: false });
sdk.on('processingStatus', (s) => console.log('processing', s));
sdk.on('error', (c, m, r) => console.log('ERROR', c, m, 'retryable', r));
let metrics = 0;
sdk.on('metrics', () => metrics++);
sdk.useCustomInput(ss.FrameTransform.kNone);
sdk.start();
const w = 640, h = 480, buf = Buffer.alloc(w * h * 3, 128);
const t0 = Date.now();
const iv = setInterval(() => sdk.sendFrame(buf, w, h, w * 3, ss.PixelFormat.kRGB, (Date.now() - t0) * 1000), 33);
setTimeout(async () => { clearInterval(iv); console.log('metrics packets', metrics); await sdk.stopAsync().catch(() => {}); await sdk.destroy(); process.exit(0); }, Number(process.argv[2] ?? 40000));
