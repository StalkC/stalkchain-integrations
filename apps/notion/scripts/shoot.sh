#!/usr/bin/env bash
# Renders listing/screenshots/*.png (1920x1080) and listing/icon-*.png. Headless Chrome only: no window, no focus change.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/notion-listing.XXXXXX")
npx esbuild scripts/render-listing.ts --bundle --platform=node --format=esm --outfile="$tmp/render.mjs" --log-level=warning
node "$tmp/render.mjs" "$tmp/html"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
mkdir -p listing/screenshots
i=1
for name in watchlist report settings landing; do
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files --blink-settings=preferredColorScheme=1 \
    --window-size=1920,1080 --screenshot="$PWD/listing/screenshots/0${i}-${name}.png" "file://$tmp/html/${name}.html" >/dev/null 2>&1
  i=$((i + 1))
done
for s in 512 256 128; do sips -z $s $s public/icon.png --out "listing/icon-${s}.png" >/dev/null; done
rm -rf "$tmp"
ls -la listing/screenshots listing/icon-*.png
