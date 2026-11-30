# Plan review, cycle 3

Reviewer, 2026-11-28. I reviewed `docs/redesign/PLAN.md` (cycle 3) against `plan-review-2.md`, `LEDGER.md`, `H/design/docs/workflow-requirements.md`, `behavior-and-motion.md`, `states-and-feedback.md`, `canvas-nodes.md` and the code. Paths use the plan's abbreviations (`R/`, `C/`, `S/`, `H/`, `REF/`).

## What I checked

- **Cycle 2 findings.** I re-read each §10 answer in the task text:
  - M1: S2-T05a now restores the file automatically.
    - With `from > 0` it closes the handle, copies `bak-v<from>` back and removes `-wal`/`-shm`.
    - With `from = 0` it removes the file. Without `backup` it throws "not restored".
    - The callers guard with `if (sqlite.open)`.
    - Tests cover reopening and a second open. The steps match the code: the backup is written only when `opts.backup && from > 0 && journal.count > from` (`C/db/migrate.ts:79-81`), as one `VACUUM INTO` file (`:44-47`), and both production callers pass `backup` (`C/project/db.ts:36`, `C/app/db.ts:31-33`).
  - M2: S2-T12 keeps the node `ready` with no starter, as today (`C/commands/scene/create-videos.ts:1-2, :25`). S2-T13 adds the starter, the fixtures and `aliases.json`, and updates and runs the three e2e specs. Two problems remain in the fixture details (m1, m3 below).
  - m1 to m6: all applied. I checked the query discovery and S4-T13's new open hook in the code.
- **Coverage.** I took all 82 W/H/C/R/G/M IDs from `workflow-requirements.md` and `behavior-and-motion.md` and grepped each one in §9. None is missing. R5, R6 and W3 now map to the new tasks.
- **Spot checks that held:**
  - fake-claude chooses the fixture by the step title and resolves `<name>/aliases.json` (`tooling/fake-claude/claude.mjs:3-5, :27-46`). `slice-1/script.extract/aliases.json` is `{ "extract-5": "ok" }`.
  - `shots.spec.ts` and `shot-card.spec.ts` set no scenario (`shots.spec.ts:15-19`, `shot-card.spec.ts:84-90`). `thin-path.spec.ts:174` uses `extract-5`.
  - The single-card locators are at `thin-path.spec.ts:246-249`, `shot-card.spec.ts:145-148` and `:290-291`. `seedReadyCards(5)` is at `shot-card.spec.ts:241`.
  - Node-work starters are globbed (`C/node-work/registry.ts:22`). Queries are globbed at the top level only (`C/queries/registry.ts`, `./*.ts`).
  - Hooks are globbed (`C/project/service.ts:30-31`). `onOpen` is skipped on read-only opens (`:205`).
  - `node.retry` looks up the starter by node type (`C/commands/node/retry.ts:29-32`).
  - `look` has no order column (`migrations/project/0001_certain_lila_cheney.sql:33-46`). Look ids are ULIDs (`C/domain/subjects.ts:73`).
  - The old layout defaults are Script (0,0) and Scenes (600,0). Shots is at x 1300 with a y step of 260. Sheets start at x 600, step 380, y −560 (`C/domain/layout.ts:3-16`).
  - `S/index.ts:14` exports `./llm/script-extract`, one line per step contract. Command contracts extend `CommandMap` by declaration merging (`S/commands/map.ts:1-3`), so no central list needs editing.
  - `pnpm verify` does not run e2e (`package.json:6`).
  - The only callers of `openProjectDb` and `openAppDb` are `C/project/service.ts:151, :198`, `C/commands/project/rename.ts:34` and `C/app/app-db.module.ts:15`.
- **Scope.** No task builds the Video editor beyond the disabled node. No task submits without a press. Unspecified items are left at today's behavior.

## Findings

### MAJOR

**M1. S2-T15: the Unknown card's "Retry through `attempt.confirmUnknown`" has no safe action behind it, and the plan does not say which action it calls.**
- `attempt.confirmUnknown` has three actions: `match`, `resubmit` and `abandon` (`S/commands/attempt.ts:19`; `C/commands/attempt/confirm-unknown.ts:1-4`).
  - `match` needs a provider job id that the user types in, and the design has no field for it.
  - `resubmit` "may be charged twice". Today it sits behind an inline confirm for that reason (`R/cards/GenerationCard.tsx:356`, DL-29).
  - None of the three checks the status first.
- The design says the opposite:
  - H14: "Retry first checks status; never resubmit blindly".
  - `states-and-feedback.md:11`: "never resubmit blindly".
  - `canvas-nodes.md:36`: unknown means "check status before retrying".
