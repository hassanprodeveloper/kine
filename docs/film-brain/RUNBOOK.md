# Film brain runbook

Same as `docs/film-workflow/RUNBOOK.md` and `docs/ui-kit/RUNBOOK.md` (run rows, stops, `--answer`, `--finish`, `--close`, card format), with this plan's directory. A script orchestrates; models only build, review and verify (DL-66).

```
git config core.hooksPath .githooks            # once per clone
bash scripts/plan-run.sh --cut FB0             # headless planner cuts the slice's rows into cards
bash scripts/plan-run.sh FB0-T01               # run rows in card order
bash scripts/plan-run.sh --close FB0           # docs sync + Opus slice verification
```

`docs/process/active-plan` on this branch reads `docs/film-brain feature/film-brain`.

## Order

FB0 → FB1 → FB2 → FB3 in lane A; FB4 in lane B after FB0-T03 (stagger parallel starts by ~60 s, they race on `.git/config`). Rows of different slices never mix in one command.

## Owner-run rows (FB0-T02, FB0-T03)

These rows end with a script and fixtures. The owner runs the script in a plain terminal on their own Claude Code, then pastes the printed results block into `FB/DECISIONS.md`. Nothing in this plan calls a real provider on its own. If the owner does not run FB0-T02, warm mode stays off (replay) and FB2-T06 closes as "kept replay".

## Before FB2

`feature/ui-redesign-using-react-aria` carries a per-node queue in `packages/core/src/llm/runner.ts` (uncommitted when this branch was cut). Merge or rebase it into this branch before FB2-T04 (A-FB-2).

## Merge back

This branch and `feature/ui-redesign-using-react-aria` both edit `docs/process/active-plan` and `AGENTS.md`. On merge keep both plans listed; `active-plan` names whichever plan the runner should drive on the branch being run.

## Slice close

The verifier checks gates, every acceptance line, and drift against spec 18 and DL-134 to DL-137. Findings are fix rows in the same slice. After a PASS the parent logs one Traject task for the slice.
