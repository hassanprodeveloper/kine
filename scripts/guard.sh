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
# Pattern covers `from '…'`, require(…), bare side-effect `import '…'` and dynamic `import(…)`.
# packages/core/test/guard.test.ts reads this line: keep it a single-line assignment.
G1_PATTERN="from ['\"](electron|react|react-dom)['\"/]|require\(['\"](electron|react)['\"]\)|import ['\"](electron|react|react-dom)['\"/]|import\(['\"](electron|react)"
rule G1 "packages/core and packages/schema must not import electron or react" \
  "$G1_PATTERN" "" \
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

# G10 no raw colour literals in the renderer; colours live in styles/tokens.css (13 §14, DL-38).
# packages/core/test/guard.test.ts reads this line: keep it a single-line assignment.
G10_PATTERN='#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\('
g10_hits=$(grep -rnE --include='*.ts' --include='*.tsx' --include='*.css' "${EXCL[@]}" --exclude='tokens.css' --exclude='*.svg' -- "$G10_PATTERN" apps/desktop/src/renderer 2>/dev/null || true)
if [ -n "$g10_hits" ]; then
  echo "✗ G10: raw colour literal in renderer (use 13 §14 tokens)"; printf '%s\n' "$g10_hits" | head -20 | sed 's/^/    /'; fail=1
else
  echo "  ok  G10"
fi

# G10 (type): no literal font-size / line-height (or font: shorthand with a literal size) in the
# renderer; sizes live in styles/tokens.css as --text-* tokens (13 §14.1). Single-line assignment.
G10_TYPE_PATTERN='var\(--font-size-|(font-size|line-height)[[:space:]]*:[[:space:]]*[0-9.]|font[[:space:]]*:[[:space:]]*([a-z0-9]+[[:space:]]+)*[0-9.]+(px|rem|em|pt)'
g10t_hits=$(grep -rnE --include='*.ts' --include='*.tsx' --include='*.css' "${EXCL[@]}" --exclude='tokens.css' --exclude='*.svg' -- "$G10_TYPE_PATTERN" apps/desktop/src/renderer 2>/dev/null | grep -vE 'renderer/(home/studio/|canvas/design/(Inspector|ShotsStrip)\.module\.css)' || true)  # kine-allow: U11 and shot work are outside U0-U10; U10 removes this filter
if [ -n "$g10t_hits" ]; then
  echo "✗ G10: literal font-size/line-height in renderer (use --text-* tokens, 13 §14.1)"; printf '%s\n' "$g10t_hits" | head -20 | sed 's/^/    /'; fail=1
else
  echo "  ok  G10 type"
fi

# G11–G14 desktop UX checklist (17-desktop-ux.md, DL-127). Tests are exempt; the rows' behavior specs cover runtime.
# G11 (DUX1) overlays dismiss through one shared path: no document/window-level mousedown/pointerdown listener elsewhere.
rule G11 "document-level mousedown/pointerdown listener outside kit overlays (K/) or R/ui/useDismiss.ts, the shared dismiss path (DUX1)" \
  "(document|window|doc|ownerDocument)\.addEventListener\(['\"](mousedown|pointerdown)['\"]" \
  "apps/desktop/src/renderer/ui/useDismiss\.ts:|apps/desktop/src/renderer/ui/kit/|\.test\.|\.spec\." apps/desktop/src/renderer
# G12 (DUX8) no browser alert/confirm/prompt; confirmations are handoff dialogs.
rule G12 "alert()/confirm()/prompt() in the renderer (use R/sheets/Dialog.tsx, DUX8)" \
  "(^|[^.[:alnum:]_])(window\.)?(alert|confirm|prompt)\([[:space:]]*['\"\`]" \
  "\.test\.|\.spec\." apps/desktop/src/renderer
# G13 (DUX11) programmatic scrolling jumps; no smooth scroll in code or CSS.
g13_hits=$(grep -rnE --include='*.ts' --include='*.tsx' --include='*.css' "${EXCL[@]}" -- "behavior:[[:space:]]*['\"]smooth|scroll-behavior:[[:space:]]*smooth" apps/desktop/src/renderer 2>/dev/null | grep -vE '\.test\.|\.spec\.' || true)
if [ -n "$g13_hits" ]; then
  echo "✗ G13: smooth programmatic scroll in renderer (DUX11)"; printf '%s\n' "$g13_hits" | head -20 | sed 's/^/    /'; fail=1
else
  echo "  ok  G13"
fi
# G14 (DUX9, handoff G8) the window minimum stays 1100 by 700 and createWindow applies it.
if grep -qE "MIN_WINDOW_SIZE = \{ width: 1100, height: 700 \}" apps/desktop/src/main/window-state.ts 2>/dev/null \
  && grep -qE "minWidth: MIN_WINDOW_SIZE\.width" apps/desktop/src/main/index.ts \
  && grep -qE "minHeight: MIN_WINDOW_SIZE\.height" apps/desktop/src/main/index.ts; then
  echo "  ok  G14"
else
  echo "✗ G14: window minimum is not 1100x700 via MIN_WINDOW_SIZE in main/window-state.ts + main/index.ts (DUX9)"; fail=1
fi

