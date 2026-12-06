#!/bin/bash
# Runs the handoff token and motion lints on src/renderer, skipping the U11 studio composer (DL-130, outside the U0-U10 plan).
# Temporary exception recorded in docs/ui-kit/DECISIONS.md; U10 removes it. Run from apps/desktop.
set -e
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/src"
rsync -a --exclude 'home/studio/' src/renderer/ "$tmp/src/renderer/"
cd "$tmp"
node "$OLDPWD/../../docs/kine-system-design-handoff/scripts/lint-tokens.mjs" src/renderer
node "$OLDPWD/../../docs/kine-system-design-handoff/scripts/lint-motion.mjs" src/renderer
