#!/usr/bin/env bash
# One command for every canvas and scene visual check (S4-T22): `pnpm --filter @kine/desktop visual`.
# Usage: bash tests/visual/all.sh [<screen>...]   (from apps/desktop; default: the six canvas and scene screens)
#   static  ?fixture=<screen> vs the reference PNG: full screen and every region in regions/<screen>.txt.
#           GATE: <= 2 %, or the row in baseline.tsv when higher (DL-65). Static runs are unmasked.
#   live    ?fixture=<screen>&source=live: full-screen percent, then the live node boxes (measure-regions.mjs --live)
#           and every region with regions.sh -l -k. RECORDED ONLY (DL-65): printed, never gating.
#           On screens with a tab strip the -m mask from regions/<screen>.masks.txt is applied and printed.
#   status  statusbar-text.mjs for every file in statusbar/: the live status-bar items equal the reference's. GATE (S5-T09b).
# Exceptions printed at run time: the Script footer region (S4-T21 blocked); U29 (scene screens: `detail-head.0` and `dialog-part.0`
# are printed `U29 exception`, gated by baseline.tsv only for their limits) and the `k-detail.0` / `k-dialog.0` boxes listed in
# the scene full-screen diffs; U31 (`scenes-row.6` printed `not rendered`, the `u31` ghost box printed, not masked).
# S6 screens (S6-T19): the setup, providers and skills screens run static (gated) and live (recorded; the providers screens with the tab-strip mask
#   from regions/<screen>.masks.txt); skills-list-editor prints "blocked (Q20, Q21, Q23)" while its fixture is missing. Status-bar text: every S6 file in statusbar/.
# Port: FIXTURE_PORT (default 5180); a busy port fails. Output: out/visual/. Exit 1 if a static check fails.
set -u
cd "$(dirname "$0")/../.."
PORT="${FIXTURE_PORT:-5180}"; export FIXTURE_PORT="$PORT"
ROOT="$(cd ../.. && pwd)"; H="$ROOT/docs/kine-system-design-handoff"; REF="$H/design/reference/png"
V=tests/visual; BASE="$V/baseline.tsv"; OUT=out/visual
screens=("$@"); [ ${#screens[@]} -eq 0 ] && screens=(canvas-app-view canvas-full-pipeline canvas-node-spec scene-review scene-approve-confirm scene-approved \
  setup-a1-welcome setup-a2-claude-code setup-a3-providers setup-a4-storage setup-a5-ready setup-spec \
  providers-list providers-empty providers-add-dialog providers-skills-spec skills-list-editor)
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
echo "note Script footer region: S4-T21 blocked (exception, see S4-T21)"
is_s6() { case "$1" in setup-*|providers-*|skills-*) return 0 ;; esac; return 1; }
for s in "${screens[@]}"; do
  # S6 skills screens wait on the owner's skills answers (S6-T07/T09/T15-T17 blocked): no fixture exists, so no run.
  [ "$s" = skills-list-editor ] && [ ! -f src/renderer/fixtures/s6/skills-list-editor.tsx ] && { echo "blocked $s (Q20, Q21, Q23): no fixture yet, not run"; continue; }
  p=$(shoot "$s" "" "$OUT/$s.png")
  if [ -z "$p" ] || [ "${p#ERR}" != "$p" ]; then echo "FAIL static $s: ${p:-no result}"; fail=1; continue; fi
  gate static "$s" full "$p"
  case "$s" in scene-review|scene-approve-confirm|scene-approved)
    for m in k-detail.0 k-dialog.0; do
      b=$(awk -v n="$m" '$1 == n { print $2, $3, $4, $5; exit }' "$V/regions/$s.txt")
      [ -n "$b" ] && { [ "$m" = k-dialog.0 ] && [ "$s" != scene-approve-confirm ] && continue; echo "note U29 $s full diff: $m box $b NOT masked (static runs are unmasked, DL-65; plan gap vs the card)"; }
    done ;;
  esac
  if [ -f "$V/regions/$s.livemasks.txt" ]; then
    awk -v s="$s" '$1 == "full" && $2 == "u31" { print "note U31 " s " ghost box (not masked, static runs are unmasked, DL-65): " $3, $4, $5, $6 }' "$V/regions/$s.livemasks.txt"
  fi
  if [ -f "$V/regions/$s.txt" ]; then
    bash $V/regions.sh "$REF/$s.png" "$OUT/$s.png" "$s" -f "$V/regions/$s.txt" > "$OUT/$s.regions.log" 2>&1
    while IFS= read -r l; do
      name=$(printf '%s' "$l" | sed -nE "s/^$s ([^:]+):.*/\1/p"); [ -z "$name" ] && continue
      pct=$(printf '%s' "$l" | sed -nE 's/.*mismatch ([0-9.]+)%.*/\1/p')
      if [ -z "$pct" ]; then echo "FAIL static $l"; fail=1; else
        case "$name" in
          detail-head.0|dialog-part.0) echo "note U29 exception $s $name: $pct %" ;;
        esac
        gate static "$s" "$name" "$pct"
      fi
    done < "$OUT/$s.regions.log"
  fi
  # Live-seeded: recorded only.
  [ -f "$V/regions/$s.view.txt" ] || is_s6 "$s" || continue
  lp=$(shoot "$s" "&source=live" "$OUT/$s.live.png")
  echo "rec  live $s full: ${lp:-no result} % (recorded, not gated)"
  if node $V/measure-regions.mjs --live "$s" > "$OUT/$s.live.log" 2>&1; then :; else echo "rec  live $s: measure-regions --live reported errors (see $OUT/$s.live.log)"; fi
  args=(-l "$OUT/$s.live.txt")
  [ -f "$V/regions/$s.livemasks.txt" ] && { args+=(-k "$V/regions/$s.livemasks.txt"); echo "rec  live $s masks: $(awk '{print $2}' "$V/regions/$s.livemasks.txt" | sort | uniq -c | tr -s ' ' | tr '\n' ',')"; }
  [ -f "$V/regions/$s.masks.txt" ] && { args+=(-m "$V/regions/$s.masks.txt"); echo "rec  live $s tab-strip mask: $(cat "$V/regions/$s.masks.txt")"; }
  rregs=(); while IFS= read -r l; do [ -n "$l" ] && rregs+=("$l"); done < "$V/regions/$s.txt"
  [ "$s" = canvas-full-pipeline ] && rregs+=("body 0 0 0 0")
  bash $V/regions.sh "$REF/$s.png" "$OUT/$s.live.png" "$s.live" ${args[@]+"${args[@]}"} "${rregs[@]}" 2>&1 | sed 's/^/rec  live /' | tee "$OUT/$s.live.regions.log"
  grep -q 'not rendered' "$OUT/$s.live.regions.log" && grep 'scenes-row.6: not rendered' "$OUT/$s.live.regions.log" | sed 's/^rec  live /note U31 /'
  grep -E 'offset mismatch' "$OUT/$s.live.regions.log" > /dev/null && echo "note live $s: body offset mismatch recorded (live nodes do not share one offset; DL-65 records live, see report)"
  grep -E 'framing mismatch' "$OUT/$s.live.regions.log" > /dev/null && { echo "note live $s: framing mismatch recorded (plan gap vs DL-65, see report)"; }
done
# Status-bar text (S5-T09b): the live status bar equals the measured reference items, for every file in statusbar/. GATE.
for f in "$V"/statusbar/*.txt; do
  [ -f "$f" ] || continue
  node $V/statusbar-text.mjs "$(basename "$f" .txt)" || fail=1
done
[ $fail = 0 ] && echo "PASS visual" || echo "FAIL visual"
exit $fail
