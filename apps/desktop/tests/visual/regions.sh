#!/usr/bin/env bash
# Usage: tests/visual/regions.sh <reference.png> <actual.png> <tag> "<name> <x> <y> <w> <h> [<mx>,<my>,<mw>,<mh>...]"...
#        tests/visual/regions.sh <reference.png> <actual.png> <tag> -f tests/visual/regions/<screen>.txt
# Crops each region from both images and runs the handoff diff.mjs on it (threshold 2). Optional mask boxes (page
# coordinates, from regions/<screen>.icons.txt) are filled with one flat colour in both crops first; a line in a -f
# file may carry masks the same way. Exit 1 if any region is above 2 %.
set -u
H="$(cd "$(dirname "$0")/../../../.." && pwd)/docs/kine-system-design-handoff/scripts"
ref=$1; act=$2; tag=$3; shift 3; rc=0
regions=()
if [ "${1:-}" = "-f" ]; then
  while IFS= read -r line || [ -n "$line" ]; do [ -n "$line" ] && regions+=("$line"); done < "$2"
else
  regions=("$@")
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
