#!/usr/bin/env bash
# Renders listing/screenshots/*.png (1920x1080) with headless Chrome. Headless never opens a window.
set -euo pipefail
cd "$(dirname "$0")/.."
work="$(mktemp -d "${TMPDIR:-/tmp}/discord-shots.XXXXXX")"
trap 'rm -rf "$work"' EXIT
npx esbuild scripts/screenshots.ts --bundle --platform=node --format=esm --outfile="$work/screenshots.mjs" --log-level=warning
node "$work/screenshots.mjs" "$work" "$PWD/listing/icon-1024.png"
chrome="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
for f in "$work"/*.html; do
  name="$(basename "$f" .html)"
  "$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1.5 \
    --window-size=1280,720 --user-data-dir="$work/profile-$name" \
    --screenshot="$PWD/listing/screenshots/$name.png" "file://$f" >/dev/null 2>&1 &
done
wait
ls listing/screenshots/*.png
