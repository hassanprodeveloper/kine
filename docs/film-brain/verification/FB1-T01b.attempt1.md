# FB1-T01b verification

Non-UI card. The diff touches no renderer or main-window code, so the desktop-UX pass, shots and probe do not apply. Gate: `out/gate/FB1-T01b/summary.txt` is `PASS` (`verify` ok; behavior skipped, the card has no IDs).

## Checks
- `film.setBrain` (`packages/core/src/commands/film/set-brain.ts`)
  - Merges the payload over `readBrain` and validates backend and model through `validateBrain` (set-brain.ts:13-20).
  - Effort is checked by `BrainEffortSchema` in the payload schema.
  - The busy check and the write run in one `open.tx`, and the `film_busy:` refusal checks `llm_run` rows with `status='running'` against the `scope:'film'` steps (set-brain.ts:37-41).
  - `brain.updated` is emitted in the same transaction with `state:'none'`, `estTokens:0`, `turns:0`.
  - Meta matches the card.
- `brain.state` (`queries/brain-state.ts`): the project stream returns the empty session, zero totals and `lastHitRatio:null`.
- `brain.options` (`queries/brain-options.ts`)
  - App stream. It skips backends whose `detect()` status is `not_installed`.
  - Labels use `modelLabels?.[id] ?? id`. `default` is `DEFAULT_BRAIN`.
  - No vendor names appear (FB-R5).
- `project.create {brain?}` (`commands/project/create.ts`, `project/service.ts`)
  - Validation runs before anything is created.
  - `brain_json` is `'{}'` when `brain` is absent.
- Schema files and index registration are present. The walkthrough manifest and rig gained `film.setBrain` and `brain.state`, with a test, so the walkthrough stays complete. This is a small addition outside the card's Files, but it is required by the existing completeness test.
- Tests: `set-brain.test.ts`, `brain.test.ts` and `project-commands.test.ts` cover the acceptance cases. The gate is green. I did not re-run it.
- Grounding: no new external values. Assumptions A-FB1-T01b-1 to -4 are recorded in OPEN.md.
- Copy and behavior specs: no user-visible copy and no shared component changed, so no behavior specs are affected.

## Findings
- Important: Acceptance says "A reader of 03 alone predicts the four contracts."
  - `docs/spec/03-api-contract.md:157` lists `brain.options {}` in the row heading, but the body never gives its result. The result is `{providers: {id, displayName, models: {id,label}[] | 'free-text', effortLevels: string[]}[], default: BrainSettings}`, app stream, installed backends only. That shape appears only in OPEN.md (A-FB1-T01b-4).
  - The card's Docs line requires it ("`brain.options`" in the 03 rows).
- Minor: the `brain.updated` row (03:76) does not say that FB1 always emits `state:'none'` with zero numbers. This is optional.

## Advisory
None.

## Fix list
1. In `docs/spec/03-api-contract.md` line 157, describe `brain.options {}`: app stream, the result shape above, installed backends only (`detect()` is not `not_installed`), `default` is `DEFAULT_BRAIN`.

RESULT: FAIL
