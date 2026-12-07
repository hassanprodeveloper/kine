#!/usr/bin/env bash
# Plan runner (DL-66): a script, not a model, orchestrates every Kine plan. Run it in a plain terminal.
# The plan comes from PLAN_DIR and the branch from PLAN_BRANCH (REDESIGN_BRANCH still works); when unset, both
# come from docs/process/active-plan (one line: "<plan dir> <branch>"). scripts/redesign-run.sh pins the redesign.
#
#   bash scripts/plan-run.sh <ID>...              build, gate, review and merge each card in order
#   bash scripts/plan-run.sh --answer <ID> "<text>"   resume a builder that stopped with NEEDS_CONTEXT, then continue that row
#   bash scripts/plan-run.sh --finish <ID>        merge a reviewed row that stopped at rebase/merge (resolve the conflict first)
#   bash scripts/plan-run.sh --cut <slice>        headless kine-planner cuts the slice's rows into cards and commits them
#   bash scripts/plan-run.sh --close <slice>      docs sync + Opus slice verification for the slice
#   bash scripts/plan-run.sh --dry-run <ID>...    print what would run (screens, prompts), run nothing
#
# Two runs may go in parallel (two terminals, different rows with disjoint files): each picks its own fixtures
# port, and the merge + ledger step holds a lock (out/run/merge.lock).
#
# Per row: fresh worktree from $REDESIGN_BRANCH → headless kine-builder (Sonnet) builds and commits → task-gate.sh
# → headless kine-reviewer (Sonnet) writes <plan>/verification/<ID>.md → PASS: rebase + ff-merge + ledger row.
# A gate or review failure resumes the same builder session with the failure (3 attempts, then the run stops).
# Every model call's usage is appended to out/run/usage.tsv (`python3 -I scripts/token-report.py` still works too).
# Each headless session starts at ~7k tokens: no MCP servers (--strict-mcp-config), no parent context.
set -u
here="$(cd "$(dirname "$0")/.." && pwd)"
root="$(git -C "$here" rev-parse --show-toplevel)"
active="$root/docs/process/active-plan"
PD="${PLAN_DIR:-$( [ -f "$active" ] && awk 'NF{print $1; exit}' "$active")}"; PD="${PD:-docs/redesign}"
BR="${PLAN_BRANCH:-${REDESIGN_BRANCH:-$( [ -f "$active" ] && awk 'NF{print $2; exit}' "$active")}}"; BR="${BR:-feature/app-design-system-update}"
scope=$(basename "$PD"); export PLAN_DIR="$PD"
run="$root/out/run"; mkdir -p "$run"
usage="$run/usage.tsv"; [ -f "$usage" ] || printf 'time\tid\trole\tmodel\tinput\tcache_read\tcache_write\toutput\tturns\tapi_usd\n' > "$usage"
H="$root/docs/kine-system-design-handoff"
CL=(claude -p --strict-mcp-config --permission-mode dontAsk --output-format json)
TOOLS_BUILD=(--allowedTools Bash Read Edit Write Glob Grep Skill)
TOOLS_READ=(--allowedTools Bash Read Write Glob Grep)
dry=0
# a free fixtures port for every gate this run starts (task-gate.sh refuses a busy one)
if [ -z "${FIXTURE_PORT:-}" ]; then
  # reserve the port in out/run/ports/<p> (holds the owning run's pid) so rows started together never share one
  mkdir -p "$root/out/run/ports"
  for p in 5391 5392 5393 5394 5395 5396 5397 5398 5399 5400 5401 5402 5403 5404 5405; do
    lsof -nP -iTCP:$p -sTCP:LISTEN > /dev/null 2>&1 && continue
    if ! mkdir "$root/out/run/ports/$p" 2>/dev/null; then
      owner="$(cat "$root/out/run/ports/$p/pid" 2>/dev/null)"
      { [ -n "$owner" ] && kill -0 "$owner" 2>/dev/null; } && continue
      echo $$ > "$root/out/run/ports/$p/pid"; export FIXTURE_PORT=$p; break
    fi
    echo $$ > "$root/out/run/ports/$p/pid"; export FIXTURE_PORT=$p; break
  done
