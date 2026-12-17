#!/usr/bin/env bash
# Renders the listing images off-screen with headless Chrome (never opens a window).
#   CHROME=/path/to/chrome-headless-shell listing/render-assets.sh
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME="${CHROME:-$(ls -d ~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell 2>/dev/null | tail -1)}"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/canva-listing.XXXXXX")"
npx tsx listing/render-assets.ts "$WORK" >/dev/null
shot() { # name width height
  "$CHROME" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size="$2,$3" --screenshot="listing/$1.png" "file://$WORK/$4.html" >/dev/null 2>&1
  echo "listing/$1.png $(sips -g pixelWidth -g pixelHeight "listing/$1.png" | awk '/pixel/{printf "%s ", $2}')"
}
shot icon 512 512 icon
shot featured-image 2400 1800 featured
shot screenshot-1-panel 360 520 panel
shot screenshot-2-token-card 1200 630 card-token
shot screenshot-3-trader-card 1200 630 card-trader
