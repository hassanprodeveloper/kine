#!/usr/bin/env bash
# Usage: tests/visual/regions.sh <reference.png> <actual.png> <tag> "<name> <x> <y> <w> <h>"...
# Crops each region from both images and runs the handoff diff.mjs on it (threshold 2).
set -u
H="$(cd "$(dirname "$0")/../../../.." && pwd)/docs/kine-system-design-handoff/scripts"
ref=$1; act=$2; tag=$3; shift 3; rc=0
mkdir -p out/visual
for r in "$@"; do
  read -r n x y w h <<<"$r"
  node "$(dirname "$0")/crop.mjs" "$ref" "out/visual/$tag-$n.ref.png" "$x" "$y" "$w" "$h" >/dev/null
  node "$(dirname "$0")/crop.mjs" "$act" "out/visual/$tag-$n.act.png" "$x" "$y" "$w" "$h" >/dev/null
  printf '%s %s: ' "$tag" "$n"; node "$H/diff.mjs" "out/visual/$tag-$n.ref.png" "out/visual/$tag-$n.act.png" "out/visual/$tag-$n.diff.png" 2 || rc=1
done
exit $rc