- The plan builds the check-first engine only for Home (S5-T07, S5-T12). It does not map H14 to any canvas task (§9 row H14 is S5-T07 and S5-T12 only).
- So S2-T15 will do one of three things:
  - turn a one-click Retry into a blind resubmit that can bill twice;
  - invent an action;
  - keep the undrawn Resubmit/Abandon pair.
- Fix:
  - State the action. For example, a status check through the existing tracker recover path (`C/tracker/recover.ts`) or the S5-T07 mechanism, and resubmit only when the provider has no job.
  - If no status check exists for canvas cards before S5, keep today's inline resubmit confirm (DL-29) as a stated ruling, and list it for the owner.
  - Add H14 to S2-T15's IDs, with a unit or behavior test showing that Retry on an unknown card does not submit before a status check or a confirm.
  - State what happens to Abandon and to the `match` path.

**M2. S2-T15 breaks `shot-card.spec.ts` without listing it, and its parallel mark with S2-T13 is then invalid.**
- The redesigned unknown state draws only Retry. But `shot-card.spec.ts:298-318` asserts:
  - the `Unknown` badge with `card-note` "Submit not confirmed. Check status.";
  - the **Resubmit** and **Abandon** buttons;
  - the Resubmit confirm step and its Cancel;
  - the double-click guard;
  - Abandon leading to Retry.
- S2-T15's Files and Acceptance name no e2e spec. `pnpm verify` does not run e2e (`package.json:6`), so the break shows up only at the slice verifier.
- S2-T15 is marked parallel with S2-T13 (§4, both directions). S2-T13 rewrites `shot-card.spec.ts`. Once S2-T15 has to edit that spec too, their file sets are no longer disjoint (§3 rule 2).
- Fix:
  - Add `apps/desktop/e2e/shot-card.spec.ts` to S2-T15's Files. Replace the Resubmit/Abandon assertions with the M1 ruling's behavior, list the replaced assertions in the commit body, and run the spec in the acceptance.
  - Either drop the S2-T13 ∥ S2-T15 mark, or state a merge order (S2-T13 first) and make S2-T15 rebase onto S2-T13's version of the spec.
  - Also check `thin-path.spec.ts:249, :264` and `overlay.spec.ts:118`, which address `generation-card` and `card-badge`.

### MINOR

**m1. S2-T13: the fixture names `ok.json` and `invalid.json` do not match how step fixtures work.**
- The `claude-cli` backend runs with `--output-format stream-json` (`C/llm/backends/claude-cli/args.ts:21-22`). The only step fixture today is `slice-1/script.extract/ok.ndjson`: an `init` event followed by a `result` with the structured output.
- A `.json` fixture is printed as one JSON line (`claude.mjs:80-87`), and the `is_error` exit code is set only on the `.ndjson` path (`:68-78`).
- Fix: name them `scene.splitShots/ok.ndjson` and `invalid.ndjson`, copied in shape from `script.extract/ok.ndjson`.

**m2. §7, S2-T13 rollback: the description of the leftover node is wrong.**
- After a revert, a Shots node left in `preparing` does not "stay there and show Preparing". The `interrupt-stale-nodes` open hook turns it `interrupted` (`C/project/hooks/interrupt-stale-nodes.ts:9-16`).
- `node.retry` then refuses it, because the reverted build has no `shots` starter (`C/commands/node/retry.ts:28-29`, "has no work to retry").
- Fix: state the real state. Say whether it matters, or note that the orchestrator resets such nodes.

**m3. S2-T13: "the split's shot (prompt, duration) persists across relaunch" does not say what it asserts against.**
- `shots.spec.ts:109-110, :131-132` read `getByLabel('Prompt')` and `getByLabel('Duration (seconds)')` inputs on the shot card. That shot editor leaves the UI in S2-T04b (U24).
- Fix: name the check, for example the `project.snapshot` shot row, or the card's two-line prompt and duration text from the reference.

**m4. S2-T15 does not say whether sheet cards change.**
- `GenerationCard` also renders sheet takes (`R/cards/GenerationCard.tsx:352`, `isSheet`), and `sheet-node.spec.ts:116, :132` counts `generation-card` in the Sheet node. S2-T17 redraws the sheet node with "one image of the selected variant".
- Fix: state whether S2-T15's `VideoCard` swap applies only to `shot_video` cards. If sheet cards change too, list `sheet-node.spec.ts`.

## Summary

- 0 BLOCKER.
- 2 MAJOR. Both are about S2-T15:
  - M1: the Unknown card's Retry has no check-first or confirm ruling (H14, DL-29).
  - M2: the Resubmit/Abandon e2e assertions are not handled, and the parallel mark with S2-T13 does not hold.
- 4 MINOR.
- Cycle 2's majors are fixed. Coverage, the migration runner and restore, the owner gates, the discovery and barrel rules, and S4-T13's ensure hook are sound.

VERDICT: CHANGES REQUIRED
