# Shot assist plan: write one shot's prompt, fix issues with Claude (DL-131)

Owner request 2026-12-06. Same plan layout and workflow as `docs/ui-kit/` (DL-65, DL-66). Runner `scripts/plan-run.sh`. Not yet in `docs/process/active-plan`: the ui-kit plan is still running; switch the line when ui-kit U10 closes (or the owner says), on a branch cut from the ui-kit branch.

Abbreviations: `R/` = `apps/desktop/src/renderer/`, `K/` = `R/ui/kit/`, `SA/` = this directory, `C/` = `packages/core/src/`.

## Goal

In the shot video inspector (DL-124): (1) a shot with no prompt gets a "Write prompt" button; (2) every lint or Check issue can be fixed by Claude with one press, with Undo. Claude already finds these issues, so it fixes them.

Spec: DL-131 in `docs/spec/README.md`, `03-api-contract.md` `shot` row, `08-llm-backends.md` §7 (`shot.writePrompts`, `shot.fixIssues`), `13-ui.md` Prompt and Pre-flight rows. Read DL-131 first.

## Slices (vertical: engine → command → UI → specs)

| Slice | Covers | Rows |
|---|---|---|
| [SA1](tasks/SA1.md) Write prompt for one shot | `shot.writePrompts {shotIds?}`, "Write prompt" in the inspector | 2 |
| [SA2](tasks/SA2.md) Fix issues with Claude | step and command `shot.fixIssues`, Fix / Fix all, override confirm | 3 |

5 rows, about 6 cards after the cut. Engine work is test-first (`packages/core`, `packages/schema`).

## Order

```
SA1-T01 ─ SA2-T01 ─┬─ SA1-T02
                   └─ SA2-T02 ─ SA2-T03
```

SA1-T01 and SA2-T01 both edit `packages/schema/src/commands/shot.ts`, so they run one after the other. SA1-T02 and SA2-T02 touch different renderer files and may run in parallel (stagger starts 60 s).

## Gates

Per row: `bash scripts/task-gate.sh <ID>` green. Slice close: `kine-verifier`, `bash scripts/plan-run.sh --close <slice>`. No e2e, never launch Electron (owner rule). Cut cards with `bash scripts/plan-run.sh --cut <slice>`.
