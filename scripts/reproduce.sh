#!/usr/bin/env bash
# Re-runs every number in the write-up from the data in this repo. No camera or API key needed.
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/build.mjs > /dev/null
A=data/checks/tone-check-2026-12-12T06-06-36-756Z.jsonl   # morning check
B=data/checks/tone-check-2026-12-12T11-49-21-707Z.jsonl   # evening check, 6 hours later
echo "# Morning check, read with faces taught in the evening"
node dist/check-report.js "$A" --profile data/profiles/face-taught-evening.json
echo
echo "# Evening check, read with faces taught in the morning"
node dist/check-report.js "$B" --profile data/profiles/face-taught-morning.json
echo
echo "# Both checks together (36 holds)"
node dist/figure-data.js "$A" "$B" | node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const sum = (k) => d.accuracy.reduce((a, x) => a + x[k], 0);
  console.log(`SDK labels ${sum("sdk")}, taught same session ${sum("taught")}, taught in the other session ${sum("other")}, of ${sum("holds")} holds`);'
echo
echo "# Listening test, round 1 (six voices)"
node dist/score.js eval/listening/tone-listening-Kanak-1797086560457.json
echo
echo "# Listening test, round 2 (four voices)"
node dist/score.js eval/listening/tone-listening-KW-1797087059859.json
