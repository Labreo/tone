#!/usr/bin/env bash
# Re-makes the demo video (docs/post/demo/tone-demo.mp4) from the evening camera check in data/checks.
# Tone replays the recorded SmartSpectra signals, reads the face with the faces taught in the morning check,
# and saves its speech to WAV files instead of playing it; headless Chrome records the page. About 6 minutes.
# Needs macOS (for `say`), Google Chrome and ffmpeg.
set -euo pipefail
cd "$(dirname "$0")/../.."
out="${1:-$(mktemp -d)}"
mkdir -p "$out/speech"
node scripts/build.mjs >/dev/null
node dist/server.js --replay data/checks/tone-check-2026-12-12T11-49-21-707Z.jsonl --port 8781 \
  --profile data/profiles/face-taught-morning.json --speech-out "$out/speech" > "$out/server.log" 2>&1 &
server=$!
trap 'kill $server 2>/dev/null' EXIT
sleep 2
node scripts/demo/capture.mjs http://127.0.0.1:8781/ "$out"
python3 -I scripts/demo/assemble.py "$out" "$out/tone-demo.mp4"
echo "Video: $out/tone-demo.mp4"
