# FB2 slice verification (Film session, DL-135)

Verifier: kine-verifier (Opus), worktree `close-FB2` at `b3080c37`. Every result below comes from a command I ran or a file I read.

## Gates
- `FIXTURE_PORT=5291 PLAN_DIR=docs/film-brain bash scripts/task-gate.sh FB2`: `ok verify pnpm verify` · `skip behavior` (the slice note has no IDs line) · `PASS gate FB2`.
  - `verify.log`: turbo 10/10 successful, 4 cached. The tests ran uncached: schema 50 files passed; desktop 174 files passed; core 415 passed and 8 skipped. Guards PASS.
- `FIXTURE_PORT=5293 bash scripts/task-gate.sh FB2-T05 --no-verify`: `ok behavior 17 passed (4 files)` (DL135-brain-context, DL134-brain-dialog, DL134-new-film-brain, DL132-film-settings) · `PASS`.

## Acceptance lines
- **FB2-T01**: met.
  - Golden test: `film-context.test.ts:124`. I read the diff of `99b45831`: the refactor is mechanical, so the output is byte-identical.
  - `pack.test.ts`: order, no lessons, stable hash, a per-part hash change, lesson, treatment and scene override not hashed, and rules + profile only for an empty film.
  - `STANDING_RULES` has the role sentence verbatim and imports `FILM_GUIDE_INSTRUCTION`.
  - Advisory 4 and 5.
- **FB2-T02**: met.
  - The migration `0025_brain_journal.sql` has both tables, the checks, the index and the five `llm_run` columns. `migrate-0025.test.ts` covers NULL old rows, the FK check and the v3 fixture.
  - `usageOf` maps the recorded result line `{4, 188, 5647, 5789}`, which I checked against `schema-stream.ndjson`. The lifetime is 1 h; the test also covers 5 m and a missing field.
  - `journal.test.ts`: ordered paths, `turnCost`, and no UPDATE or DELETE.
  - `runner-journal.test.ts`: replay, token columns, the user/assistant turns, studio is fresh, four turns on a retry, NULL tokens.
- **FB2-T03**: met.
  - `steps/session.test.ts`: an inline map of every step; the seven checks and `studio.refinePrompt` are fresh; `film` on a studio or app step throws.
  - `warm-gate.test.ts`: the gate is closed, and the warm cases give the expected modes.
  - Conformance `suite.ts:197`: resume with another schema, and `session_missing`. It runs on fake replay, fake session and the claude-cli fake CLI.
  - `run.test.ts:167`: `--resume`, no `--session-id`, the same system text.
  - `runner-chunks.test.ts:109`: chunks are `fresh`.
- **FB2-T04a**: met. `runner-session.test.ts` has 14 cases: one session with resume and identical system text, guide changed, model changed, no overlap with fresh steps and chunks running in parallel, stopped, session_missing, token limit, idle, lessons only in the step message, CLI updated, and no stale mark after a second invalid output. `summary.test.ts` checks the 2,000-character limit, newest step first, and one line per step.
- **FB2-T04b**: met.
  - `reset.test.ts`: a warm session gives reset, one journal turn and one event; a second call gives none and no event; a running film step gives `film_busy`.
  - `brain-state.test.ts`: the FB1 values; totals {12, 8, 80, 20}; ratio 0; NULL tokens give `null`; a stale session gives its reason.
  - Spec 03 lines 122 and 157 are updated.
- **FB2-T05**: met.
  - The DL135 spec covers the row text, the Context values and 82 %, Cancel sending nothing, Reset sending one `brain.reset {}`, the row reading "Reset", the button disabled, and focus returning on Escape.
  - `BrainDialog.test.tsx:59,67` covers "not reported" and the disabled states.
  - The Guide and Style tests show the note for `warm` and not for `none`.
  - The store slice exists with its test.
  - All six shots are present, dark and light.
- **FB2-T06**: met, branch B (kept replay).
  - `DECISIONS.md` has no FB0-T02 result. Line 17 reads "FB2-T06: kept replay: FB0-T02 not recorded".
  - The Q-FB-2 note is in place, and 18 §4.7 line 112 has the status line.
  - Commit `1408d02b` touches only the three docs files; `warm-gate.ts` is unchanged (false/null).
- **FB2-T07**: met. `session.ts:178–187` reads the latest session. `runner-session.test.ts:147` asserts `context reset` in the row and the event.

## Drift (spec 18, 02, 03, 08, 13; DL-134 to DL-137)
- The code matches DL-135 (1)–(7), 18 §3, §4.1–§4.7 (the reason order in `reasonFor` follows line 95), 03 `brain.updated`, `brain.reset` and `brain.state`, and 13 line 98.
- The vendor-neutral modules (`llm/brain/*`, the runner session path, `commands/brain`, `queries/brain-state`) name no vendor.
- Two wording points in the spec are minor and are advisory 6 and 7. Neither changes what a reader would predict about the build.

## Design (DL-128 blockers)
- **Lens 1 accessibility:** the dialog is named "Brain". The confirmation is `alertdialog` "Reset context?". The buttons are named. Focus returns on Escape (spec). Text reads clearly in both themes.
- **Overlay surface:** the Brain dialog and the Reset confirmation both have a background, a border or shadow, a radius and padding in the dark and light shots.
- No blocker. The other findings are in `FB2.advisory.md` (10 items).

## Live screenshots for the owner
None. No FB2 card names a `--live` screen, and `out/gate/FB2/*.live.png` does not exist (0 files). The card shots for sign-off are static and not diffed, so they have no percents:
- `docs/film-brain/verification/FB2-T05-shots/brain-row-dark.png`, `brain-row-light.png`
- `docs/film-brain/verification/FB2-T05-shots/brain-context-dark.png`, `brain-context-light.png`
- `docs/film-brain/verification/FB2-T05-shots/reset-confirm-dark.png`, `reset-confirm-light.png`

## Fix list
None.

RESULT: PASS
