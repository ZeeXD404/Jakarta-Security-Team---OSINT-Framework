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

mkdir -p public
convert "$ICON_SRC" -resize 192x192 PNG32:"public/icon-192.png"
convert "$ICON_SRC" -resize 512x512 PNG32:"public/icon-512.png"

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
  fg_inner=$(( fsize * 66 / 100 ))
  mkdir -p "$dir"
  convert "$ICON_SRC" -resize "${lsize}x${lsize}" PNG32:"$dir/ic_launcher.png"
  convert "$ICON_SRC" -resize "${lsize}x${lsize}" PNG32:"$dir/ic_launcher_round.png"
  convert -size "${fsize}x${fsize}" xc:none \
    \( "$ICON_SRC" -resize "${fg_inner}x${fg_inner}" \) \
    -gravity center -composite PNG32:"$dir/ic_launcher_foreground.png"
done

make_splash() {
  local out="$1"
  local w="$2"
  local h="$3"
  local min_dim=$(( w < h ? w : h ))
  local logo_sz=$(( min_dim * 40 / 100 ))
  mkdir -p "$(dirname "$out")"
  convert -size "${w}x${h}" "xc:#0a0a0a" \
    \( "$ICON_SRC" -resize "${logo_sz}x${logo_sz}" \) \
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
