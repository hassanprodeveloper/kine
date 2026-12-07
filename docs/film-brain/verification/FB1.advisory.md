# FB1 advisory findings (DL-128: none fail the slice, none become fix rows)

Design rules from `docs/ui-kit/DESIGN-CHECKS.md` (the plan has no `docs/film-brain/DESIGN-CHECKS.md`; CONVENTIONS says the kit rules apply to UI rows). No `probe.txt` exists for FB1-T03, so these numbers come from reading the committed shots at 1440×900.

1. **Rule 11 / layout, brain-dialog-{dark,light}.png**: the dialog is 400 px wide (`BrainDialog.module.css` `.modal.modal`), but the selects are about 200 px (x 560–760). The Effort note "Steps with their own effort keep it" wraps and leaves "it" alone on a second line (y ≈ 564/580). About 120 px of the dialog's right side stays empty. Fields as wide as the body, or a wider note, would fix both.
2. **Card FB1-T03 Goal (2) vs build**: the node refetches `brain.state` on mount and after Save, not on the `brain.updated` event (`FilmSettingsNode.tsx` comment at the brain block; recorded as A-FB1-T03-2 in OPEN.md). No spec line requires the event refetch. FB2 needs it once the session state changes without a Save.
3. **A-FB1-T03-1**: the dialog is disabled while any `llmRuns` entity is `running`, including studio steps. Core (`set-brain.ts`) allows those. A studio run makes the UI stricter than the command.
4. **BrainDialog Save with nothing changed** sends `film.setBrain {}` and emits a `brain.updated` (reviewer advisory 1, still present).
5. **Spec 13 `film-settings` row and 18 §2 "UI"** name the Brain row's "context state" and a "rebuild warning". Both belong to FB2 and are not marked "(not built)". FB1 shows provider · model · effort only.
6. **Stale comment**: `packages/core/src/project/migrate-0024.test.ts` line 1 says "nullable look.references_json". The test covers `project.brain_json`.
7. **Gate flake (not FB1)**: in the uncached `turbo run lint typecheck test --force` run, `packages/core/test/spikes/film-brain-warm.test.ts` (FB0-T02) timed out at 6183 ms against a 5000 ms limit while behavior specs ran in parallel. Re-run alone: `pnpm test` in packages/core passed with 402 files and 3493 tests.
8. **No live screens**: no FB1 card names a `--live` screen, so `out/gate/FB1/*.live.png` does not exist.
