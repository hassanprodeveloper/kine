---
name: kine-verify-slice
description: Parent step 3 for a Kine slice — independent Opus verification of a finished slice (gates, e2e, every acceptance criterion, drift, grounding), then merge, PLAN.md update and Traject log on PASS. Use when every task of a slice is complete, or when asked to verify a slice.
---

# Kine verify slice (parent)

Done = `docs/verification/slice-<N>.md` says PASS, the slice branch is merged to `main` locally, `PLAN.md` marks the slice done, a Traject task is saved, and the human has the report.

## 1. Dispatch the verifier

`subagent_type: kine-verifier` (Opus, fresh context). Give it: slice plan path, PLAN.md slice section, `MERGE_BASE..HEAD`, report path `docs/verification/slice-<N>.md`, and the checklist below verbatim. Build nothing yourself while it runs.

### Verifier checklist

Every row gets PASS / FAIL / NOT RUN with the command or `path:line` evidence.

| # | Check | How |
|---|---|---|
| V1 | Gates | `pnpm verify` (lint, typecheck, unit, contract, build); `bash scripts/guard.sh` |
| V2 | Slice e2e | The slice's e2e spec from PLAN.md (Playwright Electron); attach pass/fail summary |
| V3 | Acceptance | For **every** task: each acceptance line proven by a test name, command output or `path:line` |
| V4 | Drift | For each task, read the spec section it implements and the code: could a reviewer reading only the spec predict this code? List every divergence |
| V5 | Grounding | Every external value in the slice diff (IDs, endpoints, fields, flags, limits, error codes) traces to a manifest or spec line with a URL; code depending on an UNVERIFIED fact has a contract test or spike task |
| V6 | Contract | Commands/events/tables added match `docs/spec/02-…`/`03-…` names and shapes |
| V7 | Commits | One Conventional Commit per task, messages match the plan, no AI attribution (`git log MERGE_BASE..HEAD`) |
| V8 | Rulings | Every `Answers & rulings` entry is honoured in code; spec-changing answers have a DL entry |
| V9 | Open items | Spec files touched by the slice have their Open items updated; parked ideas are in PLAN.md Open items |
| V10 | Perf (slices 1, 3, 9) | Perf job from `docs/spec/14-testing.md` within budget |
| V11 | Clean workspace | `git worktree list` shows no worktree of this unit; `git branch --list 'task/<NN>/*'` is empty |

Report format: verdict line (`PASS` only if no FAIL; NOT RUN only with a stated reason accepted by the parent), the table, divergences, and a short "what a human should look at" list.

## 2. Act on the verdict

- **FAIL** → one fix wave: a single `kine-builder` dispatch with the complete FAIL list (its own commits), then re-run the verifier on the failing checks only. Still FAIL → ask the human, with the report path.
- **PASS** →
  1. superpowers `finishing-a-development-branch`: merge `slice/<NN>-…` into `main` locally (fast-forward or merge commit); push only when the human asks. Group B slice: first rebase onto the current `main`, re-run `pnpm verify` + this slice's e2e, then fast-forward; a conflict goes back to the slice's builder, then a scoped re-verify.
  2. Mark the slice done in `docs/spec/PLAN.md` (`✅ verified <date>, docs/verification/slice-<N>.md`). Commit `docs(plan): mark slice <N> verified`.
  3. `traject-save-task`: one task for the slice, drafted from the commits and report (global CLAUDE.md).
  4. Final message to the human: verdict, report path, every `Ruling:` and class-B/C answer made on their behalf with cost-if-wrong, and anything NOT RUN.
