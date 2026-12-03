#!/usr/bin/env bash
# Lays out an ffmpeg bundle in apps/desktop/resources/ffmpeg/<platform-arch>/ (Q-1-41, P10-m). Not committed (gitignored).
# Usage: provision.sh <darwin-arm64|darwin-x64|win32-x64>
# Source, first match wins:
#   1. KINE_FFMPEG_DIR   a local bundle dir with bin/ (+ lib/ on mac), e.g. .spike-out/ffmpeg/darwin-x64
#   2. darwin-*          tooling/ffmpeg/build-mac.sh (mac CI, cached by the workflow)
#   3. win32-x64         the pinned BtbN dated autobuild below, SHA-256 verified (Q-1-11, Q-1-69)
# Result: <dest>/bin/{ffmpeg,ffprobe}[.exe] (+ <dest>/lib/*.dylib on mac; DLLs sit in bin/ on Windows),
# LICENSE.ffmpeg.txt, SOURCE.txt, buildconf.txt beside bin/.
set -euo pipefail

PLATFORM="${1:-}"
case "$PLATFORM" in
  darwin-arm64) ARCH=arm64 ;;
  darwin-x64) ARCH=x86_64 ;;
  win32-x64) ARCH= ;;
  *) echo "usage: $0 <darwin-arm64|darwin-x64|win32-x64>" >&2; exit 2 ;;
esac

# Q-1-69 (docs/research/2026-11-28/Q-1-69.md): BtbN dated autobuild, kept 14 days (re-pin to the month-end build before 1.35, PL-19).
BTBN_TAG=autobuild-2026-11-27-12-42
BTBN_ASSET=ffmpeg-n9.0.2-982-g836df4e858-win64-lgpl-shared-9.0.zip
BTBN_URL="https://github.com/BtbN/FFmpeg-Builds/releases/download/${BTBN_TAG}/${BTBN_ASSET}"
BTBN_SHA256=ab4b0718084667b20f8f83b6c32e3f5d5c1b14274fffdb3b24da0eb62a7b1460

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$HERE/../.." && pwd)"
DEST="$REPO_ROOT/apps/desktop/resources/ffmpeg/$PLATFORM"
EXE=; [ "${PLATFORM%%-*}" = win32 ] && EXE=.exe

sha256_of() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'; else shasum -a 256 "$1" | awk '{print $1}'; fi; }
skip() { echo "provision: SKIPPED $PLATFORM: $*" >&2; exit 0; }

# Copies the runtime parts of a bundle dir (never include/, share/, pkgconfig).
lay_out() {
  local from="$1"
  [ -f "$from/bin/ffmpeg$EXE" ] && [ -f "$from/bin/ffprobe$EXE" ] || { echo "provision: $from/bin lacks ffmpeg$EXE/ffprobe$EXE (wrong platform for $PLATFORM?)" >&2; exit 1; }
  if [ -z "$EXE" ] && [ -f "$from/bin/ffmpeg.exe" ]; then echo "provision: $from is a Windows bundle, not $PLATFORM" >&2; exit 1; fi
  if [ "${PLATFORM%%-*}" = darwin ] && command -v file >/dev/null 2>&1; then
    local want="${ARCH}"
    file "$from/bin/ffmpeg" | grep -q "Mach-O" || { echo "provision: $from/bin/ffmpeg is not a Mach-O binary ($PLATFORM)" >&2; exit 1; }
    file "$from/bin/ffmpeg" | grep -q "$want" || { echo "provision: $from/bin/ffmpeg is not $want ($PLATFORM)" >&2; exit 1; }
  fi
  rm -rf "$DEST"; mkdir -p "$DEST/bin"
  cp -R "$from/bin/." "$DEST/bin/"
  [ -d "$from/lib" ] && [ "${PLATFORM%%-*}" = darwin ] && { mkdir -p "$DEST/lib"; cp -R "$from/lib/"*.dylib "$DEST/lib/"; }
  for f in LICENSE.ffmpeg.txt SOURCE.txt buildconf.txt; do [ -f "$from/$f" ] && cp "$from/$f" "$DEST/$f"; done
  return 0
}

if [ -n "${KINE_FFMPEG_DIR:-}" ]; then
  [ -d "$KINE_FFMPEG_DIR" ] || { echo "provision: KINE_FFMPEG_DIR=$KINE_FFMPEG_DIR is not a directory" >&2; exit 1; }
  lay_out "$KINE_FFMPEG_DIR"
  echo "local bundle copied from KINE_FFMPEG_DIR=$KINE_FFMPEG_DIR" >> "$DEST/SOURCE.txt"
elif [ "${PLATFORM%%-*}" = darwin ]; then
  [ "$(uname -s)" = Darwin ] || skip "needs macOS to build (set KINE_FFMPEG_DIR to use a prebuilt bundle)"
  BUILD_PREFIX="${KINE_FFMPEG_PREFIX:-$REPO_ROOT/.spike-out/ffmpeg/$PLATFORM}"
  KINE_FFMPEG_PREFIX="$BUILD_PREFIX" bash "$HERE/build-mac.sh" "$ARCH"
  lay_out "$BUILD_PREFIX"
else
  command -v unzip >/dev/null 2>&1 || { echo "provision: unzip not found" >&2; exit 1; }
  WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
  curl -fsSL -o "$WORK/ffmpeg.zip" "$BTBN_URL"
  [ "$(sha256_of "$WORK/ffmpeg.zip")" = "$BTBN_SHA256" ] || { echo "provision: SHA-256 mismatch for $BTBN_ASSET" >&2; exit 1; }
  unzip -q "$WORK/ffmpeg.zip" -d "$WORK/x"
  FOUND="$(find "$WORK/x" -path '*/bin/ffmpeg.exe' | head -1)"
  [ -n "$FOUND" ] || { echo "provision: no bin/ffmpeg.exe inside $BTBN_ASSET" >&2; exit 1; }
  ROOT="$(dirname "$(dirname "$FOUND")")"
  [ -d "$ROOT/bin" ] || { echo "provision: no bin/ffmpeg.exe inside $BTBN_ASSET" >&2; exit 1; }
  lay_out "$ROOT"
  [ -f "$ROOT/LICENSE.txt" ] && cp "$ROOT/LICENSE.txt" "$DEST/LICENSE.ffmpeg.txt"
  { echo "BtbN FFmpeg-Builds ${BTBN_TAG}: ${BTBN_URL}"; echo "sha256: ${BTBN_SHA256}"; } > "$DEST/SOURCE.txt"
  if "$DEST/bin/ffmpeg.exe" -hide_banner -buildconf > "$DEST/buildconf.txt" 2>/dev/null; then :; else rm -f "$DEST/buildconf.txt"; echo "provision: buildconf.txt not written (cannot run ffmpeg.exe on this host)" >&2; fi
fi

[ "${PLATFORM%%-*}" = darwin ] && bash "$HERE/build-mac.sh" --check "$DEST"
echo "provisioned $DEST"
find "$DEST" -maxdepth 2 | sort | head -40
