import { build } from 'esbuild';

const common = { bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning' };
await build({ ...common, entryPoints: ['eval/make-clips.ts'], outfile: 'dist/make-clips.js' });
await build({ ...common, entryPoints: ['eval/score.ts'], outfile: 'dist/score.js' });
await build({ ...common, entryPoints: ['eval/check-report.ts'], outfile: 'dist/check-report.js' });
await build({ ...common, entryPoints: ['eval/teach.ts'], outfile: 'dist/teach.js' });
await build({ ...common, entryPoints: ['eval/figure-data.ts'], outfile: 'dist/figure-data.js' });
await build({
  entryPoints: ['src/server.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: 'dist/server.js',
  external: ['@smartspectra/node-sdk', 'ws'],
  logLevel: 'warning',
});
