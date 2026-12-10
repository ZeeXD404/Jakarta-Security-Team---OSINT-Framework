#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

RES_DIR="android/app/src/main/res"
ICON_SRC=""

if [ -f "public/favicon.ico" ]; then
  ICON_SRC="PNG:public/favicon.ico"
elif [ -f "favicon.ico" ]; then
  ICON_SRC="PNG:favicon.ico"
fi

if ! command -v convert >/dev/null 2>&1; then
  echo "ImageMagick 'convert' not found."
  exit 1
fi

if [ -z "$ICON_SRC" ]; then
  echo "Source icon public/favicon.ico not found."
  exit 1
fi

# Source favicon.ico is 716x716 with the circular JST Garuda emblem centered at (358, 348)
# measuring ~262x261px. Cropping tight centered views ensures full-bleed APK & adaptive icons
# where the JST emblem occupies the entire Android adaptive safe zone without looking tiny.
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

LEGACY_SRC="$TMP_DIR/legacy_fullbleed.png"
ADAPTIVE_SRC="$TMP_DIR/adaptive_fg.png"

# Tight crop (310x310 around crest center -> crest fills ~85% of square icon)
convert "$ICON_SRC" -crop 310x310+203+193 +repage PNG32:"$LEGACY_SRC"

# Adaptive foreground crop (412x412 around crest center -> crest fills ~64% of 108dp canvas, matching Android's 66% safe zone edge-to-edge)
convert "$ICON_SRC" -crop 412x412+152+142 +repage PNG32:"$ADAPTIVE_SRC"

mkdir -p public
convert "$LEGACY_SRC" -resize 192x192 PNG32:"public/icon-192.png"
convert "$LEGACY_SRC" -resize 512x512 PNG32:"public/icon-512.png"

declare -A LAUNCHER_SIZES=(
  ["mdpi"]=48
  ["hdpi"]=72
  ["xhdpi"]=96
  ["xxhdpi"]=144
  ["xxxhdpi"]=192
)

declare -A FOREGROUND_SIZES=(
  ["mdpi"]=108
  ["hdpi"]=162
  ["xhdpi"]=216
  ["xxhdpi"]=324
  ["xxxhdpi"]=432
)

for density in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
  dir="$RES_DIR/mipmap-$density"
  lsize="${LAUNCHER_SIZES[$density]}"
  fsize="${FOREGROUND_SIZES[$density]}"
  mkdir -p "$dir"
  convert "$LEGACY_SRC" -resize "${lsize}x${lsize}" PNG32:"$dir/ic_launcher.png"
  convert "$LEGACY_SRC" -resize "${lsize}x${lsize}" PNG32:"$dir/ic_launcher_round.png"
  convert "$ADAPTIVE_SRC" -resize "${fsize}x${fsize}" PNG32:"$dir/ic_launcher_foreground.png"
done

make_splash() {
  local out="$1"
  local w="$2"
  local h="$3"
  local min_dim=$(( w < h ? w : h ))
  local logo_sz=$(( min_dim * 44 / 100 ))
  mkdir -p "$(dirname "$out")"
  convert -size "${w}x${h}" "xc:#050505" \
    \( "$LEGACY_SRC" -resize "${logo_sz}x${logo_sz}" \) \
    -gravity center -composite PNG32:"$out"
}

make_splash "$RES_DIR/drawable/splash.png" 480 480
make_splash "$RES_DIR/drawable-port-mdpi/splash.png" 320 480
make_splash "$RES_DIR/drawable-port-hdpi/splash.png" 480 800
make_splash "$RES_DIR/drawable-port-xhdpi/splash.png" 720 1280
make_splash "$RES_DIR/drawable-port-xxhdpi/splash.png" 960 1600
make_splash "$RES_DIR/drawable-port-xxxhdpi/splash.png" 1280 1920
make_splash "$RES_DIR/drawable-land-mdpi/splash.png" 480 320
make_splash "$RES_DIR/drawable-land-hdpi/splash.png" 800 480
make_splash "$RES_DIR/drawable-land-xhdpi/splash.png" 1280 720
make_splash "$RES_DIR/drawable-land-xxhdpi/splash.png" 1600 960
make_splash "$RES_DIR/drawable-land-xxxhdpi/splash.png" 1920 1280

echo "All PWA and Android launcher/splash PNGs generated cleanly."
