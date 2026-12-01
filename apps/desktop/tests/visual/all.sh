#!/usr/bin/env bash
# One command for every canvas and scene visual check (S4-T22): `pnpm --filter @kine/desktop visual`.
# Usage: bash tests/visual/all.sh [<screen>...]   (from apps/desktop; default: the six canvas and scene screens)
#   static  ?fixture=<screen> vs the reference PNG: full screen and every region in regions/<screen>.txt.
#           GATE: <= 2 %, or the row in baseline.tsv when higher (DL-65). Static runs are unmasked.
#   live    ?fixture=<screen>&source=live: full-screen percent, then the live node boxes (measure-regions.mjs --live)
#           and every region with regions.sh -l -k. RECORDED ONLY (DL-65): printed, never gating.
#           On screens with a tab strip the -m mask from regions/<screen>.masks.txt is applied and printed.
# Known exceptions printed here (not hidden): the Script footer region while S4-T21 is blocked; U29 (scene detail-head.0 and
# dialog-part.0) and U31 (scenes-row.6 not rendered) are listed from the region output, never masked in static runs.
# Port: FIXTURE_PORT (default 5180); a busy port fails. Output: out/visual/. Exit 1 if a static check fails.
set -u
cd "$(dirname "$0")/../.."
PORT="${FIXTURE_PORT:-5180}"; export FIXTURE_PORT="$PORT"
ROOT="$(cd ../.. && pwd)"; H="$ROOT/docs/kine-system-design-handoff"; REF="$H/design/reference/png"
V=tests/visual; BASE="$V/baseline.tsv"; OUT=out/visual
screens=("$@"); [ ${#screens[@]} -eq 0 ] && screens=(canvas-app-view canvas-full-pipeline canvas-node-spec scene-review scene-approve-confirm scene-approved)
mkdir -p "$OUT"
if curl -s -o /dev/null "http://localhost:$PORT/"; then echo "FAIL port $PORT busy (set FIXTURE_PORT)"; exit 1; fi
(exec pnpm fixtures) > "$OUT/fixtures.log" 2>&1 & server=$!
trap 'pkill -P $server 2>/dev/null; kill $server 2>/dev/null; wait $server 2>/dev/null' EXIT
for _ in $(seq 60); do curl -sf "http://localhost:$PORT/?fixture=" > /dev/null && break; sleep 1; done
fail=0
size() { sed -nE "s/.*\`$1\.html\` *\| *([0-9]+)x([0-9]+).*/\1 \2/p" "$H/design/SCREEN-MAP.md" | head -1; }
limit() { awk -F'\t' -v s="$1" -v n="$2" '$1 == s && $2 == n { v = $3 } END { l = 2; if (v + 0 > 2) l = v + 0.05; print l }' "$BASE"; }
shoot() { # <screen> <query> <png> -> percent, or ERR
  local wh; wh=$(size "$1"); [ -z "$wh" ] && { echo "ERR no size"; return; }
  node "$H/scripts/shot.mjs" "http://localhost:$PORT/?fixture=$1$2" "$3" $wh >> "$OUT/shots.log" 2>&1 || { echo "ERR shot"; return; }
  node "$H/scripts/diff.mjs" "$REF/$1.png" "$3" "${3%.png}.diff.png" 100 2>&1 | sed -nE 's/^mismatch ([0-9.]+)%.*/\1/p; s/^(SIZE MISMATCH.*)/ERR \1/p'
}
gate() { # <label> <screen> <region> <percent>
  local l; l=$(limit "$2" "$3")
  if awk "BEGIN{exit !($4 > $l)}"; then echo "FAIL $1 $3: $4 % (limit $l %)"; fail=1; else echo "ok   $1 $3: $4 % (limit $l %)"; fi
}
for s in "${screens[@]}"; do
  p=$(shoot "$s" "" "$OUT/$s.png")
  if [ -z "$p" ] || [ "${p#ERR}" != "$p" ]; then echo "FAIL static $s: ${p:-no result}"; fail=1; continue; fi
  gate static "$s" full "$p"
  if [ -f "$V/regions/$s.txt" ]; then
    bash $V/regions.sh "$REF/$s.png" "$OUT/$s.png" "$s" -f "$V/regions/$s.txt" > "$OUT/$s.regions.log" 2>&1
    while IFS= read -r l; do
      name=$(printf '%s' "$l" | sed -nE "s/^$s ([^:]+):.*/\1/p"); [ -z "$name" ] && continue
      pct=$(printf '%s' "$l" | sed -nE 's/.*mismatch ([0-9.]+)%.*/\1/p')
      if [ -z "$pct" ]; then echo "FAIL static $l"; fail=1; else gate static "$s" "$name" "$pct"; fi
    done < "$OUT/$s.regions.log"
  fi
  # Live-seeded: recorded only.
  [ -f "$V/regions/$s.view.txt" ] || continue
  lp=$(shoot "$s" "&source=live" "$OUT/$s.live.png")
  echo "rec  live $s full: ${lp:-no result} % (recorded, not gated)"
  if node $V/measure-regions.mjs --live "$s" > "$OUT/$s.live.log" 2>&1; then :; else echo "rec  live $s: measure-regions --live reported errors (see $OUT/$s.live.log)"; fi
  args=(-l "$OUT/$s.live.txt")
  [ -f "$V/regions/$s.livemasks.txt" ] && { args+=(-k "$V/regions/$s.livemasks.txt"); echo "rec  live $s masks: $(awk '{print $2}' "$V/regions/$s.livemasks.txt" | sort | uniq -c | tr -s ' ' | tr '\n' ',')"; }
  [ -f "$V/regions/$s.masks.txt" ] && { args+=(-m "$V/regions/$s.masks.txt"); echo "rec  live $s tab-strip mask: $(cat "$V/regions/$s.masks.txt")"; }
  bash $V/regions.sh "$REF/$s.png" "$OUT/$s.live.png" "$s.live" ${args[@]+"${args[@]}"} -f "$V/regions/$s.txt" 2>&1 | sed 's/^/rec  live /'
done
[ $fail = 0 ] && echo "PASS visual" || echo "FAIL visual"
exit $fail
