# Redesign baseline

S1-T01 (`docs/redesign/PLAN.final.md`). Recorded 2026-11-28 at S1 start commit `e081b97` on `feature/app-design-system-update`. `git diff --name-only 9cee78e e081b97` lists only `docs/` files, so the code is the same as at `9cee78e`. Environment: macOS 26.7.1, Node v24.21.0, Playwright 1.65.1, no `ffmpeg` on PATH, `KINE_FFMPEG_DIR` and `KINE_PACKAGED_APP` unset.

Failures are recorded here, not fixed. Later tasks compare their numbers with this file.

## Electron e2e

Exact command, run from the repo root (the CI form, `.github/workflows/ci.yml` runs `pnpm turbo run build e2e` with `KINE_TEST_MODE=1`):

```
KINE_TEST_MODE=1 pnpm --filter @kine/desktop build && pnpm --filter @kine/desktop e2e
```

`e2e` is `playwright test` with `apps/desktop/playwright.config.ts` (`testDir: ./e2e`, `e2e/perf/**` ignored, 1 worker). Result: build exit 0, e2e exit 0, **52 passed, 8 skipped, 0 failed** (4.9 min).

| Spec | Passed | Skipped | Failed | Note |
|---|---|---|---|---|
| `e2e/canvas.spec.ts` | 1 | 0 | 0 | |
| `e2e/engine.spec.ts` | 5 | 0 | 0 | |
| `e2e/home.spec.ts` | 1 | 0 | 0 | |
| `e2e/media.spec.ts` | 0 | 2 | 0 | skipped: `KINE_FFMPEG_DIR` is not set (`media.spec.ts:12`) |
| `e2e/onboarding-cli.spec.ts` | 5 | 0 | 0 | |
| `e2e/onboarding-providers.spec.ts` | 1 | 0 | 0 | |
| `e2e/overlay.spec.ts` | 4 | 0 | 0 | |
| `e2e/packaged.spec.ts` | 0 | 6 | 0 | skipped: `KINE_PACKAGED_APP` is not set (`packaged.spec.ts:14`); runs as `e2e:packaged` in `release.yml` |
| `e2e/recovery.spec.ts` | 5 | 0 | 0 | |
| `e2e/scenes.spec.ts` | 2 | 0 | 0 | |
| `e2e/script.spec.ts` | 1 | 0 | 0 | |
| `e2e/sheet-node.spec.ts` | 1 | 0 | 0 | |
| `e2e/shot-card.spec.ts` | 4 | 0 | 0 | |
| `e2e/shots.spec.ts` | 1 | 0 | 0 | |
| `e2e/smoke.spec.ts` | 9 | 0 | 0 | |
| `e2e/style-node.spec.ts` | 1 | 0 | 0 | |
| `e2e/thin-path.spec.ts` | 1 | 0 | 0 | |
| `e2e/ui.spec.ts` | 5 | 0 | 0 | |
| `e2e/vault.spec.ts` | 5 | 0 | 0 | |

Not run: `pnpm --filter @kine/desktop e2e:perf` (`e2e/perf/**`, separate config) and `e2e:packaged` (needs a packaged build).

## Static fixture diffs

Commands, from `apps/desktop` with the fixture server on its own port (`FIXTURE_PORT=5201 pnpm fixtures`; the default is 5180):

```
node ../../docs/kine-system-design-handoff/scripts/shot.mjs "http://localhost:5201/?fixture=<name>" out/<name>.png <w> <h>
node ../../docs/kine-system-design-handoff/scripts/diff.mjs ../../docs/kine-system-design-handoff/design/reference/png/<name>.png out/<name>.png out/<name>.diff.png 2
```

One row per entry in `apps/desktop/src/renderer/fixtures/index.ts`. Sizes from `SCREEN-MAP` (PLAN.final §3).

