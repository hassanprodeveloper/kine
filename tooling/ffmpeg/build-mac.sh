#!/usr/bin/env bash
# LGPL FFmpeg build for macOS (S3.1). Usage: build-mac.sh <arm64|x86_64> [--no-asm] [--no-vpx]
# Output: ${KINE_FFMPEG_PREFIX:-$KINE_SPIKE_OUT/ffmpeg/darwin-<x64|arm64>} (relocatable: @rpath + @loader_path/../lib)
set -euo pipefail

# Relocatability check (Q-1-68): every Mach-O in bin/ and lib/ may link only @rpath/@loader_path/@executable_path,
# /usr/lib and /System. Anything else (Homebrew /usr/local/opt, /opt/homebrew, X11) fails the build.
# Usage: build-mac.sh --check <prefix>
check_relocatable() {
  local prefix="$1" bad=0 checked=0 f line out
  [ -x "$prefix/bin/ffmpeg" ] || { echo "NOT CHECKED: $prefix/bin/ffmpeg is missing (wrong prefix?)" >&2; return 1; }
  for f in "$prefix"/bin/* "$prefix"/lib/*.dylib; do
    [ -f "$f" ] && [ ! -L "$f" ] || continue
    file "$f" | grep -q 'Mach-O' || continue
    out="$(otool -L "$f")" || { echo "otool failed on $f" >&2; return 1; }
    checked=$((checked + 1))
    while IFS= read -r line; do
      case "$line" in
        @rpath/*|@loader_path/*|@executable_path/*|/usr/lib/*|/System/*) ;;
        *) echo "NOT RELOCATABLE: $f links $line" >&2; bad=1 ;;
      esac
    done < <(printf '%s\n' "$out" | tail -n +2 | awk '{print $1}')
  done
  [ "$checked" -gt 0 ] || { echo "NOT CHECKED: no Mach-O files found under $prefix/bin or $prefix/lib" >&2; return 1; }
  [ "$bad" = 0 ] || return 1
  echo "relocatable: $checked Mach-O files under $prefix/bin and $prefix/lib link only @rpath/@loader_path, /usr/lib, /System"
}
if [ "${1:-}" = "--check" ]; then check_relocatable "${2:?usage: $0 --check <prefix>}"; exit $?; fi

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
# libvpx's x86 configure needs nasm/yasm too; without one, build without VP9 (macOS proxies use VideoToolbox H.264, Q-1-104).
if [ "$NO_VPX" = 0 ] && [ "$NO_ASM" = 1 ] && [ "$ARCH" = x86_64 ] && ! command -v yasm >/dev/null 2>&1 && ! command -v nasm >/dev/null 2>&1; then
  echo "no nasm/yasm: libvpx cannot build for x86_64; building with --no-vpx" >&2
  NO_VPX=1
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
# Q-1-68: the CI runner has Homebrew libxcb/X11/xz installed and `configure` autodetects them, which makes the
# bundle non-relocatable. `./configure --help` of the pinned FFmpeg 9.1 source says:
#   --disable-autodetect     disable automatically detected external libraries [no]
# so autodetection is turned off first, then the libraries we need (all in /usr/lib or /System) are enabled again:
# zlib (libz in /usr/lib) and the VideoToolbox system framework (the proxy/export encoder; AudioToolbox is not
# needed, the native `aac` encoder is used, Q-1-97 (6)). iconv is left off: `--enable-iconv` after `--disable-autodetect` failed to link on macOS
# (undefined _iconv_open, no -liconv), and Kine needs no subtitle charset conversion. Explicit --enable-<lib> after --disable-autodetect is the documented pairing.
CONFIGURE=(./configure --prefix="$PREFIX" --arch="$ARCH" --cc="clang -arch $ARCH"
  --enable-shared --disable-static --disable-autodetect --enable-zlib
  --enable-videotoolbox --disable-doc --disable-debug
  --install-name-dir=@rpath --extra-ldexeflags=-Wl,-rpath,@loader_path/../lib
  "${CONF_EXTRA[@]}")
( cd "$WORK/ffmpeg" && "${CONFIGURE[@]}" && make -j"$JOBS" && make install )
END=$(date +%s)

check_relocatable "$PREFIX"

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
