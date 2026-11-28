#!/usr/bin/env bash
# Usage: tests/visual/regions.sh <reference.png> <actual.png> <tag> "<name> <x> <y> <w> <h> [<mx>,<my>,<mw>,<mh>...]"...
#        tests/visual/regions.sh <reference.png> <actual.png> <tag> -f tests/visual/regions/<screen>.txt
#        tests/visual/regions.sh <reference.png> <actual.png> <tag> -m tests/visual/regions/<screen>.masks.txt (-f <file> | "<region>"...)
# -m <masks file>: every `<name> <x> <y> <w> <h>` line of the file is added as a mask box to every region run
# (live-seeded runs of the screens with a title bar, tab-strip mask, PLAN.final §3 Q19). A full-screen diff is the
# region "full 0 0 <vw> <vh>".
# Crops each region from both images and runs the handoff diff.mjs on it (threshold 2). Optional mask boxes (page
# coordinates, from regions/<screen>.icons.txt) are filled with one flat colour in both crops first; a line in a -f
# file may carry masks the same way. Exit 1 if any region is above 2 %.
set -u
H="$(cd "$(dirname "$0")/../../../.." && pwd)/docs/kine-system-design-handoff/scripts"
ref=$1; act=$2; tag=$3; shift 3; rc=0
regions=(); maskbox=""
if [ "${1:-}" = "-m" ]; then
  while read -r _ mx my mw mh || [ -n "${mx:-}" ]; do
    [ -n "${mx:-}" ] && maskbox="$maskbox $mx,$my,$mw,$mh"
  done < "$2"
  shift 2
fi
if [ "${1:-}" = "-f" ]; then
  while IFS= read -r line || [ -n "$line" ]; do [ -n "$line" ] && regions+=("$line"); done < "$2"
else
  regions=("$@")
fi
if [ -n "$maskbox" ]; then
  for i in "${!regions[@]}"; do regions[i]="${regions[i]}$maskbox"; done
fi
mkdir -p out/visual
for r in "${regions[@]}"; do
  read -r n x y w h masks <<<"$r"
  # masks is a space-separated list of boxes; word splitting is intended.
  # shellcheck disable=SC2086
  node "$(dirname "$0")/crop.mjs" "$ref" "out/visual/$tag-$n.ref.png" "$x" "$y" "$w" "$h" ${masks:-} >/dev/null || { rc=1; continue; }
  # shellcheck disable=SC2086
  node "$(dirname "$0")/crop.mjs" "$act" "out/visual/$tag-$n.act.png" "$x" "$y" "$w" "$h" ${masks:-} >/dev/null || { rc=1; continue; }
  printf '%s %s: ' "$tag" "$n"; node "$H/diff.mjs" "out/visual/$tag-$n.ref.png" "out/visual/$tag-$n.act.png" "out/visual/$tag-$n.diff.png" 2 || rc=1
done
exit $rc
