# Review 2: Build amendment 4 (reference framing, partly shown nodes)

Scope: the uncommitted revision of `docs/redesign/PLAN.final.md` (§3 rules 5, 6 and 7 and the outside-viewport list, S2-T10e, S2-T11a, S2-T11b, S2-T13, S2-T14, S2-T15, S2-T17, S2-T18, S4-T06, S4-T22, §5, A-17, the Build amendment 4 table and the new "Review of Build amendment 4" table), against `docs/redesign/reviews/plan-amendment-4-review.md`. Nothing was run in Playwright or Electron, and nothing was built.

## What I checked

- `cmp docs/redesign/PLAN.md docs/redesign/PLAN.final.md`: the files are identical. `git diff --stat` shows the same 104 changed lines in each.
- **MAJOR 1 (`dx dy` against a clipped reference box): resolved.**
  - Rule 7 now defines a *framed screen* as one whose view-file `pane` is not the whole artboard. On a framed screen, `--live` clips the raw live box with the same `clip()` (`measure-regions.mjs:111-114`, which returns null when nothing is left) before it subtracts `R`, and it writes `clip(L)` as `x y w h`.
  - I recomputed the named expected line `k-node--shots.0 276 0 828 214 0 0 vis 276 44 828 170 276 44 828 170`:
    - `regions/canvas-app-view.txt` has `k-node--shots.0 276 0 828 214`.
    - `regions/canvas-full-pipeline.txt:8` puts Shots S01 at flow y 0 with h 320. On `canvas-app-view` the page y is 44 − 150 + 0 = −106, so raw L = `276 -106 828 320`.
    - `clip(L)` = `276 0 828 214`, so `dx dy` = `0 0`.
    - `V_live` = L ∩ pane `240,44,880,828` = `276 44 828 170`. `V_ref` = R ∩ P gives the same box.
    - The line matches the stated format (`vis`, then `V_live`, then `V_ref`).
  - The empty-`clip(L)` case is covered: it sets the `framing` flag.
  - `canvas-full-pipeline` is not framed (its pane is the 3528×1560 artboard). It keeps `240 44`, and S2-T10e asserts its output is unchanged.
- **MINOR 1 (`.k-zoom` missing from the over-pane list): resolved.** `k-zoom` is in the §3 outside-viewport list, citing `OVER_PANE` (`measure-regions.mjs:189`, confirmed).
- **MINOR 2 (framing shifts only reported; hidden lines lose their box): resolved.**
  - Rule 7 makes a shift over 1 px on any full, partial or hidden line of a framed screen fail with `framing mismatch`, and says this applies to every task that runs `-l` there. Rule 5 now defers to it.
  - `hidden` lines keep `x y w h dx dy`.
  - S2-T11a, S2-T11b, S2-T14, S2-T17, S2-T18 and S4-T22 all state that a `framing mismatch` fails.
  - S2-T10e tests a 2 px pan on a full, a partial and a hidden line.
- **MINOR 3 (silent `-l` fallback): resolved.** S2-T10e makes `-l` with a missing file exit 2 and has a test for it. The current silent fallback is confirmed at `regions.sh:53` (`[ -f "$live" ]`).
- **MINOR 4 (file order): resolved.**
  - S2-T15 Depends on now lists S2-T10e (file order: `measure-regions.mjs` and its test).
  - S2-T17 lists the `seed.ts`/`seed.test.ts` fallback order.
  - S2-T10e's Parallel line excludes S2-T11a, S2-T11b, S2-T15 and S2-T17.
- **MINOR 5 (meaning of "intersects"): resolved.** Rule 7 says an overlap must have positive area. S2-T10e tests that an edge-sharing box gives no `over` line and no `overmask`.
  - In the reference HTML, `k-tree` sits in `.k-sidebar` (x 0–240) and `k-statusbar` sits below the pane (pane bottom at 872). Both share only an edge with the pane, so no `over` line is missing from the expected sets.
- **MINOR 6 (S2-T14 cites an earlier gate): resolved.** S2-T14 gates the full Scenes region on `scene-approved` at ≤ 2 %.
  - That region (`300 104 360 446`) crosses neither `k-minimap` (`256 1484 …`) nor `k-zoom` (`880 1558 …`), so it is full, as the plan says.
- **MINOR 7 (spec list wording): resolved.** The list now reads "C1 (with its M4 assertions), C4, G6 and M8".
- **Expected classes, re-derived from the regions files:**
  - On `canvas-app-view`, `k-minimap`, `k-ctoolbar` and `k-zoom` each overlap the visible part of Shots S03 (`276,658,828,214`) with positive area. Shots S01 overlaps none of them.
  - On `scene-approve-confirm`, `k-dialog` (`490 711 460 218`) overlaps the visible parts of Shots S02 and S03 (`780,486/868,240,320`). On the scene screens, `k-minimap` and `k-zoom` overlap the pane but no Shots visible part.
  - Scenes on `canvas-app-view` (`0 0 156 340`) and the Sheets on the scene screens (x 0–220) lie wholly left of the pane at x 240, so they are hidden.
- **Citations spot-checked:**
  - `C1-zoom-range.fixture.spec.ts:29-30`: `emptyPoint` = pane + `24,88`.
  - `C4-marquee-select.fixture.spec.ts:24-26`: Fit, then Zoom out.
  - `LiveFixture.tsx:14-15`: the typed `{ x: 60, y: 80, zoom: 1 }` and its comment.
  - `measure-regions.mjs:13`: the `dx dy` definition.
  - `measure-regions.mjs:111`: `clip()`.
  - `regions.sh:53`: the silent fallback.
- **Owner rules (LEDGER 2026-11-29):**
  - The revision adds no Playwright run, no Electron launch and no verification build.
  - S2-T10e still says "not run (owner rule)" for the fixture specs. Its gate stays `pnpm turbo run lint typecheck test && bash scripts/guard.sh` plus `node --test tests/visual/*.test.mjs`.
  - The review log row states that nothing in this revision runs.
- **Nothing else breaks:**
  - Rule 5 and rule 7 agree on `canvas-app-view` (framing, not a W8 finding).
  - §5 and A-17 cite the view file and `overmask`.
  - S4-T22 fails its run on `framing mismatch` and does not gate `hidden` regions.
  - No task depends on a later one: every new edge points to S2-T10e, which depends only on S2-T10c and S2-T19.

## Findings

### MINOR 1: A shift toward a clipped artboard edge shows only in `w h`, which no check reads on `hidden` lines (§3 rule 7, Offset)

`dx dy` is the origin of `clip(L)` minus the origin of `R`. When a node is clipped at the artboard's left or top edge, a live shift toward that edge leaves the origin at 0. The shift then changes only the clipped width or height.

Example: Scenes on `canvas-app-view` is clipped at both the left and top edges (`0 0 156 340`). Panned 5 px left, it gives `0 0 151 340` with `dx dy` = `0 0`.

The other classes are still covered:
- Partial lines catch the shift through the `V_live`/`V_ref` size check.
- Full lines are never clipped.
- A whole-screen pan still trips the full lines (Shots S02 on `canvas-app-view`, Scenes on the scene screens).

So the gap is only a single hidden node drifting toward a clipped edge. That is the case MINOR 2 of the first review wanted to leave a trace, and W8 layout tests cover node placement anyway. The S2-T10e 2 px test can also be met by panning away from the clipped edge.

**Fix:** in rule 7, also set `framing` on a framed screen's hidden line when the `w` or `h` of `clip(L)` differs from `R` by more than 1 px. Alternatively, state that the 2 px test must pan toward the clipped edge as well. Not blocking.

VERDICT: APPROVED
