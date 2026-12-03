#!/usr/bin/env bash
# Redesign runner: the general plan runner pinned to the redesign plan (DL-66). Same flags as scripts/plan-run.sh.
export PLAN_DIR="${PLAN_DIR:-docs/redesign}"
export PLAN_BRANCH="${PLAN_BRANCH:-${REDESIGN_BRANCH:-feature/app-design-system-update}}"
exec bash "$(dirname "$0")/plan-run.sh" "$@"
