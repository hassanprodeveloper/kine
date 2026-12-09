# FB1 slice verification (Film brain, DL-134)

Verifier: kine-verifier (Opus), worktree `close-FB1` at `96134224`. Every result below comes from a command I ran or a file I read.

## Gates
- `FIXTURE_PORT=5287 bash scripts/task-gate.sh FB1`: `ok verify pnpm verify` · `skip behavior` (the slice note has no IDs line) · `PASS gate FB1`. Guards G1–G15 PASS. The turbo cache was warm (10/10 cached), so I re-ran uncached:
- `pnpm turbo run lint typecheck test --force`: lint and typecheck green; schema 50 files passed; desktop 173 files passed; core 1 file failed. The failure was a timeout in the FB0 spike test `test/spikes/film-brain-warm.test.ts` (6183 ms against a 5000 ms limit) under parallel load. Re-run alone, `packages/core pnpm test`: **402 passed | 8 skipped files, 3493 tests passed**. This is load, not an FB1 regression (advisory 7).
- Behavior, the FB1-T03 card's IDs (DL134, DL132, DL97, DUX2; 11 files): `FIXTURE_PORT=5288 pnpm behavior …`: **35 passed**.

## Acceptance lines
- **FB1-T01a**: met.
  - `S/brain.test.ts` has the valid and invalid effort cases and the extra-key case.
  - `migrate-0024.test.ts`: 0023 film → `brain_json` `'{}'` → `DEFAULT_BRAIN` `{claude-cli, opus, medium}`; FK check empty; the v3 fixture has the column.
  - `film-brain.test.ts`: round trip; `'{}'` and `'{"model":1}'` give the default.
  - `models.test.ts`: sources, unique ids, default listed; capabilities derive from the manifest.
  - The migration SQL is `ALTER TABLE project ADD brain_json text DEFAULT '{}' NOT NULL`.
  - Model literals in FB1 non-test code appear only in `claude-cli/models.ts` (grep of the branch diff; the other hit, `skills/sources/claude/index.ts`, is FB4).
  - 08 line 54 has `modelLabels?`.
- **FB1-T01b**: met.
  - `set-brain.test.ts`: default state; `{model:'sonnet'}` merges and emits one `brain.updated` with `state:'none'`; `Bad`, `nope` and `unknown` are `invalid_request` and change nothing; a running film step gives `film_busy:`; a running studio step does not block.
  - `brain.test.ts`: `brain.options` lists labels and five efforts, omits a `not_installed` backend, and returns `default`.
  - `project-commands.test.ts`: `project.create` stores `brain`, keeps `'{}'` without it, and refuses an invalid brain while creating nothing.
  - 03 rows 76, 101, 122 and 157 state these contracts.
- **FB1-T02**: met.
  - `runner-film-brain.test.ts`: the brain model `m2`, effort from the step hint (`high`), else the brain's (`low`), and `fromFilm`. A studio step makes today's request. A brain naming another backend is not applied. `llm_run.model` is `m2`. Vision gives `llm_capability_missing` with no `llm_run`.
  - `args.test.ts`: `fromFilm` wins over the settings.
  - 08 `LlmRequest` and the `--model`/`--effort` rows are updated.
- **FB1-T03**: met.
  - `DL134-brain-dialog` (row text, Enter opens, three selects, note, Sonnet + Save sends `[{model:'sonnet'}]`, row updates, reopen shows Sonnet, Escape returns focus).
  - `DL134-new-film-brain` (default row, no `brain` key, Effort high sent as `brain`).
  - `BrainDialog.test.tsx` (running disables the fields and shows the text; free-text gives a Model textbox).
  - DL132 updated to nine; DL97 and DUX2 pass.
  - Four shots are present in `verification/FB1-T03-shots/`, dark and light; kit Modal/Dialog/Select/TextField/Button only.
  - 13 lines 5 and 98 are updated.

## Drift (spec 18 §2, 02, 03, 08, 13; DL-134)
- Code matches 18 §2 (default, provider list, model list, effort pattern, resolution order, studio/app scope, Change with `film_busy:`), 02 line 50, 03 and 08.
- The FB2-only parts of 13 and 18 §2 "UI" (context state, rebuild warning) lack a "(not built)" marker. They are listed as advisory 5: future-slice scope, not drift of FB1's work.

## Design (DL-128 blockers)
- Lens 1 accessibility: the dialog has the name "Brain"; the selects are named Provider, Model and Effort; focus returns on Escape (spec). Text reads clearly in both themes.
- Overlay surface: the dialog has a background, border, radius and padding in both shots.
- No blocker. Other findings: `FB1.advisory.md` (8 items).

## Live screenshots for the owner
None. No FB1 card names a `--live` screen, and `out/gate/FB1/*.live.png` does not exist (0 files). Card shots for sign-off, without percents (static, not diffed):
- `docs/film-brain/verification/FB1-T03-shots/film-settings-brain-dark.png`
- `docs/film-brain/verification/FB1-T03-shots/film-settings-brain-light.png`
- `docs/film-brain/verification/FB1-T03-shots/brain-dialog-dark.png`
- `docs/film-brain/verification/FB1-T03-shots/brain-dialog-light.png`

## Fix list
None.

RESULT: PASS