| Fixture | Size | Mismatch | Status |
|---|---|---|---|
| `canvas-app-view` | 1440×900 | 0.40 % (5185 px) | ≤ 2 % |
| `canvas-full-pipeline` | 3528×1560 | 0.14 % (7666 px) | ≤ 2 % |
| `canvas-node-spec` | 1480×2680 | 0.47 % (18815 px) | ≤ 2 % |
| `scene-review` | 1440×1640 | 3.29 % (77737 px) | **baseline > 2 %** |
| `scene-approve-confirm` | 1440×1640 | 0.64 % (15091 px) | ≤ 2 % |
| `scene-approved` | 1440×1640 | 3.23 % (76274 px) | **baseline > 2 %** |
| `home-a-history` | 1440×1480 | 0.27 % (5703 px) | ≤ 2 % |
| `home-a-empty` | 1440×900 | 0.29 % (3781 px) | ≤ 2 % |
| `shell-home` | n/a | not diffed | no reference PNG (used by behavior specs G4–G7) |
| `ui-dialog` | n/a | not diffed | no reference PNG (used by behavior specs G1, M7) |

The canvas and Home numbers equal the ones in `H/MIGRATION.md:237-238`. `scene-review` and `scene-approved` are above the 2 % target today; the tasks that name those screens must bring them to ≤ 2 %, and no other task may raise them.

`home-spec` has a reference PNG but no fixture entry, so it has no number yet.

## Live-seeded fixture diffs (S1-T03)

`?fixture=<name>&source=live` mounts the live `ProjectScreen` on a store seeded from the fixture data (`apps/desktop/tests/visual/README.md`). Same shot and diff commands with `&source=live` added to the URL, fixture server `FIXTURE_PORT=5203`. The static numbers measured in the same run equal the table above (S1-T03 leaves them unchanged).

| Fixture | Size | Live-seeded mismatch | Static (same run) |
|---|---|---|---|
| `canvas-full-pipeline` | 3528×1560 | 5.46 % (300457 px) | 0.14 % (7666 px) |
| `canvas-app-view` | 1440×900 | 8.14 % (105480 px) | 0.40 % (5185 px) |
| `scene-review` | 1440×1640 | 6.85 % (161691 px) | 3.29 % (77737 px) |

Each live screen rendered with no console or page errors: 9 React Flow nodes (Script, Scenes, four Sheets, three Shots), no alert. The four Sheet nodes are in the DOM but fall outside the `canvas-full-pipeline` frame (`docs/redesign/verification/S1-T03.md:39`), which is part of the high number. The live numbers are high because the live canvas is not reworked yet (expected, PLAN.final S1-T03).

## Static region diffs (S1-T04)

Region boxes come from the reference HTML with the design styles routed in (`apps/desktop/tests/visual/measure-regions.mjs`, written to `apps/desktop/tests/visual/regions/<screen>.txt`; icon boxes per region in `<screen>.icons.txt`). Commands, from `apps/desktop`, fixture server `FIXTURE_PORT=5204`, after the static shot above:

```
node tests/visual/measure-regions.mjs
bash tests/visual/regions.sh ../../docs/kine-system-design-handoff/design/reference/png/<name>.png out/<name>.png <name> -f tests/visual/regions/<name>.txt
```

No masks applied. The full-screen numbers measured in the same run equal the static table above. A region above 2 % is `baseline > 2 %`: it does not block S1; the task that names that region must bring it to ≤ 2 %, and no other task may raise it. Regions wholly outside the viewport are not written (the viewport clips the canvas-app-view and scene canvases).

