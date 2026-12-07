#!/usr/bin/env bash
# Task gate (DL-65): one command, quiet output, full logs on disk.
#
# Usage: bash scripts/task-gate.sh <task-id> [--static <screen>]... [--live <screen>]... [--record] [--no-verify] [--no-behavior]
#
#   verify     pnpm verify (lint incl. design lints, typecheck, unit tests, build, guards)      gate
#   behavior   apps/desktop/tests/behavior/<ID>-*.spec.ts for every ID on the card's "- IDs:" line
#              (app-launching specs are left out by the behavior config)                        gate
#   --static   ?fixture=<screen> vs the reference PNG, plus every region in regions/<screen>.txt   gate
#              limit: 2 %, or the screen's/region's row in apps/desktop/tests/visual/baseline.tsv when higher
#              (a value above 2 % may not get worse; the task that names it brings it down)
#   --live     ?fixture=<screen>&source=live vs the reference PNG                               recorded only
#   --record   after the static run, add missing baseline.tsv rows and lower rows that improved
#              (never raises a row; the diff of baseline.tsv is reviewed like code)
#
# Port: the fixtures server and the behavior run use FIXTURE_PORT (default 5180). The gate starts its own
# server and refuses a busy port (FAIL screens port <p> busy); set a free FIXTURE_PORT when gates run in parallel.
# Prints one line per check; logs, shots and diffs go to out/gate/<task-id>/. Exit 1 if a gate fails.
# Builders run it before committing; the parent re-runs it on the task branch instead of a model re-running checks.
set -u
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
PORT="${FIXTURE_PORT:-5180}"; export FIXTURE_PORT="$PORT"
id="${1:-}"; [ -z "$id" ] && { sed -n 2,16p "$0"; exit 2; }; shift
H="$root/docs/kine-system-design-handoff"; REF="$H/design/reference/png"; DESK="$root/apps/desktop"
out="$root/out/gate/$id"; mkdir -p "$out"; find "$out" -mindepth 1 -type f ! -name '*.png' -delete  # keep the card's shots across gate runs
statics=(); lives=(); do_verify=1; do_behavior=1; record=0
while [ $# -gt 0 ]; do
  case "$1" in
    --static) statics+=("$2"); shift 2 ;;
    --live) lives+=("$2"); shift 2 ;;
    --record) record=1; shift ;;
    --no-verify) do_verify=0; shift ;;
    --no-behavior) do_behavior=0; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
fail=0
line() { printf '%-5s %-9s %s\n' "$1" "$2" "$3" | tee -a "$out/summary.txt"; }
excerpt() { grep -E -i "$2" "$1" | grep -v -i 'warning' | head -n 12 | sed 's/^/        /'; }

# Cap vitest workers per gate so concurrent gates share the CPU (vitest reads VITEST_MAX_WORKERS).
export VITEST_MAX_WORKERS="${KINE_GATE_MAX_WORKERS:-4}"

# 1. pnpm verify
if [ $do_verify = 1 ]; then
  if pnpm verify > "$out/verify.log" 2>&1; then line ok verify "pnpm verify"
  else line FAIL verify "pnpm verify (log: out/gate/$id/verify.log)"; excerpt "$out/verify.log" 'error|✗|fail|×'; fail=1; fi
fi