fi

say() { printf '\033[1m[%s]\033[0m %s\n' "$(date +%H:%M)" "$*"; }
die() { say "STOP: $*"; exit 1; }

# claude_call <id> <role> <cwd> <out.json> <claude args...> <prompt>: runs one headless call, logs its usage, prints nothing
claude_call() {
  local id=$1 role=$2 cwd=$3 out=$4; shift 4
  local prompt="${@: -1}"; set -- "${@:1:$#-1}"   # the last argument is the prompt; it goes after -- (variadic flags)
  (cd "$cwd" && "${CL[@]}" "$@" -- "$prompt") < /dev/null > "$out" 2> "$out.err"
  python3 -I - "$out" "$id" "$role" "$usage" <<'PY'
import json, sys, time
out, id_, role, usage = sys.argv[1:5]
try:
    d = json.load(open(out))
except Exception:
    sys.exit(0)
with open(usage, 'a') as f:
    for model, u in (d.get('modelUsage') or {}).items():
        f.write('\t'.join(map(str, [time.strftime('%Y-%m-%dT%H:%M'), id_, role, model, u.get('inputTokens', 0),
            u.get('cacheReadInputTokens', 0), u.get('cacheCreationInputTokens', 0), u.get('outputTokens', 0),
            d.get('num_turns', ''), round(u.get('costUSD', 0) or 0, 3)])) + '\n')
PY
}
field() { python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));print(d.get(sys.argv[2]) or '')" "$1" "$2" 2>/dev/null; }

# Screens the card names: every SCREEN-MAP screen mentioned → --static; also --live when the card mentions a live run.
screens_for() {
  local card="$root/$PD/tasks/$1.md" s args=""
  for s in $(sed -nE 's/.*`([a-z0-9-]+)\.html`.*/\1/p' "$H/design/SCREEN-MAP.md" | sort -u); do
    grep -q -- "$s" "$card" || continue
    args="$args --static $s"
    grep -qE 'source=live|live-seeded|live seed' "$card" && args="$args --live $s"
  done
  echo "$args"
}

ledger() { # <id> <status> <commit> <attempts>
  python3 -I - "$root/$PD/LEDGER.md" "$@" <<'PY'
import sys
p, id_, status, commit, attempts = sys.argv[1:6]
lines = open(p).read().split('\n')
row = f'| {id_} | {status} | kine-builder | kine-reviewer | {commit} | {attempts} |'
hit = [i for i, l in enumerate(lines) if l.startswith(f'| {id_} |')]
if hit:
    lines[hit[0]] = row
else:
    start = lines.index('## Tasks')
    last = max(i for i, l in enumerate(lines) if i > start and l.startswith('|'))
    lines.insert(last + 1, row)
open(p, 'w').write('\n'.join(lines))
PY
}

build_prompt() { # <id> <screens>
  cat <<EOF
Build $1. Card: $PD/tasks/$1.md. You are in your own worktree on branch task/$1; stay in it.
Gate before committing: bash scripts/task-gate.sh $1$2
Design: use the kit components (K/) for everything, no custom components (DL-128); read $PD/DESIGN-CHECKS.md before coding. Write the per-page contract (reference values) first, build to it, and put the reference and built values side by side in your report; read out/gate/$1/probe.txt after the gate and fix every non-advisory line before the commit.
Shots the card names: take them after the gate is green, copy them into $PD/verification/$1-shots/ and commit them with the task (CONVENTIONS "Shots").
One Conventional Commit for the task. Reply in at most 100 words: Status (DONE, NEEDS_CONTEXT or BLOCKED), commit, gate summary lines, A-xx rows added, not-covered items. With NEEDS_CONTEXT, list numbered questions and stop before writing code.
EOF
}

