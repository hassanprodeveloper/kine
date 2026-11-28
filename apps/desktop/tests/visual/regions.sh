#!/usr/bin/env bash
# Usage: tests/visual/regions.sh <reference.png> <actual.png> <tag> "<name> <x> <y> <w> <h> [<mx>,<my>,<mw>,<mh>...]"...
#        tests/visual/regions.sh <reference.png> <actual.png> <tag> -f tests/visual/regions/<screen>.txt
#        tests/visual/regions.sh <reference.png> <actual.png> <tag> [-m <masks file>] [-l <live file>] (-f <file> | "<region>"...)
# -m <masks file>: every `<name> <x> <y> <w> <h>` line of the file is added as a mask box to every region run
# (live-seeded runs of the screens with a title bar, tab-strip mask, PLAN.final §3 Q19). A full-screen diff is the
# region "full 0 0 <vw> <vh>".
# -l <live file>: out/visual/<screen>.live.txt from `measure-regions.mjs --live <screen>` (live node box, PLAN.final §3).
# A region with a line in it is cut from the reference at its box and from the actual shot at the live box
# (`<name> <x> <y> <w> <h> <dx> <dy> [off]`), with the reference's width and height. The region's own masks move with
# it (shifted by dx dy in the actual crop); the -m masks stay in page coordinates and are also applied at their place
# in the other crop (shifted by -dx -dy in the reference crop, +dx +dy in the actual crop). `<name> not-rendered`
# prints `not rendered` (no crop, no percent, no failure); the flag `off` fails with `off screen` (no crop); a live box
# whose width or height differs from the reference by more than 1 px fails with `size mismatch`. A region without a
# line is cut at the reference box in both images. Without -l nothing changes.
# Crops each region from both images and runs the handoff diff.mjs on it (threshold 2). Optional mask boxes (page
# coordinates, from regions/<screen>.icons.txt) are filled with one flat colour in both crops first; a line in a -f
# file may carry masks the same way. Exit 1 if any region is above 2 %.
set -u
H="$(cd "$(dirname "$0")/../../../.." && pwd)/docs/kine-system-design-handoff/scripts"
ref=$1; act=$2; tag=$3; shift 3; rc=0
regions=(); fixed=""; live=""
while [ "${1:-}" = "-m" ] || [ "${1:-}" = "-l" ]; do
  if [ "$1" = "-m" ]; then
    while read -r _ mx my mw mh || [ -n "${mx:-}" ]; do
      [ -n "${mx:-}" ] && fixed="$fixed $mx,$my,$mw,$mh"
    done < "$2"
  else
    live=$2
  fi
  shift 2
done
if [ "${1:-}" = "-f" ]; then
  while IFS= read -r line || [ -n "$line" ]; do [ -n "$line" ] && regions+=("$line"); done < "$2"
else
  regions=("$@")
fi
# shift_boxes <sign> <dx> <dy> [<box>...]: prints the boxes moved by sign*(dx,dy), each followed by a space.
shift_boxes() {
  local s=$1 dx=$2 dy=$3 m a b c d; shift 3
  for m in "$@"; do
    IFS=, read -r a b c d <<<"$m"
    printf ' %s,%s,%s,%s' "$((a + s * dx))" "$((b + s * dy))" "$c" "$d"
  done
}
mkdir -p out/visual
for r in "${regions[@]}"; do
  read -r n x y w h content <<<"$r"
  content="${content:-}"
  ax=$x; ay=$y; refm="$content$fixed"; actm="$content$fixed"
  # The box lists are space-separated; word splitting is intended.
  # shellcheck disable=SC2086
  if [ -n "$live" ] && [ -f "$live" ]; then
    line=$(awk -v n="$n" '$1 == n { print; exit }' "$live")
    if [ -n "$line" ]; then
      read -r _ lx ly lw lh dx dy flag <<<"$line"
      if [ "$lx" = "not-rendered" ]; then
        printf '%s %s: not rendered\n' "$tag" "$n"
        continue
      fi
      if [ "${flag:-}" = "off" ]; then
        printf '%s %s: off screen\n' "$tag" "$n"; rc=1
        continue
      fi
      if [ "$((lw > w ? lw - w : w - lw))" -gt 1 ] || [ "$((lh > h ? lh - h : h - lh))" -gt 1 ]; then
        printf '%s %s: size mismatch (live %sx%s, reference %sx%s)\n' "$tag" "$n" "$lw" "$lh" "$w" "$h"; rc=1
        continue
      fi
      ax=$lx; ay=$ly
      refm="$content$fixed$(shift_boxes -1 "$dx" "$dy" $fixed)"
      actm="$(shift_boxes 1 "$dx" "$dy" $content)$fixed$(shift_boxes 1 "$dx" "$dy" $fixed)"
    fi
  fi
  # shellcheck disable=SC2086
  node "$(dirname "$0")/crop.mjs" "$ref" "out/visual/$tag-$n.ref.png" "$x" "$y" "$w" "$h" $refm >/dev/null || { rc=1; continue; }
  # shellcheck disable=SC2086
  node "$(dirname "$0")/crop.mjs" "$act" "out/visual/$tag-$n.act.png" "$ax" "$ay" "$w" "$h" $actm >/dev/null || { rc=1; continue; }
  printf '%s %s: ' "$tag" "$n"; node "$H/diff.mjs" "out/visual/$tag-$n.ref.png" "out/visual/$tag-$n.act.png" "out/visual/$tag-$n.diff.png" 2 || rc=1
done
exit $rc