# 2. behavior specs for the card's IDs
card="${PLAN_DIR:-docs/redesign}/tasks/$id.md"
[ -f "$card" ] || card=$(ls docs/*/tasks/"$id".md 2>/dev/null | head -1)
if [ $do_behavior = 1 ]; then
  ids=""; [ -f "$card" ] && ids=$(sed -nE 's/^- IDs: *//p' "$card" | head -1 | grep -oE '\b[A-Z][A-Z0-9]*[0-9]+[a-z]?\b' | sort -u)
  specs=(); for i in $ids; do for f in "$DESK"/tests/behavior/"$i"-*.spec.ts; do [ -f "$f" ] && specs+=("tests/behavior/$(basename "$f")"); done; done
  if [ ${#specs[@]} -eq 0 ]; then line skip behavior "no spec file for the card's IDs ($(echo ${ids:-none}))"
  elif (cd "$DESK" && pnpm behavior "${specs[@]}") > "$out/behavior.log" 2>&1; then
    line ok behavior "$(grep -oE '[0-9]+ passed' "$out/behavior.log" | tail -1) (${#specs[@]} files)"
  else line FAIL behavior "$(grep -oE '[0-9]+ (failed|passed)' "$out/behavior.log" | tr '\n' ' ')(log: out/gate/$id/behavior.log)"
    grep -E '^\s+[0-9]+\) ' "$out/behavior.log" | head -n 10 | sed 's/^/        /'; fail=1; fi
fi

# 3. screens
BASE="$DESK/tests/visual/baseline.tsv"; [ -f "$BASE" ] || printf 'screen\tregion\tpercent\n' > "$BASE"
measured="$out/measured.tsv"; : > "$measured"
limit() { awk -F'\t' -v s="$1" -v n="$2" '$1 == s && $2 == n { v = $3 } END { l = 2; if (v + 0 > 2) l = v + 0.05; print l }' "$BASE"; }
check() { # <screen> <region> <percent>; prints nothing when within the limit
  printf '%s\t%s\t%s\n' "$1" "$2" "$3" >> "$measured"
  local l; l=$(limit "$1" "$2"); awk "BEGIN{exit !($3 > $l)}" && echo "$1 $2: $3 % (limit $l %)"
}
if [ $((${#statics[@]} + ${#lives[@]})) -gt 0 ]; then
  size() { sed -nE "s/.*\`$1\.html\` *\| *([0-9]+)x([0-9]+).*/\1 \2/p" "$H/design/SCREEN-MAP.md" | head -1; }
  server=""
  # one screens phase at a time across every worktree: parallel rows shooting at once loaded the machine
  # (load > 100) and caused blank or half-loaded shots. Builders still run in parallel; only shots queue.
  # A lock older than 30 min is stale (its gate died) and is taken over.
  gc="$(git -C "$root" rev-parse --path-format=absolute --git-common-dir)"
  # three screen phases may run at once (16 cores); a slot older than 30 min is stale (its gate died)
  slock=""
  while [ -z "$slock" ]; do
    for n in 1 2 3; do
      c="$gc/kine-screens.lock.$n"
      if mkdir "$c" 2>/dev/null; then slock="$c"; break; fi
      [ -n "$(find "$c" -maxdepth 0 -mmin +30 2>/dev/null)" ] && rmdir "$c" 2>/dev/null
    done
    [ -z "$slock" ] && sleep 5
  done
  # a fixtures server this worktree's builder left running on our port is ours to stop
  for pid in $(lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null); do
    case "$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')" in "$root"/*|"$root") kill "$pid" 2>/dev/null; sleep 1;; esac
  done
  if curl -s -o /dev/null "http://localhost:$PORT/"; then line FAIL screens "port $PORT busy (set FIXTURE_PORT)"; rmdir "$slock"; exit 1; fi
  (cd "$DESK" && exec pnpm fixtures) > "$out/fixtures.log" 2>&1 & server=$!
  for _ in $(seq 60); do curl -sf "http://localhost:$PORT/?fixture=" > /dev/null && break; sleep 1; done
  trap 'if [ -n "$server" ]; then pkill -P $server 2>/dev/null; kill $server 2>/dev/null; wait $server 2>/dev/null; fi; rmdir "$slock" 2>/dev/null' EXIT
  shoot() { # <screen> <query> <png> -> prints the mismatch percent, or ERR <reason>
    local wh; wh=$(size "$1"); [ -z "$wh" ] && { echo "ERR no SCREEN-MAP size"; return; }
    node "$root/scripts/shot-stable.mjs" "http://localhost:$PORT/?fixture=$1$2" "$3" $wh >> "$out/screens.log" 2>&1 || { echo "ERR shot failed"; return; }
    node "$H/scripts/diff.mjs" "$REF/$1.png" "$3" "${3%.png}.diff.png" 100 2>&1 | tee -a "$out/screens.log" | sed -nE 's/^mismatch ([0-9.]+)%.*/\1/p; s/^(SIZE MISMATCH.*)/ERR \1/p'
  }
  # one static screen: shot, full diff, regions. Prints its lines as "<status>\t<kind>\t<text>" (indented
  # detail lines as-is) and its measured rows to $out/$s.measured; exit 1 if any check fails.
  gate_static() {
    local s=$1 p bad name pct r n rc=0; : > "$out/$s.measured"
    p=$(measured="$out/$s.measured" shoot "$s" "" "$out/$s.png")
    if [ -z "$p" ] || [ "${p#ERR}" != "$p" ]; then printf 'FAIL\tstatic\t%s\n' "$s: ${p:-no result} (log: out/gate/$id/screens.log)"; return 1; fi
    bad=$(measured="$out/$s.measured" check "$s" full "$p")
    if [ -n "$bad" ]; then printf 'FAIL\tstatic\t%s\n' "$bad"; rc=1; else printf 'ok\tstatic\t%s\n' "$s: $p % (limit $(limit "$s" full) %)"; fi
    [ -f "$DESK/tests/visual/regions/$s.txt" ] || return $rc
    (cd "$DESK" && bash tests/visual/regions.sh "$REF/$s.png" "$out/$s.png" "$s" -f "tests/visual/regions/$s.txt") > "$out/$s.regions.log" 2>&1
    bad=""; n=0
    while IFS= read -r l; do
      name=$(printf '%s' "$l" | sed -nE "s/^$s ([^:]+):.*/\1/p"); [ -z "$name" ] && continue; n=$((n + 1))
      pct=$(printf '%s' "$l" | sed -nE 's/.*mismatch ([0-9.]+)%.*/\1/p')
      if [ -z "$pct" ]; then bad="$bad$l"$'\n'; continue; fi
      r=$(measured="$out/$s.measured" check "$s" "$name" "$pct"); [ -n "$r" ] && bad="$bad$r"$'\n'
    done < "$out/$s.regions.log"
    if [ -z "$bad" ] && [ $n -gt 0 ]; then printf 'ok\tregions\t%s\n' "$s: $n regions within their limits"
    else printf 'FAIL\tregions\t%s\n' "$s (log: out/gate/$id/$s.regions.log)"; printf '%s' "${bad:-no region output}"$'\n' | sed '/^$/d' | head -n 10 | sed 's/^/        /'; rc=1; fi
    return $rc
  }
  for s in ${statics[@]+"${statics[@]}"}; do
    # a failing screen is re-shot once after a pause (late fonts and images make blank or partial shots
    # when several gates run at once); only the retake counts, and the first result is kept in screens.log
    res=$(gate_static "$s") && rc=0 || rc=$?
    if [ $rc != 0 ]; then
      printf 'first take of %s failed, retaking:\n%s\n' "$s" "$res" >> "$out/screens.log"; sleep 5
      res=$(gate_static "$s") && rc=0 || rc=$?
      [ $rc = 0 ] && res=$(printf '%s\n' "$res" | sed -E '1s/(\t[^\t]*)$/\1 (retake)/')
    fi
    cat "$out/$s.measured" >> "$measured"; [ $rc = 0 ] || fail=1
    while IFS= read -r l; do
      case "$l" in "        "*) printf '%s\n' "$l" | tee -a "$out/summary.txt" ;;
        *) IFS=$'\t' read -r st kind txt <<< "$l"; line "$st" "$kind" "$txt" ;; esac
    done <<< "$res"
  done
  for s in ${lives[@]+"${lives[@]}"}; do
    p=$(shoot "$s" "&source=live" "$out/$s.live.png")
    line rec live "$s: ${p:-no result} % (recorded, not gated; shot out/gate/$id/$s.live.png)"
  done
  # the closer's measurable design checks (docs/ui-kit/DESIGN-CHECKS.md), recorded for the builder and the reviewer
  : > "$out/probe.txt"
  for s in ${statics[@]+"${statics[@]}"} ${lives[@]+"${lives[@]}"}; do
    case " ${lives[*]-} " in *" $s "*) q="&source=live";; *) q="";; esac
    wh=$(size "$s"); [ -z "$wh" ] && continue
    printf '== %s%s\n' "$s" "$q" >> "$out/probe.txt"
    node "$root/scripts/design-probe.mjs" "http://localhost:$PORT/?fixture=$s$q" $wh >> "$out/probe.txt" 2>&1 || true
  done
  line rec probe "$(grep -c '^\[' "$out/probe.txt" || true) lines in out/gate/$id/probe.txt (hard findings are fixed or ruled before the commit; advisory ones are read)"
fi

# 4. --record: add missing rows, lower improved rows, never raise
if [ $record = 1 ] && [ -s "$measured" ]; then
  awk -F'\t' -v OFS='\t' 'NR == FNR { m[$1 FS $2] = $3; next }
    FNR == 1 { print; next }
    { k = $1 FS $2; if (k in m) { if (m[k] + 0 < $3 + 0) $3 = m[k]; delete m[k] } print }
    END { for (k in m) { split(k, a, FS); print a[1], a[2], m[k] } }' "$measured" "$BASE" > "$BASE.tmp"
  { head -1 "$BASE.tmp"; tail -n +2 "$BASE.tmp" | sort; } > "$BASE" && rm "$BASE.tmp"
  line rec baseline "apps/desktop/tests/visual/baseline.tsv updated ($(git diff --numstat -- "$BASE" | awk '{print "+" $1 " -" $2}'))"
fi

[ $fail = 0 ] && line PASS gate "$id" || line FAIL gate "$id"
exit $fail
