#!/usr/bin/env bash
# LGPL FFmpeg build for macOS (S3.1). Usage: build-mac.sh <arm64|x86_64> [--no-asm] [--no-vpx]
# Output: ${KINE_FFMPEG_PREFIX:-$KINE_SPIKE_OUT/ffmpeg/darwin-<x64|arm64>} (relocatable: @rpath + @loader_path/../lib)
set -euo pipefail

FFMPEG_VERSION=9.1
FFMPEG_URL="https://ffmpeg.org/releases/ffmpeg-${FFMPEG_VERSION}.tar.xz"
FFMPEG_SHA256=1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433
LIBVPX_VERSION=v1.17.0
LIBVPX_URL="https://github.com/webmproject/libvpx/archive/refs/tags/${LIBVPX_VERSION}.tar.gz"
LIBVPX_SHA256=1020f184046187baa2985dbde38e0691f49c44088bca7a1842b0236c6081dc0a

ARCH="${1:-}"; shift || true
NO_ASM=0; NO_VPX=0
for a in "$@"; do
  case "$a" in
    --no-asm) NO_ASM=1 ;;
    --no-vpx) NO_VPX=1 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done
case "$ARCH" in
  arm64) DIR_ARCH=arm64 ;;
  x86_64) DIR_ARCH=x64 ;;
  *) echo "usage: $0 <arm64|x86_64> [--no-asm] [--no-vpx]" >&2; exit 2 ;;
esac

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
KINE_SPIKE_OUT="${KINE_SPIKE_OUT:-$REPO_ROOT/.spike-out}"
BASE="$KINE_SPIKE_OUT/ffmpeg"
SRC="$BASE/src"
WORK="$BASE/work-$DIR_ARCH"
PREFIX="${KINE_FFMPEG_PREFIX:-$BASE/darwin-$DIR_ARCH}"
VPX_PREFIX="$WORK/vpx-prefix"
JOBS="$(sysctl -n hw.ncpu)"
mkdir -p "$SRC" "$WORK"

sha256_of() { shasum -a 256 "$1" | awk '{print $1}'; }
fetch() { # url file sha
  local url="$1" file="$SRC/$2" sha="$3"
  [ -f "$file" ] || curl -fsSL -o "$file" "$url"
  [ "$(sha256_of "$file")" = "$sha" ] || { echo "SHA-256 mismatch for $file" >&2; exit 1; }
}
fetch "$FFMPEG_URL" "ffmpeg-${FFMPEG_VERSION}.tar.xz" "$FFMPEG_SHA256"
# NOTE: the .asc signature is not verified by this script (gpg not available locally).

if [ "$NO_VPX" = 0 ] && ! command -v pkg-config >/dev/null 2>&1; then
  echo "pkg-config not found: FFmpeg cannot detect libvpx; building with --no-vpx" >&2
  NO_VPX=1
fi
if [ "$NO_ASM" = 0 ] && [ "$ARCH" = x86_64 ] && ! command -v nasm >/dev/null 2>&1; then
  echo "nasm not found: using --disable-x86asm" >&2
  NO_ASM=1
fi

START=$(date +%s)
CONF_EXTRA=()
if [ "$NO_VPX" = 0 ]; then
  fetch "$LIBVPX_URL" "libvpx-${LIBVPX_VERSION}.tar.gz" "$LIBVPX_SHA256"
  rm -rf "$WORK/libvpx"; mkdir -p "$WORK/libvpx"
  tar -xzf "$SRC/libvpx-${LIBVPX_VERSION}.tar.gz" -C "$WORK/libvpx" --strip-components=1
  # UNVERIFIED: libvpx --target names (*-darwin20-gcc) are not from a fetched source; confirm with ./configure --help on first CI run
  VPX_TARGET=$([ "$ARCH" = arm64 ] && echo arm64-darwin20-gcc || echo x86_64-darwin20-gcc)
  ( cd "$WORK/libvpx" && ./configure --prefix="$VPX_PREFIX" --target="$VPX_TARGET" \
      --enable-vp9 --enable-pic --disable-examples --disable-tools --disable-docs --disable-unit-tests \
      --enable-static --disable-shared && make -j"$JOBS" && make install )
  export PKG_CONFIG_PATH="$VPX_PREFIX/lib/pkgconfig"
  CONF_EXTRA+=(--enable-libvpx)
fi
[ "$NO_ASM" = 1 ] && [ "$ARCH" = x86_64 ] && CONF_EXTRA+=(--disable-x86asm)

rm -rf "$WORK/ffmpeg"; mkdir -p "$WORK/ffmpeg"
tar -xJf "$SRC/ffmpeg-${FFMPEG_VERSION}.tar.xz" -C "$WORK/ffmpeg" --strip-components=1
rm -rf "$PREFIX"
CONFIGURE=(./configure --prefix="$PREFIX" --arch="$ARCH" --cc="clang -arch $ARCH"
  --enable-shared --disable-static --enable-videotoolbox --disable-doc --disable-debug
  --install-name-dir=@rpath --extra-ldexeflags=-Wl,-rpath,@loader_path/../lib
  "${CONF_EXTRA[@]}")
( cd "$WORK/ffmpeg" && "${CONFIGURE[@]}" && make -j"$JOBS" && make install )
END=$(date +%s)

FF="$PREFIX/bin/ffmpeg"
"$FF" -hide_banner -buildconf > "$PREFIX/buildconf.txt"
"$FF" -hide_banner -encoders > "$PREFIX/encoders.txt"
"$FF" -hide_banner -L > "$PREFIX/LICENSE.ffmpeg.txt"
{
  echo "FFmpeg ${FFMPEG_VERSION}: ${FFMPEG_URL}"
  echo "sha256: ${FFMPEG_SHA256}"
  [ "$NO_VPX" = 0 ] && { echo "libvpx ${LIBVPX_VERSION}: ${LIBVPX_URL}"; echo "sha256: ${LIBVPX_SHA256}"; }
  echo "configure: ${CONFIGURE[*]}"
  echo "build seconds: $((END-START))"
} > "$PREFIX/SOURCE.txt"
echo "Built $FF in $((END-START))s"
