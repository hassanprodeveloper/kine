#!/usr/bin/env bash
# Usage: check-lgpl.sh <path-to-ffmpeg>. Fails on gpl/nonfree; lists required encoders.
set -euo pipefail
FF="${1:?usage: check-lgpl.sh <ffmpeg>}"
conf="$("$FF" -hide_banner -buildconf)"
if printf '%s\n' "$conf" | grep -Eq -- '--enable-(gpl|nonfree)'; then
  echo "FAIL: buildconf contains gpl/nonfree:" >&2
  printf '%s\n' "$conf" | grep -E -- '--enable-(gpl|nonfree)' >&2
  exit 1
fi
if printf '%s\n' "$conf" | grep -q -- "--enable-version3"; then echo "WARN: --enable-version3 present (LGPLv3)" >&2; fi
lic="$("$FF" -hide_banner -L)"
printf '%s\n' "$lic" | head -3
printf '%s\n' "$lic" | grep -qi 'GNU Lesser General Public' || { echo "FAIL: -L does not say LGPL" >&2; exit 1; }
printf '%s\n' "$lic" | grep -qi 'GNU General Public' && ! printf '%s\n' "$lic" | grep -qi 'Lesser' && { echo "FAIL: GPL license" >&2; exit 1; }
enc="$("$FF" -hide_banner -encoders)"
miss=0
for e in prores_ks h264_videotoolbox hevc_videotoolbox aac libvpx-vp9; do
  if printf '%s\n' "$enc" | awk '{print $2}' | grep -qx "$e"; then echo "encoder present: $e"
  elif [ "$e" = libvpx-vp9 ]; then echo "encoder absent (optional): $e"
  else echo "encoder MISSING: $e" >&2; miss=1; fi
done
[ "$miss" = 0 ] || exit 1
echo "LGPL check PASS"
