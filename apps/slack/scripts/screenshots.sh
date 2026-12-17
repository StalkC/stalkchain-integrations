#!/usr/bin/env bash
# Renders listing/screenshots/*.png (1600x1000) with headless Chrome. Headless never opens a window.
set -euo pipefail
cd "$(dirname "$0")/.."
work="$(mktemp -d "${TMPDIR:-/tmp}/slack-shots.XXXXXX")"
npx esbuild scripts/screenshots.ts --bundle --platform=node --format=esm --outfile="$work/screenshots.mjs" --log-level=warning
html="listing/screenshots/html"
node "$work/screenshots.mjs" "$html"
chrome="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
for f in "$html"/*.html; do
  name="$(basename "$f" .html)"
  "$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=1600,1000 --user-data-dir="$work/profile" \
    --screenshot="$PWD/listing/screenshots/$name.png" "file://$PWD/$f" >/dev/null 2>&1
  echo "listing/screenshots/$name.png"
done
rm -rf "$html" "$work"
