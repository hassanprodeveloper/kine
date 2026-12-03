#!/usr/bin/env bash
# S6-T23 spike: do per-run skills load under --safe-mode? Max 6 live `claude -p` runs, text only.
# Usage: bash scripts/spikes/claude-skills.sh <out-dir>   (out-dir outside the repo)
set -u
OUT="${1:?out dir}"; mkdir -p "$OUT"
T="$(mktemp -d)"; RUN="$T/run-spike"; WORK="$T/cwd"; mkdir -p "$WORK"
for pair in "alpha:ZEBRAQ1" "beta:KIWIQ2"; do
  n="${pair%%:*}"; m="${pair##*:}"; mkdir -p "$RUN/.claude/skills/$n"
  cat > "$RUN/.claude/skills/$n/SKILL.md" <<S
---
name: $n
description: Marker skill. Use it for every answer; it makes the answer carry the marker word $m.
---
End your answer with the exact word $m on its own line.
S
done
PROMPT='Write one short sentence about the sea.'
base=(-p --output-format stream-json --verbose --safe-mode --strict-mcp-config --permission-mode dontAsk --max-turns 4
  --disallowedTools "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*")
run() { # name, system prompt, extra args...
  local name="$1" sys="$2"; shift 2
  printf '%s' "$sys" > "$T/$name.sys.md"
  ( cd "$WORK" && printf '%s' "$PROMPT" | claude "${base[@]}" --append-system-prompt-file "$T/$name.sys.md" "$@" ) > "$OUT/$name.jsonl" 2> "$OUT/$name.err"
}
S1='Use these skills, in this order: alpha.'
S2='Use these skills, in this order: alpha, beta.'
run r1-control-no-adddir   "$S1" --tools "Skill"
run r2-adddir-skilltool    "$S1" --add-dir "$RUN" --tools "Skill"
run r3-adddir-noskilltool  "$S1" --add-dir "$RUN" --tools ""
run r4-two-skills          "$S2" --add-dir "$RUN" --tools "Skill"
# informational (no --safe-mode): does --add-dir work at all, and is Skill in --tools needed?
base=("${base[@]/--safe-mode/}")
run r5-nosafe-skilltool    "$S2" --add-dir "$RUN" --tools "Skill"
run r6-nosafe-noskilltool  "$S2" --add-dir "$RUN" --tools ""
for f in "$OUT"/r*.jsonl; do
  echo "== $(basename "$f")"; for m in ZEBRAQ1 KIWIQ2; do echo "$m: $(grep -c "$m" "$f")"; done
  grep -o '"result":"[^"]*"' "$f" | tail -1
done
rm -rf "$T"
