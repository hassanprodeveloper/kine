# Review 2: Build amendment 3 (PLAN.final.md, uncommitted) and the no-app-launch owner rule

Reviewer: independent plan reviewer (`H/agents/reviewer.md`). Input: `git diff docs/redesign/PLAN.final.md`, `docs/redesign/reviews/plan-amendment-3-review.md`, `docs/redesign/LEDGER.md:97-107`, and the code cited below. The app was not run. No test was run.

## What I checked

- **File state.** `cmp docs/redesign/PLAN.md docs/redesign/PLAN.final.md` prints nothing (identical). MAJOR 3 of review 1 is resolved.
- **Review 1 findings:**
  - MAJOR 1 (count check): resolved. §3 rule 4 (`PLAN.final.md:76`) exits 1 only for a non-zero count that differs from the reference. A zero count gives `not rendered` and no gate until the rendering task. S2-T10c has a zero-count test that names the four missing selectors (`:388`). I checked the seed: `R/fixtures/live/seed.ts:126-133` has only Script, Scenes, Sheets and Shots content.
  - MAJOR 2 (off screen): resolved by option (a), new rule 6 (`:78`), with an S2-T10c test and a verification-file listing (`:389`, `:398`). The rule also fits the code. `flow.ts:10,15` uses `fitView` with `maxZoom: 1`, so at scale 1 (which rule 4 and S2-T19 require) fitView has already placed every node inside the pane. A node can then be lost only under an overlay such as `.k-statusbar` (`StatusBar.tsx:16`), and rule 6 catches that. If the nodes do not fit, the scale drops below 1 and rule 4 exits 1. Neither case passes silently. Review 1's sheet.3 arithmetic left this interaction out, so `off screen` regions are less likely than it suggested.
  - MAJOR 3: resolved (above).
  - MINOR 1: resolved. §3 task format (`:58`) defines "verification only". S2-T14, S2-T15, S2-T16 and S2-T17 (`:459, :477, :497, :517`) use it. S2-T10c's Parallel line (`:401`) keeps only S2-T19. S2-T19's Files do not touch `tests/visual/`.
  - MINOR 2: resolved. Rule 5 (`:77`) limits W8 findings to `canvas-full-pipeline` and `canvas-app-view`.
  - MINOR 3: resolved. S4-T22 (`:821`) adds a canvas body diff with an `offset mismatch` failure, synthetic tests, the plan-gap rule and Files. S2-T18 (`:532`) says edges between boxes are covered only by unit and C3 tests until then.
  - MINOR 4: resolved. S2-T19 (`:543`) adds a fixture spec for scale 1 on both live-seeded canvas screens.
- **Owner rule ↔ LEDGER.** §3 (`:49-54`) matches `LEDGER.md:106`. It blocks e2e, `e2e:perf`, `e2e:packaged` and `launchApp()` specs, and keeps headless Chromium gates. Citations hold: `live-app.ts:22` is the `electron.launch` line; `measure-regions.mjs:12` imports `chromium`; `tsconfig.node.json` includes `e2e` and `tests`, so "edited specs typecheck" is a real gate under `pnpm verify`. `grep -l launchApp tests/behavior/*` gives exactly `C1-zoom-range`, `C3-selection-edge` and `C4-marquee-select`, as §3 says.
- **Fallback per task.** S2-T11a, S2-T11b, S2-T12, S2-T13, S2-T14, S2-T15, S2-T16, S2-T17, S2-T18, S2-T19, the S2 and S4 exits, S5-T21 and S6-T05 each name a headless replacement: a core test, a renderer unit test or a fixture spec. Each also says the edited specs typecheck. App-only steps (the relaunch in S2-T11a) are deferred. Nothing is marked passed and no test is deleted (`:54`). Rows that are not named (S2-T10, already verified; S6-T03 "re-run live") fall under the general §3 rule, which is acceptable.
- **No other regressions.** Coverage, IDs and dependency order are unchanged apart from the edges listed. No task depends on a later one. U28 and A-17/A-18 still match review 1's checks.

## Findings

### MAJOR 1: the plan's own behavior command still launches Electron (§3 line 46 and the owner-rule paragraph, every slice exit)

§3 gives the behavior command as `pnpm --filter @kine/desktop behavior --grep "<ID>"` (`:46`). `playwright.behavior.config.ts` has `testDir: './tests/behavior'` with no `testIgnore`. The three live specs live in that same folder, and their titles start with the ID (`C1-zoom-range.spec.ts:19` "C1 wheel zoom…", `C3-selection-edge.spec.ts:25` "C3 …", and the M4 test at `C1-zoom-range.spec.ts:44`). So:

