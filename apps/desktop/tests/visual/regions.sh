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
# line is cut at the reference box in both images. Without -l nothing changes. A -l file that does not exist exits 2
# and names the path (no silent fallback to reference-box crops).
# Framed screens (PLAN.final §3 rule 7, S2-T10e) add three line forms: `<name> hidden <x> <y> <w> <h> <dx> <dy> [framing]`
# prints `hidden` (no crop, no percent); a line with the flag `framing` prints `framing mismatch` and fails (no crop);
# `<name> <x> <y> <w> <h> <dx> <dy> vis <vx> <vy> <vw> <vh> <rx> <ry> <rw> <rh> [off] [framing]` is a partly shown node, cut
# at the visible part V_ref in the reference and V_live in the actual shot (sizes more than 1 px apart: `size mismatch`).
# Every `overmask <x> <y> <w> <h>` line of the file is masked in both crops of a partial region, at its own place and
# shifted like a -m box.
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
if [ -n "$live" ] && [ ! -f "$live" ]; then
  printf 'regions.sh: live file not found: %s\n' "$live" >&2
  exit 2
fi
overmasks=""
if [ -n "$live" ]; then
  while read -r k ox oy ow oh || [ -n "${k:-}" ]; do
    [ "${k:-}" = "overmask" ] && overmasks="$overmasks $ox,$oy,$ow,$oh"
  done < "$live"
fi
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
  rw=$w; rh=$h
  # The box lists are space-separated; word splitting is intended.
  # shellcheck disable=SC2086
  if [ -n "$live" ]; then
    line=$(awk -v n="$n" '$1 == n { print; exit }' "$live")
    if [ -n "$line" ]; then
      read -r -a tok <<<"$line"
      if [ "${tok[1]}" = "not-rendered" ]; then
        printf '%s %s: not rendered\n' "$tag" "$n"
        continue
      fi
      kind=full; o=1
      if [ "${tok[1]}" = "hidden" ]; then kind=hidden; o=2; fi
      lx=${tok[$o]}; ly=${tok[$((o + 1))]}; lw=${tok[$((o + 2))]}; lh=${tok[$((o + 3))]}; dx=${tok[$((o + 4))]}; dy=${tok[$((o + 5))]}
      flags=" ${tok[*]:$((o + 6))} "
      vx=""
      if [ "${tok[$((o + 6))]:-}" = "vis" ]; then
        kind=partial
        vx=${tok[$((o + 7))]}; vy=${tok[$((o + 8))]}; vw=${tok[$((o + 9))]}; vh=${tok[$((o + 10))]}
        rx=${tok[$((o + 11))]}; ry=${tok[$((o + 12))]}; rw=${tok[$((o + 13))]}; rh=${tok[$((o + 14))]}
        flags=" ${tok[*]:$((o + 15))} "
      fi
      if [[ "$flags" == *" framing "* ]]; then
        printf '%s %s: framing mismatch (live offset %s %s)\n' "$tag" "$n" "$dx" "$dy"; rc=1
        continue
      fi
      if [ "$kind" = hidden ]; then
        printf '%s %s: hidden\n' "$tag" "$n"
        continue
      fi
      if [[ "$flags" == *" off "* ]]; then
        printf '%s %s: off screen\n' "$tag" "$n"; rc=1
        continue
      fi
      if [ "$kind" = partial ]; then
        if [ "$((vw > rw ? vw - rw : rw - vw))" -gt 1 ] || [ "$((vh > rh ? vh - rh : rh - vh))" -gt 1 ]; then
          printf '%s %s: size mismatch (live %sx%s, reference %sx%s)\n' "$tag" "$n" "$vw" "$vh" "$rw" "$rh"; rc=1
          continue
        fi
        x=$rx; y=$ry; ax=$vx; ay=$vy
        refm="$content$fixed$overmasks$(shift_boxes -1 "$dx" "$dy" $fixed $overmasks)"
        actm="$(shift_boxes 1 "$dx" "$dy" $content)$fixed$overmasks$(shift_boxes 1 "$dx" "$dy" $fixed $overmasks)"
      else
        if [ "$((lw > w ? lw - w : w - lw))" -gt 1 ] || [ "$((lh > h ? lh - h : h - lh))" -gt 1 ]; then
          printf '%s %s: size mismatch (live %sx%s, reference %sx%s)\n' "$tag" "$n" "$lw" "$lh" "$w" "$h"; rc=1
          continue
        fi
        ax=$lx; ay=$ly
        refm="$content$fixed$(shift_boxes -1 "$dx" "$dy" $fixed)"
        actm="$(shift_boxes 1 "$dx" "$dy" $content)$fixed$(shift_boxes 1 "$dx" "$dy" $fixed)"
      fi
    fi
  fi
  # shellcheck disable=SC2086
  node "$(dirname "$0")/crop.mjs" "$ref" "out/visual/$tag-$n.ref.png" "$x" "$y" "$rw" "$rh" $refm >/dev/null || { rc=1; continue; }
  # shellcheck disable=SC2086
  node "$(dirname "$0")/crop.mjs" "$act" "out/visual/$tag-$n.act.png" "$ax" "$ay" "$rw" "$rh" $actm >/dev/null || { rc=1; continue; }
  printf '%s %s: ' "$tag" "$n"; node "$H/diff.mjs" "out/visual/$tag-$n.ref.png" "out/visual/$tag-$n.act.png" "out/visual/$tag-$n.diff.png" 2 || rc=1
done
exit $rc
