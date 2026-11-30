VERDICT: CHANGES REQUIRED

# Review: Build amendment 5 (S2-T11a live gates; commit `b7bf763`)

Independent reviewer (Opus), 2026-11-30. Saved by the orchestrator from the reviewer's final message.

## Holds
- `cmp PLAN.md PLAN.final.md` identical; ≤ 2 % unchanged; no lint or test weakened.
- Part selectors match the reference HTML (7 `.k-srow` per Scenes screen, row 6 the 36 px "58 more scenes" row, footer "64 scenes · 1 of 64 all approved"; panels have head/body/footer and six `.k-section`, section 5 "Edit with Claude"; `k-dialog` children title/text/`k-node__line`/actions; selected rows S05, S05, S04 so `u29` lines at `scenes-row.4`, `.4`, `.3` are right).
- U29 row titles: seed sets `slugline = row.title` (`seed.ts:81`), so one `u29` mask per screen suffices.
- Citations (`bundle.css:213-215, :244, :247`, `GenerationCard.tsx:254`, `App.tsx:11`, `canvas-data.ts:198-246`, `baseline.md:141-165`, `measure-regions.mjs:398`) hold.
- Placeholders exist in the handoff (silhouettes in `REF/scene-review.html`, poster hexes in `REF/canvas-full-pipeline.html`); CSP allows `data:` images (`R/index.html:5`).
- Dependency chain S2-T11a → T11b → T12 → T13 → T14 → T15 → T17/T18 acyclic; S2-T15 depends on S2-T10f for file order.
- U29 and U31 are owner questions with "as built" safe defaults.
- Media hook in S2-T11a, harness in S2-T10f, re-verify S2-T11a after S2-T10f: correct.

## MAJOR
- **M1** (S4-T22 Acceptance ":914", U29): while U29 is open the scene screens' full-screen gate is "printed and not gated", so status bar, title bar outside the tab mask, sidebar outside `k-tree`, and the canvas body (incl. edges S2-T18 defers to S4-T22) lose their only gate. Fix: keep S4-T22 full-screen ≤ 2 % on the scene screens with measured `k-detail.0` (and `k-dialog.0` on confirm) masked; record in rule 8, A-17, U29.
- **M2** (§3 rule 8 "Placeholder media", S2-T15, S4-T09): posters are built by private `mediaUrl(…, 'poster')` (`GenerationCard.tsx:252, :393`), not `imageUrl`; `VideoCard` `poster` is `{color, shade}` (`VideoCard.tsx:29`); `POSTER` holds raw fixture hexes (`canvas-data.ts:175-186`). Fix: one resolver used by `imageUrl` and the poster variant of `mediaUrl`, in S2-T15 Files + unit test; poster colours from `POSTER`/`POSTER_SHADE` fixture data, only the silhouette fill from tokens.
- **M3** (S2 exit, S4-T15/T16): `R/fixtures/ScenePanelFixture.tsx` draws an empty canvas, so static scene-screen parts, `k-tree.0`, `k-minimap.0` can't pass. Fix: scene-screen part gates are live-seeded only (static recorded), and either add `ScenePanelFixture.tsx` to S4-T15/T16 Files with tree/minimap mounted or drop "static brought to ≤ 2 %" for scene screens.
- **M4** (S2-T11b, S2 exit, S4-T06): S4-T06 gates `detail-section.5` only on `scene-review`; the confirm-screen exception has no gating task; `stub-client.ts` `answerQuery` (S2-T11a `96fc97d`) is not in S4-T06 Files. Fix: add `scene-approve-confirm` `detail-section.5` ≤ 2 % to S4-T06; confirm seed inherits the exchange; add `R/fixtures/live/stub-client.ts` to S4-T06 Files.
- **M5** (S4-T09 Acceptance, S4-T07/T09 Files): the new live S01/S02 gate needs reference avatars (`shot_look`, S4-T07), approved takes, posters, a selected SH02 and a fixed clock; live snapshot has no `shot_look` (`seed.ts:118`); neither task lists `seed.ts`, `seed.test.ts`, `LiveFixture.tsx`. Fix: add seed files to S4-T07 (avatars) and S4-T09 (approved takes, posters, S02 selection); give S4-T09 a fixture clock override installed by `LiveFixture`, or a measured live-only mask kind for elapsed text with a unit-tested string.

## MINOR
1. "six locked sheet asset ids" → five (3 characters, 1 location, 1 prop), or "every asset id the panel shows" (§3 rule 8, S2-T11a Files, "What S2-T11a must now do").
2. §3 rule 8 "the guard keeps fixture code out of the release build" is wrong: `guard.sh` only excludes `/fixtures/` from G9 (`:9`, `:109`); release exclusion is `App.tsx:11`; the setter ships in `GenerationCard.tsx`. Fix the citation; add a unit or grep check that the setter is only called under `R/fixtures/`.
3. S2-T10f `livemasks` test asserts Shots `count` lines on `canvas-full-pipeline` only; extend to the three scene screens and `canvas-app-view`.
4. U31 ghost row: all five references draw it (not only the pipeline artboard); under the U31 default it is not built, so add it as a measured live-only exception S4-T22 prints.
5. S2 exit wording: the whole Scenes region is *recorded*; only `scenes-row.6` is `not rendered`.
6. S2-T10f Parallel: S2-T11a's unmerged commit edits `apps/desktop/tests/visual/README.md`, which S2-T10f owns; state merge order (S2-T10f first) and the rebase.
7. §8.1: U30 is still LEDGER-only and the table jumps U29 → U31; move U30 in or note why.
8. Placeholder load timing: `data:` SVG `<img>` decodes async; require `shot.mjs` / `measure-regions --live` to wait for `img.complete`/`decode()` on live runs, or assert it in S2-T11a acceptance.
9. S2-T11b gated list: "`.4` and `.5` (selected row with its `u29` mask)" holds only on `scene-approve-confirm`; on `scene-approved` `.4` is unselected. Split per screen.
10. S2-T15 seed S03 `preparing`: say the three preparing cards use the same row recipe as S2-T15's `preparing` unit test.