review_prompt() { # <id> <base>
  cat <<EOF
Review $1. Card: $PD/tasks/$1.md. Diff: git diff $2..HEAD (run it here). Gate: out/gate/$1/summary.txt (already run; do not rebuild or re-run gates). Shots: $PD/verification/$1-shots/ (or out/gate/$1/); open every one the card names.
Read $PD/DESIGN-CHECKS.md and out/gate/$1/probe.txt. DL-128: fail the row only for a red gate, a card acceptance line not met, spec drift, an accessibility failure, an overlay without a surface, or a custom component where a kit component exists. Other design findings go in the review file under 'Advisory' and do not fail the row. Judge the shots as the slice verifier will at close ($PD/RUNBOOK.md slice close: the design standard, apple-design Lenses 1, 2, 4, native-feel 06): anything it would fail, fail now, because a finding caught at close costs a fix card and a second Opus close. Check rulings in $PD/DECISIONS.md and $PD/OPEN.md before failing a raised baseline row or a waived item. If the diff changes user-visible copy or a shared component, grep apps/desktop/tests/behavior for specs that assert it outside this card's IDs and say whether they still hold.
Write $PD/verification/$1.md ending with RESULT: PASS or RESULT: FAIL and a numbered fix list. Reply in at most 60 words.
EOF
}

row() { # <id> [answer]
  local id=$1 answer=${2:-} wt="$root/.worktrees/$1" dir="$run/$1" screens base sid attempt=1 rc result head
  mkdir -p "$dir"
  [ -f "$root/$PD/tasks/$id.md" ] || die "no card $PD/tasks/$id.md"
  screens=$(screens_for "$id")
  if [ $dry = 1 ]; then say "$id: gate args:${screens:- (none)}"; build_prompt "$id" "$screens"; return; fi
  if [ "$answer" != __finish__ ]; then
  if [ -z "$answer" ]; then
    [ -d "$wt" ] && die "$id: worktree $wt exists (finish it with --answer, or remove it)"
    git -C "$root" worktree add -q "$wt" -b "task/$id" "$BR" || die "$id: worktree"
    (cd "$wt" && pnpm install --frozen-lockfile --prefer-offline > "$dir/install.log" 2>&1) || die "$id: pnpm install (log $dir/install.log)"
    git -C "$wt" rev-parse HEAD > "$dir/base"
    say "$id: building${screens:+ (screens:$screens)}"
    claude_call "$id" build "$wt" "$dir/build.json" --agent kine-builder --max-turns 120 "${TOOLS_BUILD[@]}" "$(build_prompt "$id" "$screens")"
  else
    say "$id: resuming the builder with your answer"
    claude_call "$id" build "$wt" "$dir/build.json" --resume "$(cat "$dir/session")" --agent kine-builder --max-turns 120 "${TOOLS_BUILD[@]}" "Answers: $answer"
  fi
  base=$(cat "$dir/base")
  sid=$(field "$dir/build.json" session_id); [ -n "$sid" ] && echo "$sid" > "$dir/session"
  result=$(field "$dir/build.json" result); echo "$result" > "$dir/build-report.txt"
  case "$result" in *NEEDS_CONTEXT*|*BLOCKED*)
    say "$id: the builder needs you:"; echo "$result"
    die "answer with: bash scripts/redesign-run.sh --answer $id \"<answers>\"" ;; esac
  [ -z "$sid" ] && die "$id: builder run failed ($dir/build.json.err)"
  while :; do
    [ "$(git -C "$wt" rev-parse HEAD)" = "$base" ] && die "$id: the builder made no commit (report: $dir/build-report.txt)"
    (cd "$wt" && bash scripts/task-gate.sh "$id" $screens) > "$dir/gate.txt" 2>&1; rc=$?
    if [ $rc -ne 0 ]; then
      say "$id: gate FAIL (attempt $attempt)"; grep -E '^(FAIL| {8})' "$dir/gate.txt" | head -12
      [ $attempt -ge 3 ] && { ledger "$id" "blocked: gate failed 3 times" "$(git -C "$wt" rev-parse --short HEAD)" "$attempt"; die "$id: blocked after 3 attempts; worktree kept at $wt"; }
      attempt=$((attempt + 1))
      claude_call "$id" fix "$wt" "$dir/build.json" --resume "$sid" --agent kine-builder --max-turns 80 "${TOOLS_BUILD[@]}" \
        "The gate failed. Summary (logs in out/gate/$id/):
