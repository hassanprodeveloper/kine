# Review: Build amendment 4 (reference framing, partly shown nodes)

Scope: the uncommitted diff of `docs/redesign/PLAN.final.md` (§3 rule 7, the rule 6 pointer, S2 exit, new S2-T10e, S2-T11a, S2-T11b, S2-T13, S2-T14, S2-T17, S2-T18, S4-T06, S4-T22, §5, A-17, and the Build amendment 4 table). Input: `docs/redesign/verification/S2-T10c.md`. Nothing was run in Playwright or Electron, and nothing was built.

## What I checked

- `cmp docs/redesign/PLAN.md docs/redesign/PLAN.final.md`: the two files are identical.
- The reference pans are as quoted. Line 13 of `REF/canvas-full-pipeline.html` has `left:60px;top:80px` (with `.k-canvas` `inset:0`). `REF/canvas-app-view.html:13` has `left:-1604px;top:-150px`. `REF/scene-review.html`, `scene-approve-confirm.html` and `scene-approved.html` (`:13`) have `left:-1100px;top:60px`. `canvas-node-spec` and the Home references have no `.k-canvas` (grep count 0), so the "absolutely positioned first child" criterion gives exactly the five view files.
- `H/design/components/bundle.css:198`: `.k-canvas{position:relative;overflow:hidden;…}`. Confirmed.
- `measure-regions.mjs:111`: `clip()` clips to the viewport only. Confirmed.
- The panes match the committed regions:
  - `canvas-app-view`: `k-inspector.0 1120 44 320 828` gives a pane of `240,44,880,828`.
  - The scene screens: `k-detail.0 1020 44 420 1568` gives `240,44,780,1568`.
  - `canvas-full-pipeline`: `SCREENS` is `3528×1560` and `.k-canvas` is `inset:0`, which gives `0 0 3528 1560`.
- The expected classes follow from the regions files and the S2-T10c live numbers:
  - Shots flow x = 1640 and Scenes flow x = 1160 (canvas-full-pipeline reference box minus 60). On `canvas-app-view` that puts Shots at x 276 and Scenes at −204..156, so Scenes is hidden.
  - `shots.0` R = `276 0 828 214` and `shots.2` R = `276 658 828 242`. Cut to the pane, V = `276,44,828,170` and `276,658,828,214`. `shots.1` is full.
  - On the scene screens, Shots V = `780,y,240,320`, the Sheets (x 0..220) are hidden, and Scenes `300 104 360 446` is full.
  - The `k-dialog` box (`490 711 460 218`) crosses the Shots S02 and S03 crops on `scene-approve-confirm`.
  - The minimap, toolbar and zoom boxes cross Shots S03 on `canvas-app-view`.
- Live layout: S2-T10c's `dx` of 1664 and 1160 imply a live pane origin of `240,44`, so the claim "live pane = reference pane" holds for `canvas-app-view` and the scene screens.
- The import pattern exists: `R/onboarding/DoneStep.tsx:9` imports `../../../resources/…?raw` from outside `src/renderer`. The `import.meta.glob` path `../../../../tests/visual/regions/` from `R/fixtures/live/` resolves to `apps/desktop/tests/visual/regions/`.
- `R/fixtures/live/LiveFixture.tsx:14-15` is the typed `{ x: 60, y: 80, zoom: 1 }`. `R/canvas/live/flow.ts:41-52` holds `setOpeningViewport` / `openingViewProps`.
- Fixture specs under the new view:
  - C1 `emptyPoint` = pane + `24,88` (`C1-zoom-range.fixture.spec.ts:28-31`), which is x 264, left of Shots at 276. It stays empty.
  - C4 fits the view and zooms out before it drags (`C4-marquee-select.fixture.spec.ts:21-27`).
  - G6 and M8 only `goto` `canvas-app-view`.
  - M4: `M4-no-node-animation.spec.ts` uses the static `canvas-full-pipeline`.
- Parallel marks: S2-T13 (core, tooling and e2e files), S2-T05, and S2-T06 / S2-T07 (core) are disjoint from the S2-T10e files.
- Owner rules (LEDGER 2026-11-29: no Playwright specs, no Electron, no build in verification, session only):
  - S2-T10e runs no spec. It says "not run (owner rule)" and its verification gate is `pnpm turbo run lint typecheck test && bash scripts/guard.sh` plus `node --test tests/visual/*.test.mjs`. The last of these is the headless visual tooling the S2-T10c verifier already used and that LEDGER keeps.
  - No other changed row adds a spec run, an Electron launch or a verification build.
- No typed boxes:
  - The opening view is read from the generated, committed view file.
  - The numbers in rule 7 are expected values that a test asserts against the measurement, the same pattern as Build amendment 2.
  - The `LiveSeed.viewport` fallback is pinned to the view file by `seed.test.ts`.
- Scope is narrow. `canvas-full-pipeline` and `canvas-node-spec` are unchanged. The non-`-l` output and screens with no view file are asserted unchanged. No product code changes beyond the fixture opening view.

## Findings

### MAJOR 1: `dx dy` against an artboard-clipped reference box is not `0 0`, so S2-T10e's own acceptance cannot be met as written (§3 rule 7 "Opening view", S2-T10e Acceptance)

Rule 7 says that with the view file "every live node on `canvas-app-view` and the scene screens has `dx dy` = `0 0`". The S2-T10e test asserts "`0 0` as `dx dy` on every node line" for `--live canvas-app-view`. The definitions don't support that:
- `dx dy` = live origin − reference origin (`measure-regions.mjs:13`).
- The live box is the raw `getBoundingClientRect` (`collectLive`, `measure-regions.mjs:228,242`), not clipped.
- The reference box is clipped to the artboard (`clip()`, `:111`).

