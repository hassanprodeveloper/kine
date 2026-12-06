# Shot assist conventions (every task)

Derived from `docs/ui-kit/CONVENTIONS.md` (kit controls only, token spacing, role selectors, shots, report) and `docs/film-workflow/CONVENTIONS.md`; where this file is silent, those apply.

- **Spec first:** DL-131 is the rule. A builder who finds the spec wrong stops with a question (`docs/process/question-protocol.md`); the parent runs `kine-spec-change`.
- **Test-first** for `packages/core` and `packages/schema`: write the failing test, quote its output, then the code.
- **LLM steps** follow `C/llm/steps/define.ts`, `shot-write-prompts.ts` and `take-revise.ts`; vendor code stays in `C/llm/backends/`. Step tests use the recorded-fixture pattern of the neighbouring `*.test.ts`; no live Claude call in a gate.
- **Claude only on press (DL-50):** nothing here runs on open, on select or on a timer.
- **UI:** kit controls only; Fix and Write prompt are kit `Button`s with a busy state; the confirm is a kit `AlertDialog`; the undo toast is the existing Toast with its action. Disabled with the existing "Claude unavailable" note when the backend is.
- **Behavior specs** select by role and accessible name, run on the fixtures server (`pnpm fixtures`, stub client in `R/fixtures/live/stub-client.ts`).
- **Commit:** one per card, `<type>(shot-assist): <task-id> <title>`. Stage only your files. No AI attribution.
- **Report:** `SA/verification/<ID>.report.md`, committed in the row commit: commands run with output, spec lines checked.
