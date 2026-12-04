#!/usr/bin/env bash
# Usage: tooling/eval/run.sh <prepare|collect|ci> <config.json> [--confirm <amount>]
# Runs the evaluation harness (packages/core/src/eval) through vitest. It never generates and never reads a key.
set -euo pipefail
cmd=${1:-}
cfg=${2:-}
confirm=""
[ "${3:-}" = "--confirm" ] && confirm=${4:?--confirm needs an amount}
case "$cmd" in prepare|collect|ci) ;; *) echo "usage: run.sh <prepare|collect|ci> <config.json>" >&2; exit 2 ;; esac
[ -f "$cfg" ] || { echo "config not found: $cfg" >&2; exit 2; }
cd "$(git rev-parse --show-toplevel)"
KINE_EVAL_CONFIRM="$confirm" KINE_EVAL_CMD="$cmd" KINE_EVAL_CONFIG="$(cd "$(dirname "$cfg")" && pwd)/$(basename "$cfg")" \
  pnpm --filter @kine/core exec vitest run --config vitest.eval.config.ts