$(cat "$wt/out/gate/$id/summary.txt" 2>/dev/null)
Fix it with a new commit, re-run the gate, reply in at most 60 words."
      continue
    fi
    say "$id: gate PASS, reviewing"
    claude_call "$id" review "$wt" "$dir/review.json" --agent kine-reviewer --max-turns 30 "${TOOLS_READ[@]}" "$(review_prompt "$id" "$base")"
    if passed "$wt/$PD/verification/$id.md"; then break; fi
    say "$id: review FAIL (attempt $attempt)"; sed -n '/RESULT: FAIL/,$p' "$wt/$PD/verification/$id.md" 2>/dev/null | head -15
    [ $attempt -ge 3 ] && { ledger "$id" "blocked: review failed 3 times" "$(git -C "$wt" rev-parse --short HEAD)" "$attempt"; die "$id: blocked after 3 attempts; worktree kept at $wt"; }
    mv "$wt/$PD/verification/$id.md" "$wt/$PD/verification/$id.attempt$attempt.md"
    attempt=$((attempt + 1))
    claude_call "$id" fix "$wt" "$dir/build.json" --resume "$sid" --agent kine-builder --max-turns 80 "${TOOLS_BUILD[@]}" \
      "The review failed. Fix list: $PD/verification/$id.attempt$((attempt - 1)).md (end of file). Fix with a new commit, re-run the gate, reply in at most 60 words."
  done
  git -C "$wt" add $PD/verification/"$id"*.md && git -C "$wt" commit -q -m "docs($scope): record $id review" || die "$id: review commit"
  else # --finish: the row passed review but stopped at merge (e.g. a rebase conflict you resolved in the worktree)
    [ -d "$wt" ] || die "$id: no worktree $wt"; base=$(cat "$dir/base")
    passed "$wt/$PD/verification/$id.md" || die "$id: no PASS review to finish"
    [ -n "$(git -C "$wt" status --porcelain)" ] && die "$id: worktree not clean (finish the rebase first)"
    attempt=$(( $(ls "$wt"/$PD/verification/"$id".attempt*.md 2>/dev/null | wc -l) + 1 ))
  fi
  # merge in order; re-gate only if the branch moved under us. One merge at a time across parallel runs.
  until mkdir "$run/merge.lock" 2>/dev/null; do sleep 5; done
  trap 'rmdir "$run/merge.lock" 2>/dev/null' EXIT
  if ! git -C "$wt" merge-base --is-ancestor "$BR" "$base"; then
    # files this row changed and files the branch changed since the row's base (docs/ui-kit bookkeeping excluded)
    rowfiles=$(git -C "$wt" diff --name-only "$base"..HEAD -- . ':!docs/ui-kit' | sort)
    brfiles=$(git -C "$root" diff --name-only "$base".."$BR" -- . ':!docs/ui-kit' | sort)
    overlap=$(comm -12 <(printf '%s\n' "$rowfiles") <(printf '%s\n' "$brfiles"))
    git -C "$wt" rebase -q "$BR" || die "$id: rebase conflict in $wt"
    if [ -n "$overlap" ]; then
      say "$id: branch moved and shares files with this row; re-gating after the rebase"
      (cd "$wt" && bash scripts/task-gate.sh "$id" $screens) > "$dir/gate-rebased.txt" 2>&1 || die "$id: gate red after rebase ($dir/gate-rebased.txt)"
    else
      say "$id: branch moved with no shared files; merging without a second gate (the slice close re-checks)"
    fi
  fi
  [ "$(git -C "$root" symbolic-ref --short HEAD)" = "$BR" ] || die "main checkout is not on $BR"
  git -C "$root" merge -q --ff-only "task/$id" || die "$id: ff-merge refused"
  head=$(git -C "$root" rev-parse --short HEAD)
  ledger "$id" done "$head" "$attempt"
  git -C "$root" add $PD/LEDGER.md && git -C "$root" commit -q -m "docs($scope): record $id" || die "$id: ledger commit"
  pkill -f "$wt/" 2>/dev/null || true   # a fixtures server this row left behind would hold its port for the next rows
  git -C "$root" worktree remove --force "$wt" && git -C "$root" branch -q -D "task/$id"
  rmdir "$run/merge.lock" 2>/dev/null
  say "$id: merged ($head, $attempt attempt(s)); $(awk -F'\t' -v i="$id" '$2==i {n+=$5+$6+$7; u+=$10} END {printf "%.1fM input tokens, %.2f API-USD equivalent", n/1e6, u}' "$usage")"
}

