#!/usr/bin/env bash
# Kine architecture + grounding guards. Run by `pnpm verify`, CI, builders and the verifier.
# Each rule cites its source. Exit 1 on any violation.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

fail=0
SRC_GLOBS=(--include='*.ts' --include='*.tsx' --include='*.mts' --include='*.cts' --include='*.js' --include='*.mjs')
EXCL=(--exclude-dir=node_modules --exclude-dir=dist --exclude-dir=out --exclude-dir=.turbo --exclude-dir=fixtures --exclude-dir=__fixtures__)

rule() { # rule <id> <message> <pattern> <filter-regex-or-empty> <paths...>
  local id=$1 msg=$2 pattern=$3 filter=$4; shift 4
  local paths=()
  for p in "$@"; do [ -e "$p" ] && paths+=("$p"); done
  [ ${#paths[@]} -eq 0 ] && { echo "  skip $id (no paths yet)"; return; }
  local hits
  hits=$(grep -rnE "${SRC_GLOBS[@]}" "${EXCL[@]}" -- "$pattern" "${paths[@]}" 2>/dev/null || true)
  [ -n "$filter" ] && hits=$(printf '%s\n' "$hits" | grep -vE "$filter" || true)
  if [ -n "$hits" ]; then
    echo "✗ $id: $msg"; printf '%s\n' "$hits" | head -20 | sed 's/^/    /'; fail=1
  else
    echo "  ok  $id"
  fi
}

echo "Kine guards"

# G1 core/schema are headless (01-architecture §2, V2-1)
rule G1 "packages/core and packages/schema must not import electron or react" \
  "from ['\"](electron|react|react-dom)['\"/]|require\(['\"](electron|react)['\"]\)" "" \
  packages/core/src packages/schema/src

# G2 renderer only talks through @kine/schema (01-architecture §2, V2-2)
rule G2 "renderer must not import @kine/core or node:* modules" \
  "from ['\"](@kine/core|node:)" "" apps/desktop/src/renderer

# G3 vendor LLM code only in llm/backends/<id>/ (08 'Rules that keep it pluggable', DL-21)
rule G3 "vendor LLM invocation outside packages/core/src/llm/backends/" \
  "spawn\(['\"]claude['\"]|['\"]--json-schema['\"]|['\"]--permission-mode['\"]|api\.anthropic\.com" \
  "packages/core/src/llm/backends/" packages apps

# G4 model IDs only in manifests (06-model-manifests, AGENTS.md grounding)
rule G4 "provider model ID literal outside packages/core/src/providers/*/models/" \
  "dreamina-seedance-|dola-seedream-|seedream-5-0-|gpt-image-2\.|gemini-3(\.1)?-(pro|flash)-image|gemini-nano-banana|MiniMax-H3|['\"/]kling-(o1|[0-9])" \
  "packages/core/src/providers/[^/]+/models/|\.test\.|\.spec\." packages apps

# G5 media by id only (03-api-contract §7, V2-4)
rule G5 "file:// URLs in renderer (use app-media://)" "file://" "" apps/desktop/src/renderer

# G6 no secrets in source (12-security)
rule G6 "possible hard-coded secret" \
  "(sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|(api[_-]?key|secret[_-]?key|access[_-]?key)['\"]?[[:space:]]*[:=][[:space:]]*['\"][A-Za-z0-9_\-]{20,}['\"])" \
  "\.test\.|\.spec\.|REDACTED|placeholder" packages apps tooling

# G7 no AI attribution in commits on this branch (global rule)
base=$(git merge-base HEAD main 2>/dev/null || git rev-list --max-parents=0 HEAD | tail -1)
if git log "$base..HEAD" --format='%B' | grep -qiE 'co-authored-by:.*(claude|anthropic)|generated with (\[)?claude'; then
  echo "✗ G7: AI attribution found in commits since $base"; fail=1
else
  echo "  ok  G7"
fi

[ $fail -eq 0 ] && echo "guards: PASS" || echo "guards: FAIL"
exit $fail
