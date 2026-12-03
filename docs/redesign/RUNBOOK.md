# Redesign runbook

> The redesign is no longer the active plan. Its runner became the default for every plan (`scripts/plan-run.sh`, `AGENTS.md`); active plan: `docs/film-workflow/`. `scripts/redesign-run.sh` still pins this plan.

How the redesign runs since 2026-12-01 (DL-65, DL-66). **A script orchestrates; models only build, review and verify.** PROMPT-2 §6 design rules and §7 stop cases still apply. Why: `docs/process/workflow-review-2026-12.md` (§7 has the measurements behind DL-66).

## Run rows (the owner, in a plain terminal)

```
bash scripts/redesign-run.sh S4-T01 S4-T02 S4-T03     # in card order
```

For each card, `scripts/redesign-run.sh`:
1. cuts a worktree `.worktrees/<ID>` from `feature/app-design-system-update`;
2. runs a headless `kine-builder` (Sonnet, fresh ~20k-token context, no MCP servers, at most 80 turns) that builds the card and commits;
3. runs `scripts/task-gate.sh` itself (the exit code is the result);
4. runs a headless `kine-reviewer` (Sonnet, diff vs card) that writes `docs/redesign/verification/<ID>.md`;
5. on PASS: rebases if needed, fast-forwards the feature branch, updates the `LEDGER.md` row, removes the worktree;
6. on a gate or review FAIL: resumes **the same builder session** with the failure, up to 3 attempts, then stops with the row marked blocked.

Every call's tokens go to `out/run/usage.tsv`; each merged row prints its own total.

**When it stops:**
- *NEEDS_CONTEXT / BLOCKED from the builder:* read the printed questions, then `bash scripts/redesign-run.sh --answer <ID> "<answers>"`. If an answer is a ruling, also append it to `DECISIONS.md`.
- *Blocked after 3 attempts:* the worktree stays at `.worktrees/<ID>`. Open a short interactive session for that one row only (see below), or change the card.
- *Rebase conflict or gate red after rebase:* fix in the worktree, then rerun the row.

Run one row at a time (the gate owns the fixtures port and the build). Rows of different slices never mix in one command.

## Close a slice

```
bash scripts/redesign-run.sh --close S4
```

It runs the docs sync (`kine-builder` with `H/agents/docs-sync.md`), then the Opus `kine-verifier` over the slice, and merges the report. Then the owner:
1. signs off the live screenshots and the slice's new `A-xx` rows listed in `verification/S<n>.md`;
2. puts the slice totals from `out/run/usage.tsv` into the LEDGER token table;
3. logs the slice to Traject.

## Order

S4 in card order (S4-T21 stays blocked on Q3), then S5, then the S6 rows not yet built, then S7. S5-T16…T20 need their provider facts researched first (`kine-external-facts`).

Next (plan `docs/plans/storage-location-and-export.md`): S14 → S15 → S23 (Settings page) → S16 → S17 → S18 → S19 → S20 → S21 (DL-98–DL-100 approved 2026-12-02). S22 (export destination) is absorbed by `docs/film-workflow/` V16-T04 (export is scheduled there). Each slice closes (`--close S<n>`) before the next starts.

## Interactive sessions (only for rulings and stuck rows)

Use an interactive Claude session only to answer a question, rule on a plan gap, or unstick one row. Keep it short:
- start it fresh (`/clear` or a new terminal) and give it the one thing to decide, with file paths;
- run `/autocompact 150k` at the start, so a long session compacts early instead of re-sending 400k+ tokens on every call;
- the project default model is Sonnet; switch to Opus with `/model` only for a hard ruling;
- end it when the decision is written down (`DECISIONS.md`, the card, or `UNSPECIFIED.md`).

Never run the redesign from a long-lived orchestrator session. That is what DL-66 replaces: one such session spent 61 M of 109 M input tokens re-sending its own history.

## Stop and ask the owner only when

- an action would delete or rewrite user data, or needs a force-push or history rewrite;
- an unspecified item blocks a **whole slice** (not a row);
- a row is blocked after 3 attempts and other rows depend on it;
- two authorities conflict and the order in `CONVENTIONS.md` does not settle it.

Everything else is decided under DL-65 (nearest pattern, `A-xx`) and logged in `DECISIONS.md`.

## Owner test rules (still in force)

Never launch Electron; no e2e and no app-launching specs. Headless fixture behavior specs are run and gated. A failing core test file that passes alone is a flake (heavy load); rerun the row.