# the verdict is the last line that is exactly RESULT: PASS|FAIL (prose may quote "RESULT: PASS")
passed() { [ "$(grep -E '^RESULT: (PASS|FAIL)[[:space:]]*$' "$1" 2>/dev/null | tail -1)" = 'RESULT: PASS' ]; }
close() { # S<n>
  local s=$1 wt="$root/.worktrees/close-$1" dir="$run/close-$1"
  mkdir -p "$dir"
  if [ -d "$wt" ] && git -C "$root" rev-parse -q --verify "close/$s" >/dev/null; then   # resume a stopped close: docs sync and drift sweep are already committed
  say "$s: resuming close in $wt (verification only)"
  else
  git -C "$root" worktree add -q "$wt" -b "close/$s" "$BR" || die "close worktree"
  (cd "$wt" && pnpm install --frozen-lockfile --prefer-offline > "$dir/install.log" 2>&1) || die "pnpm install"
  say "$s: docs sync"
  claude_call "$s" docs-sync "$wt" "$dir/docs.json" --agent kine-builder --max-turns 80 "${TOOLS_BUILD[@]}" \
    "Docs sync for slice $s per docs/kine-system-design-handoff/agents/docs-sync.md (write its report to $PD/DOC-SYNC.md). Slice notes: $PD/tasks/$s.md. Renumber any decision-log row still named 'DL-<TaskID>' in docs/spec/README.md to the next free sequential DL-<n> in the order the rows appear, and replace every reference to the old id across docs/, packages/ and apps/ (grep). Leave 'A-<TaskID>-<n>' assumption ids unchanged. One commit. Reply in at most 80 words."
  say "$s: drift sweep"
  mkdir -p "$wt/$PD/verification"
  claude_call "$s" drift-sweep "$wt" "$dir/drift.json" --agent kine-builder --max-turns 80 "${TOOLS_BUILD[@]}" \
    "Drift sweep for slice $s, so the Opus verifier sees clean docs. For every card $PD/tasks/$s-T*.md collect the spec files and DL rows it names. In docs/spec/*.md find every sentence describing this slice's work and check each against the code it describes (packages/core/src, packages/schema/src, apps/desktop/src). Fix names, payloads, error forms and citations so the spec states what the code does. Convert any path:line citation in those sentences to path + symbol name (function, schema, constant). Where the spec promises behaviour the code lacks, mark it '(not built)' and add a line to docs/spec/PLAN.md Open items. Never edit a DL row in docs/spec/README.md; never edit code or tests. Run bash scripts/guard.sh. Write a short report listing each change to $PD/verification/$s-drift.md. If you changed anything, commit it as one commit 'docs(spec): $s drift sweep' (stage only docs files and the report); if nothing changed, make no commit. Reply in at most 80 words."
  if [ -n "$(git -C "$wt" status --porcelain)" ]; then   # the agent may leave edits uncommitted; keep the tree clean for the verifier
    git -C "$wt" add -A docs && git -C "$wt" commit -q -m "docs(spec): $s drift sweep" || die "$s: drift sweep commit"
  fi
  fi
  say "$s: slice verification (Opus)"
  claude_call "$s" verify "$wt" "$dir/verify.json" --agent kine-verifier --max-turns 120 "${TOOLS_READ[@]}" \
    "Verify slice $s per $PD/RUNBOOK.md (slice close). Conventions: $PD/CONVENTIONS.md. Cards: $PD/tasks/$s-*.md. Judge design by the rules in $PD/DESIGN-CHECKS.md and DL-128: the close FAILS only on a blocker (a red gate, a card acceptance line not met, spec drift, a Lens 1 accessibility failure, or an overlay without a surface). Write every other finding (rule number, screen, measured value) to $PD/verification/$s.advisory.md; they never fail the slice or become fix rows. No blocker is RESULT: PASS. Write $PD/verification/$s.md ending with RESULT: PASS or RESULT: FAIL and a fix list; list the live screenshots (out/gate/$s/*.live.png) with their percents for the owner. Reply in at most 80 words."
  field "$dir/verify.json" result
  git -C "$wt" add -A $PD/verification && git -C "$wt" commit -q -m "docs($scope): record $s slice verification"
  passed "$wt/$PD/verification/$s.md" || die "$s: verification FAIL; worktree kept at $wt (fix rows with new cards, then close again)"
  until mkdir "$run/merge.lock" 2>/dev/null; do sleep 5; done
  trap 'rmdir "$run/merge.lock" 2>/dev/null' EXIT
  if ! git -C "$wt" merge-base --is-ancestor "$BR" HEAD; then git -C "$wt" rebase -q "$BR" || die "$s: rebase conflict in $wt"; fi
  git -C "$root" merge -q --ff-only "close/$s" || die "$s: ff-merge refused"
  rmdir "$run/merge.lock" 2>/dev/null
  git -C "$root" worktree remove --force "$wt" && git -C "$root" branch -q -D "close/$s"
  say "$s: PASS. Owner: sign off the live screenshots listed in $PD/verification/$s.md, then log the slice."
}