# G15 (DL-126, warn only until U10) raw controls and k-* control classes outside the kit (K/).
G15_RAW='<(button|input|select|textarea)\b|role=("menu"|"dialog"|\{.(menu|dialog).\})'
G15_CLS='\bk-(btn|field|input|sel|menu|dialog|check|iconbtn)\b'
g15_files() { grep -rEn --include='*.tsx' "${EXCL[@]}" -- "$1" apps/desktop/src/renderer 2>/dev/null | grep -vE 'renderer/ui/kit/|\.test\.|\.spec\.' || true; }
g15_raw=$(g15_files "$G15_RAW"); g15_cls=$(g15_files "$G15_CLS")
g15_n() { if [ -n "$1" ]; then printf '%s\n' "$1" | wc -l | tr -d ' '; else echo 0; fi; }
g15_tr=$(g15_n "$g15_raw"); g15_tc=$(g15_n "$g15_cls")
if [ "$g15_tr" -eq 0 ] && [ "$g15_tc" -eq 0 ]; then
  echo "  ok  G15"
else
  echo "  warn G15 raw controls outside K/ (DL-126, until U10):"
  g15_dirs=$( { printf '%s\n' "$g15_raw"; printf '%s\n' "$g15_cls"; } | sed -n 's#^apps/desktop/src/renderer/\([^/:]*\).*#\1#p' | sort -u)
  for d in $g15_dirs; do
    r=$(printf '%s\n' "$g15_raw" | grep -c "^apps/desktop/src/renderer/$d[/:]" || true)
    c=$(printf '%s\n' "$g15_cls" | grep -c "^apps/desktop/src/renderer/$d[/:]" || true)
    echo "  $d  raw $r  k-* $c"
  done
  echo "  total  raw $g15_tr  k-* $g15_tc"
fi

# G6 no secrets in source (12-security)
rule G6 "possible hard-coded secret" \
  "(sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|(api[_-]?key|secret[_-]?key|access[_-]?key)['\"]?[[:space:]]*[:=][[:space:]]*['\"][A-Za-z0-9_\-]{20,}['\"])" \
  "\.test\.|\.spec\.|REDACTED|placeholder" packages apps tooling

# G8 config protection (adapted from ECC config-protection, MIT): agents fix code, not the
# checks. An existing lint/format/guard config may change only when the current slice plan
# lists that path in a task's **Files:**/**Owns:** line or a Waves-table wave-prep cell. Creating a new config is allowed.
branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "")
slice_id=$(printf '%s' "$branch" | sed -nE 's#^slice/0*([0-9A-Za-z]+)-.*#\1#p; s#^task/0*([0-9A-Za-z]+)/.*#\1#p')
plan=""; [ -n "$slice_id" ] && [ -f "docs/plans/slice-$slice_id.md" ] && plan="docs/plans/slice-$slice_id.md"
# Integration branches (`development`, `main`) and detached PR checkouts carry several units' work:
# there a protected config may change when any slice plan lists it (each slice branch already
# checked its own plan when the change was made).
[ -z "$slice_id" ] && plan=$(ls docs/plans/slice-*.md 2>/dev/null | tr '\n' ' ')
cfg_base=$(git merge-base HEAD main 2>/dev/null || git rev-list --max-parents=0 HEAD | tail -1)
protected_re='(^|/)(\.eslintrc[^/]*|eslint\.config\.[cm]?[jt]s|\.prettierrc[^/]*|prettier\.config\.[cm]?js|biome\.jsonc?|\.markdownlint[^/]*|\.stylelintrc[^/]*|stylelint\.config\.[cm]?[jt]s|\.dependency-cruiser\.c?js)$|^tooling/eslint/|^scripts/guard\.sh$|^\.githooks/'
g8=0
while IFS= read -r f; do
  [ -z "$f" ] && continue
  printf '%s' "$f" | grep -qE "$protected_re" || continue
  git cat-file -e "$cfg_base:$f" 2>/dev/null || continue          # new file → allowed
  # (read the lines into a variable first: `grep -q` closing the pipe early would SIGPIPE the
  # left grep and, under pipefail, make a listed path look unlisted.)
  # shellcheck disable=SC2086 # $plan may hold several plan paths on an integration branch
  if [ -n "$plan" ] && [ -z "${plan_lines+x}" ]; then plan_lines=$(grep -hE '^- \*\*(Files|Owns):\*\*|^\| *[0-9]+ *\|' $plan || true); fi
  if [ -n "$plan" ] && grep -qF -- "$f" <<<"$plan_lines"; then continue; fi
  [ $g8 -eq 0 ] && echo "✗ G8: protected config changed without being listed in the slice plan's Files (${plan:-no plan for branch $branch}):"
  echo "    $f"; g8=1; fail=1
done < <( { git diff --name-only "$cfg_base"...HEAD 2>/dev/null; git diff --name-only HEAD 2>/dev/null; } | sort -u)
[ $g8 -eq 0 ] && echo "  ok  G8"

# G9 no console.log/debug in shipped code (adapted from ECC check-console-log, MIT);
# engine/main log through the redacting logger (12-security).
rule G9 "console.log/console.debug in shipped code (use the logger)" \
  "console\.(log|debug)\(" \
  "\.test\.|\.spec\.|/__tests__/|/__mocks__/|\.config\.[cm]?[jt]s|/e2e/|/fixtures/" \
  packages/core/src packages/schema/src apps/desktop/src

# G7 no AI attribution in commits on this branch (global rule)
base=$(git merge-base HEAD main 2>/dev/null || git rev-list --max-parents=0 HEAD | tail -1)
if git log "$base..HEAD" --format='%B' | grep -qiE 'co-authored-by:.*(claude|anthropic)|generated with (\[)?claude'; then
  echo "✗ G7: AI attribution found in commits since $base"; fail=1
else
  echo "  ok  G7"
fi

[ $fail -eq 0 ] && echo "guards: PASS" || echo "guards: FAIL"
exit $fail
