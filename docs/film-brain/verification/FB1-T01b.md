# FB1-T01b review

Gate: `out/gate/FB1-T01b/summary.txt` is `PASS gate` (verify ok). There is no probe.txt and no screens, because this card has no UI. The desktop-UX pass does not apply: no renderer or main-window files changed.

## Checks
- `film.setBrain`: `commands/film/set-brain.ts:24-48` meets the card.
  - It merges the payload over `readBrain`.
  - It validates the backend against the registry and the model against `capabilities().models`, except for `free-text`.
  - It checks effort through `BrainEffortSchema` (`schema/commands/film.ts`).
  - It refuses with the `film_busy:` prefix while a `film`-scope step has a running `llm_run`. This check and the `writeBrain` plus `brain.updated` emit are in the same `open.tx`.
  - Meta matches the card.
  - Tests exist in `set-brain.test.ts`: model change, invalid cases, busy film, studio step not blocking.
- `brain.updated` (`schema/events/brain.ts`) is registered in the events index. FB1 always emits `none`, 0, 0.
- `brain.state` (`queries/brain-state.ts`) is on the project stream and returns the FB1 empty session, totals all 0, and `lastHitRatio` null.
- `brain.options` (`queries/brain-options.ts`) is on the app stream. It skips `not_installed` backends, uses `modelLabels[id] ?? id`, and returns `DEFAULT_BRAIN` as `default`.
- `project.create` takes an optional `brain` (`commands/project/create.ts`, `project/service.ts`). It is validated before anything is created. Without it `brain_json` stays `'{}'`.
- Docs: the 03 rows for line 76, `film.setBrain`, `brain.state`/`brain.options` and `project.create` were updated in the same commit.
- FB-R5: no vendor names in the new files.
- Boundaries: no data-model or IPC change beyond the Data/IPC line. The baseline file is untouched.
- Copy and behavior specs: no user-visible copy changed, apart from the `film_busy:` error text, which is new. I did not grep `apps/desktop/tests/behavior`, because no existing copy or shared component was touched.

## Advisory
- Files outside the card's list: `walkthrough/manifest.ts`, `rig.testlib.ts`, `walkthrough.test.ts`, `docs/film-workflow/WALKTHROUGH.md`, `schema/events/events.test.ts`. They keep the walkthrough coverage and event-schema tests green, so they are needed. The commit body should say so (plan gap).
- `validateBrain` lives in `set-brain.ts` and `project/create.ts` imports it from there. A shared helper would be cleaner, but this is not a failure.
- The `rig.testlib.ts` change registers a `fake` backend. The card does not name this file.

RESULT: PASS
