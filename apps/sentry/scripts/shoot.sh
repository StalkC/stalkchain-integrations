#!/usr/bin/env bash
# Renders listing/screenshots/*.png (1440x900). Headless Chrome only: no window, no focus change.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/sentry-listing.XXXXXX")
npx esbuild scripts/render-listing.ts --bundle --platform=node --format=esm --outfile="$tmp/render.mjs" --log-level=warning
node "$tmp/render.mjs" "$tmp/html"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
mkdir -p listing/screenshots
i=1
for name in issue report alert settings; do
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
    --window-size=1440,900 --screenshot="$PWD/listing/screenshots/0${i}-${name}.png" "file://$tmp/html/${name}.html" >/dev/null 2>&1
  i=$((i + 1))
done
rm -rf "$tmp"
ls -la listing/screenshots