- `behavior --grep "C1"`, `"C3"` or `"M4"` runs a `launchApp()` spec and starts Electron.
- "every fixture behavior spec" at the S2/S4/S6 exits has no command that leaves out the live specs. A plain `pnpm behavior` runs all three.
- The new `<ID>-<slug>.fixture.spec.ts` files share their ID with the kept live file, so a grep on the ID matches both.

The §3 paragraph says which specs must not run but not how to avoid running them. A builder or verifier who follows the plan literally breaks the owner rule, and the owner has already been interrupted by exactly this twice (LEDGER `:97`, `:106`).

Fix: name one mechanism in §3 and give it an owner. For example, `playwright.behavior.config.ts` gets `testIgnore` for files that import `live-app` (or for a list kept next to `live-app.ts`) unless `KINE_LIVE_APP=1`. That is a harness edit owned by S2-T10c or a small new harness task, with a test that `behavior --list` shows no live spec by default. Alternatively, give every live test a `@live` tag and require `--grep-invert @live` in the §3 command and the exit lines. Then change line 46 to match.

### MAJOR 2: the headless replacements name live-seeded fixtures that do not exist, and no task owns creating them (S2-T11b, S2-T14, S2-T15, S2-T17; §3 rule 5)

`LIVE_SEEDS` (`R/fixtures/live/seed.ts:126-133`) has only `canvas-full-pipeline`, `canvas-app-view` and `scene-review`, and `seed.test.ts:10` pins exactly those three keys. The amendment's replacement checks rely on:

- `?fixture=scene-approve-confirm&source=live` (S2-T11b, R3/R4/R6/G1, `:423`);
- `?fixture=scene-approved&source=live` (S2-T14, R5/C5/W20, `:463`);
- `?fixture=canvas-node-spec&source=live` (S2-T15 W24/C13, `:485`; S2-T17 W13/G2, `:521`; and rule 5's `canvas-node-spec` case).

None of those tasks lists `R/fixtures/live/seed.ts` or `seed.test.ts` in its Files (checked: S2-T11b, S2-T14, S2-T15, S2-T17). The live-seeded visual gates on these screens already existed before this amendment, so the gap is older. But the no-Electron fallback now makes these fixtures the only gate for R3, R4, R6, G1, R5, C5, W20, W24, C13, W13 and G2. As written, each builder must either stop (plan gap) or add a seed outside its Files. Either way, the "named headless replacement" cannot be built as named.

Fix: add the missing seeds, each from its static fixture data, to one task's Files. That can be a small harness task before S2-T11b, or explicit additions to the first task that needs each seed (S2-T11b: `scene-approve-confirm` and `scene-approved`; S2-T15: `canvas-node-spec`). Also add `seed.test.ts` to that task's Files, extend its key list, and require the snapshot schema to parse each new seed.

### MINOR 1: `regions.sh -l` cannot tell "outside the viewport" from "not rendered" (S2-T10c tests, §3 rule 4)

The S2-T10c test "a region with no live line is cut at the reference box in both images" (`:396`) covers both regions outside `.react-flow__viewport` and node regions that are `not rendered`. Rule 4 says a gating task "fails it if the region is `not rendered`", but only `measure-regions.mjs` knows that. `regions.sh` would print an ordinary percent at the reference box. Fix: write a `<name> not-rendered` line in `.live.txt`, and have `regions.sh -l` print `not rendered` for that region instead of a percent.

### MINOR 2: the canvas body box may not be a rectangle (S4-T22)

The body is "the reference artboard clipped to the part that … lies inside the live `.react-flow` pane and outside `.k-statusbar` and every other element over the pane". Removing an overlay from the middle or an edge of a rectangle can leave a shape that is not a rectangle, and `regions.sh` and `crop.mjs` take one box. Fix: say the body is the largest axis-aligned rectangle left after the clip, or that overlays inside it are masked in both crops (with the shift from rule 3).

## Notes (not findings)

- The uncommitted LEDGER and `docs/behavior-and-motion.md` changes are outside this amendment, as review 1 noted.
- Rule 6 plus `fitView maxZoom:1` makes `off screen` on the seeded canvas unlikely at scale 1. The S2-T10c verification listing is still the right safety net.

VERDICT: CHANGES REQUIRED