cut() { # <slice>: cut the slice's rows into cards on the plan branch (no worktree: docs only)
  local s=$1 dir="$run/cut-$1"; mkdir -p "$dir"
  [ -f "$root/$PD/tasks/$s.md" ] || die "no slice notes $PD/tasks/$s.md"
  [ "$(git -C "$root" symbolic-ref --short HEAD)" = "$BR" ] || die "main checkout is not on $BR"
  until mkdir "$run/merge.lock" 2>/dev/null; do sleep 5; done   # the planner writes the main checkout
  trap 'rmdir "$run/merge.lock" 2>/dev/null' EXIT
  say "$s: cutting cards (kine-planner)"
  claude_call "$s" cut "$root" "$dir/cut.json" --agent kine-planner --max-turns 120 --allowedTools Bash Read Write Edit Glob Grep \
    "Cut slice $s of the plan in $PD into cards, per $PD/RUNBOOK.md 'Start a slice' and its card format. Slice notes: $PD/tasks/$s.md. Read $PD/CONVENTIONS.md, $PD/DECISIONS.md (grep), $PD/OPEN.md and the code the rows touch. Write one $PD/tasks/<ID>.md per row, add the rows to $PD/LEDGER.md as todo, mark parallel groups with disjoint files on each card's Parallel line. Questions you cannot settle under DL-65: append them to $PD/OPEN.md section 2 with a default and proceed on the default. Do not commit (the runner commits $PD). Reply in at most 80 words."
  field "$dir/cut.json" result
  if [ -n "$(git -C "$root" status --porcelain -- "$PD")" ]; then   # the planner may not commit; the runner does
    git -C "$root" add -- "$PD" && git -C "$root" commit -q -m "docs($scope): cut $s cards" || die "$s: cut commit"
  fi
  rmdir "$run/merge.lock" 2>/dev/null
}

[ $# -eq 0 ] && { sed -n 2,20p "$0"; exit 2; }
case "$1" in
  --close) close "$2" ;;
  --cut) shift; for sl in "$@"; do cut "$sl"; done ;;
  --answer) row "$2" "$3" ;;
  --finish) row "$2" __finish__ ;;
  --dry-run) dry=1; shift; for id in "$@"; do row "$id"; done ;;
  *) for id in "$@"; do row "$id"; done ;;
esac
