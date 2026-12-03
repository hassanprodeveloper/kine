# Film workflow runbook

Same model as `docs/redesign/RUNBOOK.md` (DL-65, DL-66): **a script orchestrates; models only build, review and verify.** The runner is `scripts/plan-run.sh` (V0-T09, done); it reads this plan from `docs/process/active-plan`.

## Run rows (the owner, in a plain terminal)

```
bash scripts/plan-run.sh V0-T01 V0-T02 V0-T03     # in card order (lane A)
bash scripts/plan-run.sh V13-T11 V13-T12          # second terminal (lane B), disjoint files
```

Per card: a worktree `.worktrees/<ID>` from the branch; a headless `kine-builder` builds and commits; `task-gate.sh` is the result; a headless `kine-reviewer` writes `FW/verification/<ID>.md`; on PASS the row is rebased, fast-forwarded and recorded in `FW/LEDGER.md`; on FAIL the same builder session resumes (3 attempts, then blocked). Tokens go to `out/run/usage.tsv`.

Stops and answers: `--answer <ID> "<text>"` for NEEDS_CONTEXT (rulings also go to `DECISIONS.md`); `--finish <ID>` after resolving a rebase conflict. One row at a time per lane; at most two lanes (README §4). Rows of different slices never mix in one command.

## Start a slice (new step; the redesign had no equivalent)

For V3 to V11 the plan holds rows, not cards. Before the first row of a slice runs:

1. Read `FW/verification/V<previous>.md` and `OPEN.md` for what changed.
2. `bash scripts/plan-run.sh --cut V<n>` runs `kine-planner` on `FW/tasks/V<n>.md` to cut one card per row (card format below), grounded in the code as it is then. Questions come back in the planner's report, are batched, asked once (`docs/process/question-protocol.md`), and answered in `DECISIONS.md`.
3. Commit the cards (`docs(film-workflow): cut V<n> cards`). Only then run the rows.

## Card format

```
#### <ID> <Title>
- Goal: …
- Files: …                       (new files marked "(new)"; tests listed)
- Depends on: …
- Refs: spec sections / DL rows / handoff patterns
- IDs: …                         (behavior spec IDs)
- Data/IPC: …                    (new commands, queries, tables, migrations; or none)
- Acceptance: …                  (testable headless; no demo mode while V1 is paused)
- Docs: …
- Parallel: …
```

## Close a slice

```
bash scripts/plan-run.sh --close V<n>
```

Docs sync, then the Opus `kine-verifier` over the slice's cards (gates, every acceptance line, drift), then the owner: signs off the live screenshots and new `A-xx` rows, copies the slice token totals into the LEDGER table, and logs the slice to Traject (one task per slice, from the real commits).

## Owner test rules (unchanged)

Never launch Electron; no e2e. Headless behavior specs run and gate. A core test file that fails under load and passes alone is a flake; rerun the row. Demo mode is for the owner's own manual tryout of the built app, never for a gate.

## Stop and ask the owner only when

- a row would delete or rewrite user data, or needs a force-push;
- an unspecified item blocks a whole slice;
- a row is blocked after 3 attempts and other rows depend on it;
- two authorities conflict and `CONVENTIONS.md` order does not settle it (first case: the handoff lines in `handoff-requests.md`).

Everything else is decided under DL-65 (nearest pattern, `A-xx`) and logged in `DECISIONS.md`.