For `k-node--shots.0` on `canvas-app-view`, R = `276 0 828 214`, while the live box under the new view is `276 -106 828 320`. So `dy` = −106, not 0. The same happens to any node whose reference box is clipped at the top or left edge.

S2-T11a, S2-T11b and S2-T14 make a non-zero `dx dy` a failure or an expected `0 0`. The builder would therefore hit a red test and either stop or invent a definition.

**Fix:** state in rule 7 how `dx dy` is computed on screens that have a view file. For example, use the live box clipped to the screenshot with the same `clip()` before subtracting R. That gives `0 0` for `shots.0` and `.2` and keeps the partial V boxes as written. Add `shots.0` to the S2-T10e test as the case that proves it.

### MINOR 1: `.k-zoom` is not in the over-pane list that rule 7 points to (§3 rule 6 / rule 7)

Rule 7 builds `over` lines from "the rule 6 list". That list is `.k-statusbar` plus the §3 outside-viewport list (title bar, `k-detail`, `k-dialog`, `k-inspector`, `k-tree`, `k-ctoolbar`, `k-minimap`, `k-composer`, `k-hgrid`), and it has no `.k-zoom`. Yet the S2-T10e acceptance expects `k-zoom` `over` lines.

The S2-T10c verifier accepted `.k-zoom` in `OVER_PANE` (`measure-regions.mjs:189`) but noted that the plan does not name it. **Fix:** add `.k-zoom` to the §3 list, citing the S2-T10c verification.

### MINOR 2: Framing shifts along an unclipped axis are only "reported", and `hidden` lines drop the box (§3 rule 7; S2-T14, S2-T17, S2-T18, S4-T22)

A partial region is cut at `V_ref` and `V_live` independently. Take a Shots node on a scene screen that is 10 px lower: V_live = `780,114,240,320` against V_ref = `780,104,240,320`. The sizes match and the content matches, so the region passes at ≤ 2 %. Only `dx dy` reveals the shift.

The plan treats that offset inconsistently:
- Rule 7 says a non-zero offset is "a framing finding, which the verifier reports".
- S2-T11a and S2-T11b say it fails the task.
- S2-T14, S2-T17, S2-T18 and S4-T22 say nothing.

In addition, a `hidden` line carries no `x y w h dx dy`, so a hidden node that drifted elsewhere outside the pane leaves no trace on that screen.

**Fix:**
- Rule 7: on a screen with a view file, |dx| or |dy| > 1 px on any line fails with `framing mismatch`. This applies to full, partial and hidden lines (after MAJOR 1's clip).
- Keep `x y w h dx dy` on `hidden` lines.

### MINOR 3: The silent fallback in `regions.sh -l` is not closed (S2-T10e)

The S2-T10c verifier noted that a missing `-l` file silently falls back to reference-box crops (`regions.sh:53`, `[ -f "$live" ]`). Rule 7 relies on `-l` to keep `hidden` regions out of the gate and to cut partial regions at V. With a mistyped path, those regions would be cut at their artboard-clipped reference boxes in both images and could pass unnoticed.

**Fix:** S2-T10e already edits `regions.sh`. Make `-l` with a missing file exit 2, and add a test for it.

### MINOR 4: File order between S2-T10e and S2-T15 (and S2-T17 on the fallback path) is not stated (S2-T10e Parallel / S2-T15 Depends on)

S2-T15 edits `measure-regions.mjs` and `measure-regions.test.mjs` and records file order only against S2-T10c. S2-T10e edits the same two files. S2-T15's "Parallel: none" prevents a concurrent build, but nothing says which goes first.

S2-T17 adds a seed to `seed.ts` and `seed.test.ts`. That is the same pair S2-T10e's fallback edits, and S2-T17's dependency on S2-T10e is "verification only".

**Fix:** add "S2-T10e (file order: `measure-regions.mjs` and its test)" to S2-T15. Add "file order for `seed.ts`/`seed.test.ts` if S2-T10e took the fallback" to S2-T17, as S2-T11a already does.

### MINOR 5: "Intersects" needs to mean positive area (§3 rule 7, `over` lines)

`k-detail` (`1020 44 …`) on the scene screens and `k-inspector` (`1120 44 …`) on `canvas-app-view` share an edge with the pane. The expected `over` lists exclude them. That holds only if an intersection needs a positive overlap.

**Fix:** state "overlap of positive area" so the builder does not have to choose.

### MINOR 6: The S2-T14 record-only ruling on `scene-approved` cites a gate that runs earlier (S2-T14 Acceptance)

"Not gated here: S2-T11b gates that screen's full screen." S2-T11b is built and verified before S2-T14, so S2-T14's change on that screen (the drawn "Generate videos" row button) has no gate on `scene-approved` until S4-T22.

The Scenes region there is full, at matched framing, so it can be gated (≤ 2 %) with no new mechanism. **Fix:** either gate the Scenes region on `scene-approved` in S2-T14, or reword the reason to "gated by S4-T22's full screen".

### MINOR 7: Spec list wording (S2-T10e Acceptance)

"The C1, C4, M4, G6 and M8 fixture specs that open `canvas-app-view`": there is no M4 fixture spec on `canvas-app-view`. The M4 assertions sit in `C1-zoom-range.fixture.spec.ts` (S2-T19), and `M4-no-node-animation.spec.ts` uses the static `canvas-full-pipeline`. **Fix:** say "C1 (with its M4 assertions), C4, G6 and M8".

VERDICT: CHANGES REQUIRED