| Screen | Region | Mismatch | Status |
|---|---|---|---|
| `canvas-full-pipeline` | `k-node--idea.0` | 0.88 % (742 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--script.0` | 0.35 % (399 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--sheet.0` | 0.75 % (648 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--sheet.1` | 0.15 % (103 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--sheet.2` | 0.57 % (480 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--sheet.3` | 0.70 % (515 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--scenes.0` | 0.59 % (954 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--shots.0` | 0.36 % (953 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--shots.1` | 0.38 % (997 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--shots.2` | 0.09 % (245 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--film.0` | 0.41 % (682 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--editor.0` | 1.13 % (750 px) | ≤ 2 % |
| `canvas-full-pipeline` | `k-node--planned.0` | 1.13 % (750 px) | ≤ 2 % |
| `canvas-app-view` | `k-node--scenes.0` | 1.51 % (802 px) | ≤ 2 % |
| `canvas-app-view` | `k-node--shots.0` | 0.43 % (769 px) | ≤ 2 % |
| `canvas-app-view` | `k-node--shots.1` | 0.38 % (997 px) | ≤ 2 % |
| `canvas-app-view` | `k-node--shots.2` | 0.21 % (416 px) | ≤ 2 % |
| `canvas-app-view` | `k-node--film.0` | 0.23 % (147 px) | ≤ 2 % |
| `canvas-app-view` | `k-inspector.0` | 0.37 % (986 px) | ≤ 2 % |
| `canvas-app-view` | `k-tree.0` | 1.34 % (1472 px) | ≤ 2 % |
| `canvas-app-view` | `k-ctoolbar.0` | 2.87 % (213 px) | **baseline > 2 %** |
| `canvas-app-view` | `k-minimap.0` | 0.00 % (0 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.0` | 0.74 % (639 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.1` | 0.69 % (505 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.2` | 0.57 % (481 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.3` | 0.39 % (288 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.4` | 0.73 % (547 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.5` | 0.73 % (542 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.6` | 0.36 % (94 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.7` | 0.34 % (89 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.8` | 0.38 % (98 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.9` | 0.47 % (122 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.10` | 0.54 % (141 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.11` | 0.55 % (142 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--sheet.12` | 0.36 % (95 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--failed.0` | 0.47 % (122 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--interrupted.0` | 0.54 % (141 px) | ≤ 2 % |
| `canvas-node-spec` | `k-node--planned.0` | 0.36 % (95 px) | ≤ 2 % |
| `scene-review` | `k-node--sheet.0` | 2.18 % (1488 px) | **baseline > 2 %** |
| `scene-review` | `k-node--sheet.1` | 0.50 % (275 px) | ≤ 2 % |
| `scene-review` | `k-node--sheet.2` | 0.00 % (0 px) | ≤ 2 % |
| `scene-review` | `k-node--sheet.3` | 0.00 % (0 px) | ≤ 2 % |
| `scene-review` | `k-node--scenes.0` | 16.51 % (26501 px) | **baseline > 2 %** |
| `scene-review` | `k-node--shots.0` | 6.64 % (14021 px) | **baseline > 2 %** |
| `scene-review` | `k-node--shots.1` | 5.44 % (11489 px) | **baseline > 2 %** |
| `scene-review` | `k-node--shots.2` | 3.69 % (7803 px) | **baseline > 2 %** |
| `scene-review` | `k-detail.0` | 0.35 % (2286 px) | ≤ 2 % |
| `scene-review` | `k-tree.0` | 2.31 % (2536 px) | **baseline > 2 %** |
| `scene-review` | `k-minimap.0` | 19.76 % (3895 px) | **baseline > 2 %** |
| `scene-approved` | `k-node--sheet.0` | 2.18 % (1488 px) | **baseline > 2 %** |
| `scene-approved` | `k-node--sheet.1` | 0.50 % (275 px) | ≤ 2 % |
| `scene-approved` | `k-node--sheet.2` | 0.00 % (0 px) | ≤ 2 % |
| `scene-approved` | `k-node--sheet.3` | 0.00 % (0 px) | ≤ 2 % |
| `scene-approved` | `k-node--scenes.0` | 15.95 % (25609 px) | **baseline > 2 %** |
| `scene-approved` | `k-node--shots.0` | 6.63 % (14001 px) | **baseline > 2 %** |
| `scene-approved` | `k-node--shots.1` | 5.44 % (11489 px) | **baseline > 2 %** |
| `scene-approved` | `k-node--shots.2` | 3.49 % (7364 px) | **baseline > 2 %** |
| `scene-approved` | `k-detail.0` | 0.26 % (1715 px) | ≤ 2 % |
| `scene-approved` | `k-tree.0` | 2.31 % (2536 px) | **baseline > 2 %** |
| `scene-approved` | `k-minimap.0` | 19.76 % (3895 px) | **baseline > 2 %** |
| `scene-approve-confirm` | `k-node--sheet.0` | 1.91 % (1304 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-node--sheet.1` | 0.39 % (212 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-node--sheet.2` | 0.00 % (0 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-node--sheet.3` | 0.00 % (0 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-node--scenes.0` | 2.45 % (3932 px) | **baseline > 2 %** |
| `scene-approve-confirm` | `k-node--shots.0` | 0.77 % (1632 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-node--shots.1` | 0.97 % (2044 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-node--shots.2` | 0.41 % (870 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-detail.0` | 0.09 % (591 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-dialog.0` | 0.71 % (711 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-tree.0` | 1.96 % (2151 px) | ≤ 2 % |
| `scene-approve-confirm` | `k-minimap.0` | 12.52 % (2468 px) | **baseline > 2 %** |
| `home-a-history` | `k-composer.0` | 0.56 % (1403 px) | ≤ 2 % |
| `home-a-history` | `k-hgrid.0` | 0.41 % (2700 px) | ≤ 2 % |
| `home-a-empty` | `k-composer.0` | 0.41 % (1023 px) | ≤ 2 % |
| `home-spec` | `k-hgrid.0` | not diffed | no static fixture (see above) |

`measure-regions.test.mjs` (`FIXTURE_PORT=5204 node --test tests/visual/measure-regions.test.mjs`): 3 passed (mask changes the diff only inside its box; an unstyled page fails; known box `canvas-node-spec` `k-node--sheet.0` = `48 725 280 310` in the reference and in the static fixture, ±1 px).

## Static part diffs (S2-T10f)

PLAN.final §3 rule 8, Build amendment 5. S2-T10f at `b61ddb0` plus its commit. `measure-regions.mjs` writes the part lines (`scenes-*`, `detail-*`, `dialog-part.*`) after the region lines of `regions/<screen>.txt`. Commands, from `apps/desktop`, fixture server `FIXTURE_PORT=5322 pnpm fixtures`, static shots with `shot.mjs` at the SCREEN-MAP size, no masks, no `-l`:

```
node tests/visual/measure-regions.mjs
node ../../docs/kine-system-design-handoff/scripts/shot.mjs "http://localhost:5322/?fixture=<name>" out/<name>.png <w> <h>
bash tests/visual/regions.sh ../../docs/kine-system-design-handoff/design/reference/png/<name>.png out/<name>.png <name> -f tests/visual/regions/<name>.txt
```

These are static numbers, recorded. On the three scene screens the parts are gated on live-seeded runs only (rule 8, review M3): the static `ScenePanelFixture.tsx` draws the panel over an empty canvas, so the Scenes parts there (a different node frame, and the selected row on `scene-review` and `scene-approved`) are above 2 % and the S1-T04 "bring the static region to ≤ 2 %" rule does not apply to them. `canvas-app-view` has no `scenes-head.0` and `scenes-row.0` line (wholly above the viewport). The region lines of the same run are the S1-T04 rows above.

| Screen | Part | Mismatch | Status |
|---|---|---|---|
| `canvas-full-pipeline` | `scenes-head.0` | 0.91 % (153 px) | ≤ 2 % |
| `canvas-full-pipeline` | `scenes-row.0` | 0.46 % (85 px) | ≤ 2 % |
| `canvas-full-pipeline` | `scenes-row.1` | 0.44 % (81 px) | ≤ 2 % |
| `canvas-full-pipeline` | `scenes-row.2` | 0.47 % (88 px) | ≤ 2 % |
| `canvas-full-pipeline` | `scenes-row.3` | 1.10 % (204 px) | ≤ 2 % |
| `canvas-full-pipeline` | `scenes-row.4` | 0.56 % (105 px) | ≤ 2 % |
| `canvas-full-pipeline` | `scenes-row.5` | 0.55 % (103 px) | ≤ 2 % |
| `canvas-full-pipeline` | `scenes-row.6` | 0.20 % (26 px) | ≤ 2 % |
| `canvas-full-pipeline` | `scenes-foot.0` | 0.62 % (109 px) | ≤ 2 % |
| `canvas-app-view` | `scenes-row.1` | 3.87 % (276 px) | **> 2 %** |
| `canvas-app-view` | `scenes-row.2` | 0.29 % (23 px) | ≤ 2 % |
| `canvas-app-view` | `scenes-row.3` | 1.05 % (85 px) | ≤ 2 % |
| `canvas-app-view` | `scenes-row.4` | 0.89 % (72 px) | ≤ 2 % |
| `canvas-app-view` | `scenes-row.5` | 2.15 % (173 px) | **> 2 %** |
| `canvas-app-view` | `scenes-row.6` | 1.59 % (89 px) | ≤ 2 % |
| `canvas-app-view` | `scenes-foot.0` | 1.15 % (87 px) | ≤ 2 % |
| `scene-review` | `scenes-head.0` | 11.23 % (1890 px) | **> 2 %** |
| `scene-review` | `scenes-row.0` | 13.63 % (2538 px) | **> 2 %** |
| `scene-review` | `scenes-row.1` | 12.73 % (2369 px) | **> 2 %** |
| `scene-review` | `scenes-row.2` | 11.68 % (2174 px) | **> 2 %** |
| `scene-review` | `scenes-row.3` | 4.03 % (750 px) | **> 2 %** |
| `scene-review` | `scenes-row.4` | 82.91 % (15434 px) | **> 2 %** |
| `scene-review` | `scenes-row.5` | 3.74 % (697 px) | **> 2 %** |
| `scene-review` | `scenes-row.6` | 1.26 % (162 px) | ≤ 2 % |
| `scene-review` | `scenes-foot.0` | 2.75 % (482 px) | **> 2 %** |
| `scene-review` | `detail-head.0` | 0.62 % (147 px) | ≤ 2 % |
| `scene-review` | `detail-section.0` | 0.84 % (552 px) | ≤ 2 % |
| `scene-review` | `detail-section.1` | 0.03 % (20 px) | ≤ 2 % |
| `scene-review` | `detail-section.2` | 0.25 % (324 px) | ≤ 2 % |
| `scene-review` | `detail-section.3` | 0.23 % (208 px) | ≤ 2 % |
| `scene-review` | `detail-section.4` | 0.28 % (97 px) | ≤ 2 % |
| `scene-review` | `detail-section.5` | 0.42 % (692 px) | ≤ 2 % |
| `scene-review` | `detail-foot.0` | 0.69 % (246 px) | ≤ 2 % |
| `scene-approve-confirm` | `scenes-head.0` | 1.91 % (321 px) | ≤ 2 % |
| `scene-approve-confirm` | `scenes-row.0` | 2.97 % (553 px) | **> 2 %** |
| `scene-approve-confirm` | `scenes-row.1` | 2.81 % (524 px) | **> 2 %** |
| `scene-approve-confirm` | `scenes-row.2` | 2.42 % (451 px) | **> 2 %** |
| `scene-approve-confirm` | `scenes-row.3` | 2.98 % (555 px) | **> 2 %** |
| `scene-approve-confirm` | `scenes-row.4` | 3.12 % (580 px) | **> 2 %** |
| `scene-approve-confirm` | `scenes-row.5` | 2.59 % (483 px) | **> 2 %** |
| `scene-approve-confirm` | `scenes-row.6` | 0.82 % (106 px) | ≤ 2 % |
| `scene-approve-confirm` | `scenes-foot.0` | 2.05 % (359 px) | **> 2 %** |
| `scene-approve-confirm` | `detail-head.0` | 0.18 % (42 px) | ≤ 2 % |
| `scene-approve-confirm` | `detail-section.0` | 0.16 % (107 px) | ≤ 2 % |
| `scene-approve-confirm` | `detail-section.1` | 0.00 % (0 px) | ≤ 2 % |
| `scene-approve-confirm` | `detail-section.2` | 0.10 % (129 px) | ≤ 2 % |
| `scene-approve-confirm` | `detail-section.3` | 0.11 % (98 px) | ≤ 2 % |
| `scene-approve-confirm` | `detail-section.4` | 0.09 % (33 px) | ≤ 2 % |
| `scene-approve-confirm` | `detail-section.5` | 0.08 % (129 px) | ≤ 2 % |
| `scene-approve-confirm` | `detail-foot.0` | 0.15 % (53 px) | ≤ 2 % |
| `scene-approve-confirm` | `dialog-part.0` | 0.12 % (14 px) | ≤ 2 % |
| `scene-approve-confirm` | `dialog-part.1` | 0.51 % (128 px) | ≤ 2 % |
| `scene-approve-confirm` | `dialog-part.2` | 1.17 % (78 px) | ≤ 2 % |
| `scene-approve-confirm` | `dialog-part.3` | 1.92 % (257 px) | ≤ 2 % |
| `scene-approved` | `scenes-head.0` | 11.23 % (1890 px) | **> 2 %** |
| `scene-approved` | `scenes-row.0` | 13.63 % (2538 px) | **> 2 %** |
| `scene-approved` | `scenes-row.1` | 12.73 % (2369 px) | **> 2 %** |
| `scene-approved` | `scenes-row.2` | 11.68 % (2174 px) | **> 2 %** |
| `scene-approved` | `scenes-row.3` | 77.97 % (14515 px) | **> 2 %** |
| `scene-approved` | `scenes-row.4` | 4.17 % (777 px) | **> 2 %** |
| `scene-approved` | `scenes-row.5` | 3.74 % (697 px) | **> 2 %** |
| `scene-approved` | `scenes-row.6` | 1.26 % (162 px) | ≤ 2 % |
| `scene-approved` | `scenes-foot.0` | 2.75 % (482 px) | **> 2 %** |
| `scene-approved` | `detail-head.0` | 0.70 % (167 px) | ≤ 2 % |
| `scene-approved` | `detail-section.0` | 0.82 % (537 px) | ≤ 2 % |
| `scene-approved` | `detail-section.1` | 0.02 % (15 px) | ≤ 2 % |
| `scene-approved` | `detail-section.2` | 0.25 % (324 px) | ≤ 2 % |
| `scene-approved` | `detail-section.3` | 0.23 % (208 px) | ≤ 2 % |
| `scene-approved` | `detail-section.4` | 0.28 % (97 px) | ≤ 2 % |
| `scene-approved` | `detail-section.5` | 0.29 % (106 px) | ≤ 2 % |
| `scene-approved` | `detail-foot.0` | 0.62 % (261 px) | ≤ 2 % |

Above 2 % on the two canvas screens: `canvas-app-view` `scenes-row.1` (3.87 %) and `scenes-row.5` (2.15 %). Every `canvas-full-pipeline` part is ≤ 2 %. The `canvas-app-view` Scenes node is hidden (its box lies left of the viewport), so these parts are recorded there, with the cause not analysed here.

## S6 screens: regions and parts (S6-T03)

Build amendment 6. `measure-regions.mjs` writes `regions/<screen>.txt`, `.icons.txt` and (four screens with a tab strip) `.masks.txt` for the eleven variant-A setup, Providers and Skills screens, measured from the reference DOM. Measured counts (regions, parts): `setup-a1-welcome` 3 k-fact; `setup-a2-claude-code` 2 regions, 6 parts; `setup-a3-providers` 1 region (`k-steps`), 7 parts (4 `step`, 3 `setup-row`); `setup-a4-storage` 2 regions, 5 parts; `setup-a5-ready` 1 region, 7 parts; `setup-spec` 1 region, 9 parts; `providers-list` 4 regions, 9 parts; `providers-empty` 3 regions; `providers-add-dialog` 4 regions; `skills-list-editor` 3 regions, 6 parts; `providers-skills-spec` 1 region (`k-dialog`), 8 parts. Tab-strip masks: `providers-list`, `providers-empty`, `providers-add-dialog`, `skills-list-editor` (`tabstrip 450 0 340 44` on `providers-list`).

Static region and part percents of these screens: recorded per screen by the row that adds its static view (S6-T10 to S6-T18); a screen with no static view yet is **not run**.

### S6-T10: `setup-a1-welcome` and `setup-spec` (static views added)

`shot.mjs` + `diff.mjs` + `regions.sh -f`, headless, static fixtures (`?fixture=setup-a1-welcome`, `?fixture=setup-spec`); the live `setup-a1-welcome` shot (`&source=live`) is identical to the static one.

| Screen | Region or part | Mismatch | Gate |
| --- | --- | --- | --- |
| `setup-a1-welcome` | full screen, static and live | 0.16 % (2068 px) | <= 2 % |
| `setup-a1-welcome` | `k-fact.0` | 1.23 % (451 px) | <= 2 % |
| `setup-a1-welcome` | `k-fact.1` | 1.11 % (407 px) | <= 2 % |
| `setup-a1-welcome` | `k-fact.2` | 1.10 % (404 px) | <= 2 % |
| `setup-spec` | `k-steps.0` (stepper region) | 0.14 % (78 px) | <= 2 % |
| `setup-spec` | `step.0` to `step.3` | 0.18 % (23 px), 0.16 % (21 px), 0.20 % (26 px), 0.06 % (8 px) | <= 2 % |
| `setup-spec` | full screen (rules and stepper sections only; row and key-field specimens are S6-T11 and S6-T12) | 1.41 % (31363 px), recorded | not gated |
| `setup-spec` | `setup-row.0` to `setup-row.4` | 7.14 % to 8.59 % now (the row specimens are not drawn yet) | deferred to S6-T11 |

The other nine screens' static percents are **not run** (no static view yet).
