# Redesign plan

Planner, cycle 5, 2026-11-28 (revised from `docs/redesign/reviews/plan-review-1.md`, `plan-review-2.md`, `plan-review-3.md` and `plan-review-4.md`; every finding is answered in §10). Branch `feature/app-design-system-update` at `9cee78e`. HOME_VARIANT = A.
Inputs: `docs/redesign/ANALYSIS.md` (with `A1-code.md`, `A2-docs.md`, `A3-gap.md`), `docs/redesign/LEDGER.md` (Decisions log), `docs/redesign/reviews/plan-review-1.md`, `docs/redesign/reviews/plan-review-2.md`, `docs/redesign/reviews/plan-review-3.md`, `docs/redesign/reviews/plan-review-4.md`, `docs/kine-system-design-handoff/` (read-only). Paths: `R/` = `apps/desktop/src/renderer/`, `C/` = `packages/core/src/`, `S/` = `packages/schema/src/`, `H/` = `docs/kine-system-design-handoff/`, `REF/` = `H/design/reference/`.

## 1. Goal and scope

Goal, in order:
1. Rework the implemented canvas to the approved design and workflow (`H/design/docs/workflow-requirements.md`, `behavior-and-motion.md`, `canvas-nodes.md`, `REF/canvas-*.html`, `REF/scene-*.html`), including the data-model changes the workflow needs, with one tested forward migration.
2. Sync every project doc with the design and the shipped code.
3. Build the canvas features the design specifies that are not built yet, with the new design.
4. Build Home generation, variant A only (`REF/home-a-*.html`, `REF/home-spec.html`, `H/design/docs/home-generation.md`).
5. Build first-run setup, variant A (the wizard, `REF/setup-a*.html`, `REF/setup-spec.html`), the Providers page and the Skills page (`REF/providers-*.html`, `REF/skills-list-editor.html`, `H/design/docs/onboarding-setup.md`, `providers-and-skills.md`), slice S6 (Build amendment 6; PROMPT-2 goal 6, SETUP_VARIANT = A).
6. Polish: light theme, accessibility, motion and performance audit, full regression (slice S7; it was S6 before Build amendment 6).

Out of scope:
- The Video editor (W7) beyond the static, disabled node.
- Home variant B (`home-b-*.html`): not built, no task.
- Setup variant B (`setup-b-checklist.html`, `setup-b-complete.html`): not built, no task (SETUP_VARIANT = A).
- Everything in §8 Unspecified: left as it behaves today, listed for the owner.
- Autopilot of any kind (W21, C13).

## 2. Constraints carried from the LEDGER decisions log

- PROMPT-2 and the handoff briefs override `AGENTS.md` where they conflict (LEDGER 2026-11-28, guideline conflicts). `AGENTS.md` rules that do not conflict still apply: grounding, one Conventional Commit per task, `bash scripts/guard.sh`, no AI attribution, the `kine-spec-change` mechanics for spec changes.
- The handoff is the only design authority. The plan therefore **opens with a docs/DL task (S2-T01)** that supersedes the conflicting decision-log rows and the `AGENTS.md` source order before any code depends on them (LEDGER, "Authority conflict (A2)").
- Builders get only their brief and task; questions come back in the builder's report and the orchestrator re-dispatches (LEDGER). Tasks below therefore state every ruling a builder needs.
- Traject logging per slice is the orchestrator's delegated step after the slice verifier passes; no task here does it.
- Owner questions Q1–Q9 block individual tasks only (LEDGER, Phase A). They appear in §8 with a safe default; the one task that cannot proceed without an answer is marked **BLOCKED**.

### Rulings on process conflicts

| Conflict | Ruling |
|---|---|
| Builder brief: commit subject `<task-id>: <title>`. `.githooks/commit-msg` rejects any subject that is not a Conventional Commit. | Subject is `<type>(<scope>): <task-id> <title>`, for example `feat(core): S2-T09 approve one scene`. Body lists the IDs satisfied. Both rules hold. |
| `H/MIGRATION.md` sits inside the read-only handoff folder, but it is the earlier migration agent's status file (edited by commit `67cbd09`), not design authority. A2 §1.10 lists its rows as fixes. | S3-T08 adds a superseded banner and corrects the rows A2 lists. No other handoff file is edited. The owner may veto (listed in §8.3). |
| PROMPT-2 puts the scene review panel, approval and the Shots node in "remaining features" (S4), but the live app already has list approval, Create videos and a shots sub-canvas. Replacing them in S4 would leave S2 and S3 with a half-old workflow. | S2 replaces the implemented flows end to end (per-scene approval in the live panel, Generate videos with the Claude split, the Shots strip on the root canvas). S4 holds only what has no implementation at all (Edit with Claude, chaining, Generate drafts, Finalize, take approval, Film, Editor, Idea, outline, minimap, inspector, keys, sheet side panels). |

## 3. Shared conventions for every task

**Standard gates (every task, run from the repo root):**
- `pnpm verify` (turbo lint including `design:lint` = `lint-tokens.mjs` + `lint-motion.mjs`, typecheck, unit tests, build, then `bash scripts/guard.sh`). The baseline lint warning at `apps/desktop/src/main/media-protocol.ts:78` is the only accepted warning.
- No test deleted, skipped or loosened unless the task names it and replaces it **in the same commit** with a test of the new behavior for the same flow. No threshold raised.

**UI gates (every task that changes rendered UI):**
- `pnpm --filter @kine/desktop fixtures` (port 5180), then `node H/scripts/shot.mjs "http://localhost:5180/?fixture=<name>[&source=live]" out/<name>.png <w> <h>` and `node H/scripts/diff.mjs REF/png/<name>.png out/<name>.png out/<name>.diff.png 2`. Region checks use `apps/desktop/tests/visual/regions.sh` with the region boxes from `apps/desktop/tests/visual/regions/<name>.txt` (created in S1-T04). Target: **≤ 2 %** on every named screen or region, both static (`?fixture=<name>`) and live-seeded (`&source=live`, S1-T03).
- Screen sizes (SCREEN-MAP): canvas-app-view 1440×900, canvas-full-pipeline 3528×1560, canvas-node-spec 1480×2680, scene-review / scene-approve-confirm / scene-approved 1440×1640, home-a-history 1440×1480, home-a-empty 1440×900, home-spec 1480×2300.
- Behavior tests: `pnpm --filter @kine/desktop behavior --grep "<ID>"` (headless Chromium; the config's `webServer` starts `pnpm fixtures`, `playwright.behavior.config.ts`; no Electron build is needed). One spec file per ID, named `apps/desktop/tests/behavior/<ID>-<slug>.spec.ts`. **App-launching specs** are the spec files that start Electron: they import `./live-app` (`launchApp()`, `tests/behavior/live-app.ts:22`) or `_electron` from `playwright`. Today eight files hold app-launching tests: `C1-zoom-range`, `C3-selection-edge`, `C4-marquee-select`, `G6-home-tab-not-closable` (`:23`) and `M8-panel-dialog-instant` (`:49`) through `live-app.ts`, and `C7-live-lod-script-scenes`, `G8-window-min-and-bounds` and `H10-hover-proxy-cap` through direct `_electron` (`C7-live-lod-script-scenes.spec.ts:4`, `G8-window-min-and-bounds.spec.ts:5`, `H10-hover-proxy-cap.spec.ts:5`). G6 and M8 are mixed files: they also hold fixture tests (`G6-home-tab-not-closable.spec.ts:5`, `M8-panel-dialog-instant.spec.ts:5-8, :68`). App-launching titles start with the same IDs as fixture tests (for example `C1-zoom-range.spec.ts:22` and the M4 test at `:47`), so a `--grep` alone cannot leave them out. S2-T10d moves the app-launching tests of the mixed files into their own `<ID>-<slug>.app.spec.ts` files and makes `playwright.behavior.config.ts` put every app-launching file in `testIgnore` unless `KINE_LIVE_APP=1` is set. No agent sets the flag in this run (owner rule below). From then on the command above, a bare `pnpm --filter @kine/desktop behavior` ("every fixture behavior spec") and `--list` never start Electron. **Until S2-T10d is merged**, agents use only the LEDGER's mandatory command (LEDGER 2026-11-29, S2-T10 merge): `cd apps/desktop && pnpm behavior $(grep -LE "live-app|launchApp|_electron|electron\.launch|out/main" tests/behavior/*.spec.ts)`. It also leaves out the fixture tests of the two mixed files until they are split. Agents never run a bare `behavior` or a `--grep` before then.
- Electron e2e (`apps/desktop/e2e`, `pnpm --filter @kine/desktop e2e`): not run in this run (owner rule below).

**e2e skipped (owner rules, LEDGER 2026-11-29: "no agent launches Electron", then "skip e2e and build the product faster (code review and verification will be kept)"; Build amendment 3).** For the rest of this run no builder, verifier or slice verifier starts the Electron app, and nothing is kept for a later batch: there is no deferred list. **Not run:** every Electron e2e spec (`apps/desktop/e2e/*`, `pnpm --filter @kine/desktop e2e`, `e2e:perf`, `e2e:packaged`) and every app-launching behavior spec (above). **Still run, by every task's verifier and every slice verifier, as before:** `pnpm verify` (lint with both design lints, typecheck, which covers `e2e` and `tests` through `apps/desktop/tsconfig.node.json`, unit tests, build, guards), every fixture behavior spec (headless Chromium, the default `behavior` run), and the visual scripts `shot.mjs`, `diff.mjs`, `regions.sh` and `measure-regions.mjs` including `--live` (headless Chromium on `?fixture=<screen>&source=live`, `measure-regions.mjs:12`). Code review and per-task and slice verification do not change. Builders skip the test-mode Electron build (`KINE_TEST_MODE=1 pnpm --filter @kine/desktop build`) unless a fixture needs it; `pnpm verify` still runs its own build. Every clause in this plan that runs or passes an e2e spec, runs a behavior spec "on the live app", moves a spec "to the live app", writes or extends a live-app spec, or has a slice verifier run e2e or app-launching specs is replaced by these rules:
1. **Headless replacement.** Each behavior the clause asserts is checked headless in the same commit, and the verification file names the check per assertion. A check is one of: a renderer unit test (`*.test.tsx`, vitest) on the live component with a stubbed bridge; a core command or query test (`packages/core`, with `tooling/fake-claude` scenarios where an LLM step runs; an app restart is a close and reopen of the same project directory); a main-process unit test (`apps/desktop/src/main/*.test.ts`); or a fixture behavior spec on `?fixture=<screen>&source=live`. "On the live app" in a task row means on the live-seeded fixture. A fixture spec for an ID that already has a spec file is a new file `<ID>-<slug>.fixture.spec.ts`; an ID with no spec yet uses the file name the row gives. No new spec imports `./live-app` or `_electron` (S2-T10d's `.app.spec.ts` files only receive tests moved out of mixed files). A live-seeded screen exists only when `LIVE_SEEDS` (`R/fixtures/live/seed.ts`) has it; the task that first needs a new seed or seed change lists `seed.ts` in its Files and, in the same commit, extends `seed.test.ts` (its key list, and a parse of the new seed with the project-snapshot schema) and `LiveFixture.tsx` where the seed needs UI state or a screen the fixture does not set yet (S2-T11a, S2-T11b, S2-T17, S4-T13, S4-T14, S5-T11a, S5-T15). A row that needs a seed its Files do not give is a plan gap: the builder stops and reports it.
2. **e2e and app-launching specs are not written, extended or moved.** Where a row says to write, edit, extend or move one, only the headless replacement is written. The one exception is S2-T10d, which moves the app-launching tests out of the two mixed files, unchanged, so the per-file ignore keeps their fixture tests. Such a spec is edited only where the task's own change would otherwise break `pnpm verify` or a grep in the task's acceptance (for example a renamed command type), and each such edit is listed in the commit body. None is deleted (they stay in the repo, unrun) and none is reported as passed: the verification file says "not run (owner rule: e2e skipped)" for each spec the row names.
3. **Not covered.** An assertion that no headless check can make (the real Electron window, the main↔engine process wiring, the packaged build) is written in the task's verification file as "not covered (owner rule: e2e skipped)". §9 "Not covered (owner rule: e2e skipped)" lists every known one for the final report. No threshold is raised and no test is deleted under this rule.

**Rules every builder follows (from `H/agents/builder.md`, repeated where a task depends on them):** `k-*` classes and tokens only, copied from the named reference HTML; lucide icons through `R/shell/icons.tsx` with SCREEN-MAP keys; copy strings exactly as in the reference; nothing UNSPECIFIED is built; no data-model or IPC change outside the task's "Data/IPC" line.

**Task format:** ID · title · goal · files · depends on · refs · IDs · data/IPC · acceptance · docs · parallel. "Parallel" names tasks it may run beside. A task is marked parallel with another only when (1) neither depends on the other, directly or through a chain, and (2) their file sets, including every file that mounts or registers the new code, are disjoint. A dependency written "X (verification only: …)" lets the task be built before X merges, on disjoint files, but its named gates are judged only after X merges; it is still a dependency, so the two tasks are not parallel under this rule. Schema/migration tasks never run in parallel (one schema owner, `docs/process/parallel-work.md`; ANALYSIS R11). Files marked "(new)" do not exist yet; every other named file exists at `9cee78e`. Behavior spec files named in a task are new unless the task says "moved" or "extended".

**Discovery and barrels (where new code must be registered).**
- Found by glob, no list to edit: commands `C/commands/<ns>/<name>.ts` (`C/commands/registry.ts:20`, pattern `./*/*.ts`), LLM steps `C/llm/steps/<name>.ts` (`C/llm/steps/registry.ts`), node-work starters `C/node-work/<type>.ts` exporting `starter` (`C/node-work/registry.ts:22`).
- Queries are found only at the top level: `C/queries/<name>.ts` exporting `query` (`C/queries/registry.ts`, pattern `./*.ts`). A new query is therefore always a top-level file such as `C/queries/scene-detail.ts`; helpers may sit in a folder of the same name (as `project-snapshot.ts` + `project-snapshot/`).
- Barrels that need one `export *` line per new schema file: `S/commands/index.ts` (new `S/commands/<ns>.ts`), `S/queries/index.ts` (new `S/queries/<ns>.ts`), `S/events/index.ts` (new `S/events/<ns>.ts`), and `S/index.ts` for each new `S/llm/<name>.ts` (as `S/index.ts:14` does for `./llm/script-extract`). Each task that adds such a file lists its barrel.
- A barrel line counts as a shared file under the parallel rule. Two parallel tasks that both add a barrel line state a merge order; the second merge keeps both lines and changes nothing else (an orchestrator merge step, not builder work).

**Glyphs with no SCREEN-MAP key (ruling for every UI task, Q16).** `SCREEN-MAP.md` says to stop on an unlisted key. The plan answers that stop once here: a glyph listed in §8.1 Q16 is **not rendered** (no icon, no substitute, as the live code does today per `H/MIGRATION.md:221`). The region gate treats it by masking: S1-T04 records the box of every `svg.k-icon` inside each region, and a task may mask only boxes whose glyph is in the Q16 list, naming each masked box and its glyph in its verification file. The masked region must still be ≤ 2 %. The only other masks allowed are the Script node's "Duplicate as new version" footer button box while Q3 is open (S2-T16, S4-T22). The unknown video card needs no mask: its one control is the drawn refresh glyph (S2-T15, review 4 M1 and m1).

**Second project tab (tab-strip mask, Q19, Build amendment 2).** Every reference with a title bar (`canvas-app-view`, `scene-review`, `scene-approve-confirm`, `scene-approved`, `home-a-history`, `home-a-empty`) draws two open projects: Home, then "Card Film", then "The Last Ferry" (active on the canvas and scene screens, inactive on Home). The app opens one project at a time (G6 partial, ANALYSIS §1.1 row 3, A3 G6, Q-1-89), so the live project tab sits in the slot the reference gives "Card Film". Ruling: on **live-seeded** runs of those six screens, every diff that touches the screen's **tab-strip box** masks it: the title-bar region, any other region that crosses it (for example `k-node--shots.0` on `canvas-app-view`, clipped to the region by `crop.mjs`) and every full-screen diff. The box is measured, never typed (§5): S2-T10b extends `measure-regions.mjs` to write `regions/<screen>.masks.txt` with one line `tabstrip <x> <y> <w> <h>`, the union of the boxes of every `.k-tab` after the first (Home) in the reference's tab strip, and `regions.sh -m <masks file>` adds that box to every region it runs. Gates read the box from that file. The box differs per screen because the brand cell does: `width:240px` on `canvas-app-view` and the three `scene-*` screens, `width:280px` on `home-a-history` and `home-a-empty` (the live `TitleBar` has the same `cellWidth` prop, `R/shell/TitleBar.tsx:32,40`). With `.k-tab` `min-width:170px` (`H/design/components/bundle.css:78`) the expected boxes are `410,0,340,44` (canvas and scene screens; the S2-T10 verifier measured the same box from the reference geometry, `docs/redesign/verification/S2-T10.md`, title-bar attribution) and `450,0,340,44` (Home). These numbers are only the expected values that S2-T10b's test asserts. On Home the active tab is Home (280-450), outside the box, so its accent underline stays gated. Static runs stay unmasked, because the static fixtures draw both tabs. The masked diff must still be ≤ 2 %, and the live tab strip is checked by behavior instead: the G6 live check (under the e2e-skip rule, the S2-T10d port `G6-home-tab-not-closable.fixture.spec.ts` on the live-seeded `canvas-app-view`, with the Home-screen step on the static `shell-home` fixture) asserts the tabs `['Home', '<project>']`, Home without a close control, that closing the project tab goes Home, and (from S2-T10b) that the project tab carries `k-tab--active` and Home does not on the project screen, and the inverse on Home. On canvas and scene screens the live active tab sits inside the box, so the verifier's visual review checks its label, close glyph and accent underline. This rule covers every diff on those six screens: the "(tab-strip mask, §3, Q19)" notes on task rows are reminders only, and a row without one is not an exception. If the owner answers Q19 with multi-project tabs, the task that builds them removes this mask.

**Live node regions (live node box, Build amendment 3).** The reference artboards draw the canvas at a fixed origin: in `REF/canvas-full-pipeline.html` the node layer sits at `left:60px;top:80px`, so the Script node at flow x 380 is at page `440,80` (`regions/canvas-full-pipeline.txt:2`). The live screen draws the same flow positions through the app chrome and the React Flow viewport transform: the S2-T16 verifier measured `matrix(1,0,0,1,220,305)` and the live Script node at `840,349` (`docs/redesign/verification/S2-T16.md`). Cropping both images at the reference box therefore measures the offset, not the node (Script: 6.34 % masked at `440,80`, 0.84 % at the live box). Ruling: on **live-seeded** runs, a region whose live element sits inside `.react-flow__viewport` (every `k-node--*` region and anything inside a node) is cut from the reference at its reference box (`regions/<screen>.txt`) and from the live shot at the **live box** of the same selector and index. The live box is measured from the live DOM, never typed: S2-T10c adds `measure-regions.mjs --live <screen>`, which opens `?fixture=<screen>&source=live` at the SCREEN-MAP size and writes `out/visual/<screen>.live.txt` (`<name> <x> <y> <w> <h> <dx> <dy>`, plus the flag `off` for an off-screen box, rule 6; one line per such region that has a live element, `dx dy` = live origin − reference origin; one line `<name> not-rendered` per such region with no live element, rule 4; generated on every run, never committed), and `regions.sh -l <live file>` reads it. Regions whose element is outside the viewport (title bar, `k-detail`, `k-dialog`, `k-inspector`, `k-tree`, `k-ctoolbar`, `k-minimap`, `k-zoom`, `k-composer`, `k-hgrid`; `k-zoom` is the zoom pill drawn over the pane, which the S2-T10c verifier accepted in `OVER_PANE`, `measure-regions.mjs:189`, `docs/redesign/verification/S2-T10c.md` rule 6 row; review of Build amendment 4, MINOR 1) and every static run keep the same box in both images, as before. Rules:
1. The live crop has the reference box's width and height, at the live box's origin. A live box whose width or height differs from the reference by more than 1 px fails that region with `size mismatch` (a real node difference, not an offset).
2. Masks that belong to the region's content (Q16 glyph boxes from `*.icons.txt`, the Script "Duplicate as new version" box) move with it: in the live crop they are shifted by `(dx, dy)`.
3. Screen-fixed masks (the tab-strip box, `*.masks.txt`) stay in page coordinates. Where a moved region crosses one, the box is masked in each crop at its own place and also at its place in the other crop (shifted by `−(dx, dy)` in the reference crop and by `+(dx, dy)` in the live crop), so both crops carry the flat colour on the same pixels.
4. `--live` exits 1 if the viewport scale is not 1, if the page does not render, or if a selector has **one or more** live elements and their count differs from the reference count. A selector with **no** live element writes one `<name> not-rendered` line per reference index, and `regions.sh -l` prints `<name> not rendered` for that region in place of a percent (no crop, no percent; review 2 of Build amendment 3, MINOR 1), so a region at the reference box and a region with no live node can never be confused. The region is reported `not rendered` in the script output and the verification file. It is not gated until the task that renders that node (for example `k-node--idea.0` until S4-T14, `k-node--film.0` and `k-node--editor.0` until S4-T13, `k-node--planned.0` until the task that renders it), as today. A task that gates a region it must render fails it if the region is `not rendered`. A region whose live elements come in another order than the reference fails its diff; the builder stops and reports it (plan gap) and never reorders boxes by hand. **Spec-sheet exception (`canvas-node-spec`).** Its reference is a specimen page, and its node-state specimens (`k-node--sheet.6` to `.12`, which also carry `k-node--failed.0`, `k-node--interrupted.0` and `k-node--planned.0`, `regions/canvas-node-spec.txt:7-16`) have no live counterpart: a sheet node cannot be seeded with a caption body or a `planned` state (`NODE_STATES` in `packages/schema/src/events/node.ts:5` has no `planned`). Its live seed (S2-T17) holds only the six sheet-section nodes (`k-node--sheet.0` to `.5`), in reference order. On this screen only, a selector with N live elements gets lines for its first N reference indices, the remaining indices are written `not-rendered`, and `--live` exits 1 only if N exceeds the reference count. The specimens stay gated by their static runs.
5. Every region's `dx dy` is copied to the verification file. On `canvas-full-pipeline` and `canvas-app-view`, whose references are W8 layouts, a node whose offset differs from the screen's other nodes by more than 1 px is reported there as a W8 layout finding (layout is gated by the S2-T03 and S2-T18 unit tests), not as a region-gate failure. On a screen whose reference is not a W8 layout (`canvas-node-spec`, a spec sheet with its own grid), the offsets are recorded with no finding. On a framed screen (rule 7; `canvas-app-view` and the three scene screens), an offset over 1 px is not a W8 finding: it fails the region with `framing mismatch` (rule 7).
6. **Off screen.** The live box must lie fully inside the screenshot and inside the box of the live `.react-flow` pane, and must not intersect the box of any element drawn over the pane (`.k-statusbar`, `R/shell/StatusBar.tsx:16`, and every element §3 lists as outside the viewport). A region whose live box fails this is written with the flag `off` in the `.live.txt` line, is never cropped, and fails with `off screen`. This is a plan gap: the builder stops and reports it, and never moves the viewport, the seed or the box by hand to hide it. The S2-T10c verification file lists every `off screen` region on `canvas-full-pipeline`, so the planner rules on them before S2-T17 (sheet regions) is verified. Rule 7 narrows this rule for nodes the reference itself does not show in full.
7. **Reference framing and partly shown nodes (Build amendment 4; S2-T10c verifier, `docs/redesign/verification/S2-T10c.md`, off-screen finding).** The references put the canvas at a different pan per screen. The node layer is the first child of `.k-canvas` and sits at `left:60px;top:80px` on `canvas-full-pipeline`, `left:-1604px;top:-150px` on `canvas-app-view`, and `left:-1100px;top:60px` on `scene-review`, `scene-approve-confirm` and `scene-approved` (inline styles in `REF/<screen>.html`). `.k-canvas` has `overflow:hidden` (`H/design/components/bundle.css:198`), so the reference shows only the part of each node inside the pane. Measured from the reference DOM (headless Chromium, planner run for this amendment): pane `240,44,880,828` on `canvas-app-view` and `240,44,780,1568` on the three scene screens. So on `canvas-app-view` the reference shows none of Scenes or Film, the top 170 px of Shots S01 and the top 214 px of Shots S03 (with the minimap, toolbar and zoom pill drawn over it). On the scene screens it shows none of the four Sheet nodes, all of Scenes, and the left 240 px of each Shots node. The committed region boxes are clipped to the artboard only (`clip()`, `measure-regions.mjs:111`), not to the pane.
   - **Opening view (data, measured).** S2-T10e makes the static `measure-regions.mjs` write `regions/<screen>.view.txt` (committed, like `*.masks.txt`) for each screen whose `.k-canvas` has an absolutely positioned first child. It holds one line `view <x> <y>` (the layer's box origin minus the `.k-canvas` box origin, which is the React Flow viewport translation at zoom 1), one line `pane <x> <y> <w> <h>` (the `.k-canvas` box), and one line `over <class> <x> <y> <w> <h>` for each over-pane element (the rule 6 list) that intersects the pane. The live fixture opens each screen at that file's `view`, at zoom 1. It reads the file, so no value is typed. Screens with no view file (`canvas-node-spec`, the Home screens) keep today's opening view `60,80`. The expected values, which S2-T10e's test asserts, are `view 60 80` / `pane 0 0 3528 1560` / no `over` on `canvas-full-pipeline` (the S2-T19 opening view, unchanged), `view -1604 -150` / `pane 240 44 880 828` on `canvas-app-view`, and `view -1100 60` / `pane 240 44 780 1568` on the three scene screens. The live flow positions are the reference flow positions (W8 layout, S2-T03), and the live pane is the reference pane (S2-T10 layout). So with this view every live node on `canvas-app-view` and the scene screens has `dx dy` = `0 0`, computed as below.
   - **Framed screens, offset and overlap (review of Build amendment 4, MAJOR 1, MINOR 2 and MINOR 5).** A *framed screen* is a screen whose view file's `pane` is not the whole artboard. Measured, these are `canvas-app-view` and the three scene screens. `canvas-full-pipeline`'s pane is its artboard, so it is not framed, every region on it is full, and rules 1 to 6 apply to it unchanged (its shared offset stays `240 44`).
     - **Offset.** On a framed screen, `--live` first clips the raw live box `L` (`getBoundingClientRect`) to the screenshot with the same `clip()` that clips the reference boxes to the artboard (`measure-regions.mjs:111`; the screenshot has the artboard size). Then `dx dy` = origin of `clip(L)` − origin of `R`. A reference box clipped at the artboard's top or left edge is so compared with a live box clipped at the same edge. Example: `k-node--shots.0` on `canvas-app-view` has R = `276 0 828 214` and raw L = `276 -106 828 320`, so `clip(L)` = `276 0 828 214` and `dx dy` = `0 0`. The `x y w h` on every node line of a framed screen is `clip(L)`. If `clip(L)` is empty while `R` is not, the line carries the flag `framing`.
     - **Framing mismatch.** On a framed screen, |dx| > 1 px or |dy| > 1 px on any full, partial or hidden line sets the flag `framing`, and the region fails with `framing mismatch`. Builders and verifiers report it and never mask it. This applies to every task that runs `-l` on a framed screen, whether or not its row repeats it.
     - **Overlap.** In rule 7, a box *intersects* (or *touches*) another only if they overlap with positive area. Boxes that share only an edge do not intersect. So `k-detail` (`1020 44 …`) on the scene screens and `k-inspector` (`1120 44 …`) on `canvas-app-view`, which share the pane's right edge, give no `over` line and mask nothing.
   - **Full, partial, hidden.** On a live-seeded run, `--live` classifies each node region that has a live element by its reference box `R` (from `regions/<screen>.txt`) against the reference pane `P` and the `over` boxes from the view file. A screen with no view file treats every region as full.
     - **Full:** `R` lies inside `P` and intersects no `over` box. Rules 1 and 6 apply unchanged (every region on `canvas-full-pipeline`, and on `canvas-app-view` Shots S02).
     - **Hidden:** `R ∩ P` is empty, so the reference shows nothing of the node. If the live box also has no part inside the live pane, the line is `<name> hidden <x> <y> <w> <h> <dx> <dy>` (`clip(L)` and its offset, kept so that a hidden node that drifted elsewhere outside the pane still leaves a trace; review of Build amendment 4, MINOR 2), and `regions.sh -l` prints `<name> hidden`, with no crop and no percent, unless the line carries `framing`. The region is not gated on that screen, and the node is gated where the reference shows it (`canvas-full-pipeline`, `canvas-node-spec`). If any part of the live box is inside the live pane, the line carries the flag `framing` and the region fails with `framing mismatch`.
     - **Partial:** every other case. The compared area is the visible part: `V_ref = R ∩ P` in the reference, and `V_live = L ∩ pane_live` in the live shot (`L` = live box, `pane_live` = the live `.react-flow` box). The line is `<name> <x> <y> <w> <h> <dx> <dy> vis <vx> <vy> <vw> <vh> <rx> <ry> <rw> <rh>` (`V_live`, then `V_ref`). `regions.sh -l` cuts the reference at `V_ref` and the live shot at `V_live`. If the widths or heights of the two differ by more than 1 px, the region fails with `size mismatch`. If `V_live` is empty, the line carries `off` and the region fails with `off screen` (rule 6). The over-pane boxes are the reference `over` boxes and the live over-pane boxes, each written once as `overmask <x> <y> <w> <h>` in `.live.txt`. Every one of them that intersects a crop is masked in both crops as rule 3 masks a screen-fixed box. Content masks (rule 2) and the tab-strip box (rule 3) are clipped to the crop. The masked partial region is gated at ≤ 2 % like any other region. The whole node size is not checked on these screens, because the reference does not show it there. It is gated where the reference shows the whole node (`canvas-full-pipeline`).
     - A region with no live element stays `not-rendered` (rule 4), whatever its class.
   - Full-screen live-seeded diffs of `canvas-app-view` and the three scene screens are judged only with the opening view from the view file (S2-T10e). Before that, they compare a different pan.
   - Expected classes once S2-T10e merges (recorded by its verifier, not gated by it): `canvas-app-view`: Scenes hidden, Shots S01 partial (`V` = `276,44,828,170`), Shots S02 full, Shots S03 partial (`276,658,828,214`, with the minimap, toolbar and zoom masked), Film not rendered. Scene screens: Sheets not rendered until S2-T17 and hidden after it, Scenes full, Shots S01 to S03 partial (`780,y,240,320`). On `scene-review` the Shots `V_live` matches only once the scene panel is open (the seed selection from S2-T11a). Until then the live pane runs to 1440, and the Shots regions show `size mismatch`. That is recorded and is not an S2-T10e failure.
8. **Part regions, live-only masks and placeholder media (Build amendment 5; S2-T11a verifier, `docs/redesign/verification/S2-T11a.attempt1.md`).** Some reference content cannot be matched by a live seed without inventing design or data: the Scenes node's muted "58 more scenes" row and its "64 scenes · 1 of 64 all approved" footer (U31), the scene name in the selected row, the panel heading and the approve dialog title (U29), the "Edit with Claude" section until S4-T06, and counts over items the reference does not draw. A whole-region diff would then fail on a size or a wrap, and hide every other difference with it. Ruling: such regions are cut into measured parts, each part is gated or excepted by name, and every exception names the task that gates it later. Parts of the three scene screens are gated on **live-seeded** runs only, and their static percents are recorded (review of Build amendment 5, M3). The static `ScenePanelFixture.tsx` draws the panel over an empty canvas with no outline content, so the S1-T04 "bring the static region to ≤ 2 %" rule does not apply to the scene screens' canvas, tree and minimap regions. **Full screens stay gated** (review M1). While U29 is open, a scene screen's full-screen diff masks the measured `k-detail.0` box, and on `scene-approve-confirm` also the `k-dialog.0` box (screen-fixed boxes from `regions/<screen>.txt`, applied as rule 3 applies a screen-fixed box). Their parts carry the gate inside those boxes. The title bar outside the tab mask, the status bar, the sidebar and the canvas body keep their full-screen gate.
   - **Parts (measured, never typed).** S2-T10f makes the static `measure-regions.mjs` write part lines into `regions/<screen>.txt`, named `<part>.<i>` in DOM order, from this fixed selector list: on the five screens with a Scenes node (`canvas-full-pipeline`, `canvas-app-view` and the three scene screens) `scenes-head` = `.k-node--scenes > .k-node__head`, `scenes-row` = `.k-node--scenes .k-srow` (seven on every one of these references; `scenes-row.6` is the "58 more scenes" row) and `scenes-foot` = `.k-node--scenes > .k-node__foot`; on the three scene screens `detail-head` = `.k-detail > .k-inspector__head`, `detail-section` = `.k-detail .k-section` (six on each; on `scene-review` and `scene-approve-confirm`, `detail-section.5` is "Edit with Claude") and `detail-foot` = `.k-detail > :last-child` (the Approve and Generate videos footer); on `scene-approve-confirm` `dialog-part` = `.k-dialog > *` (`dialog-part.0` is the `k-dialog__title`).
   - **Parts on live runs.** A part is a region under rules 1 to 7. A part inside `.react-flow__viewport` gets its live box and its class (full, partial, hidden) as a node does. A part of `k-detail` or `k-dialog` also gets its live box, because a wrapped heading moves what is below it: `--live` writes `<name> <x> <y> <w> <h> <dx> <dy>`, rule 1's size check applies, and rules 6 and 7 do not (these parts are outside the pane). Count rule: a part selector with N live elements gets lines for its first N reference indices, and the remaining indices are written `not-rendered`; `--live` exits 1 only if N exceeds the reference count (rule 4's spec-sheet exception, extended to parts). A region that has parts (`k-node--scenes.0`, `k-detail.0`, `k-dialog.0`) is gated whole on a live run only when none of its parts is `not-rendered` or excepted by the task row; otherwise its whole percent is recorded and its parts carry the gate. Size checks of such a region (rule 1, and rule 7's hidden-line width and height check, `measure-regions.mjs:398`) compare against the reference size minus the heights of its `not-rendered` parts. So the missing "58 more scenes" row (36 px) is not a `framing mismatch` on `canvas-app-view`'s hidden Scenes line (live clipped height 304 against 340).
   - **Live-only masks.** S2-T10f also writes `regions/<screen>.livemasks.txt`, one line `<region-or-part> <kind> <x> <y> <w> <h>` for each box below and each region or part that contains it, measured from the reference DOM. `regions.sh -k <file>` applies them as content masks (moved with the region's live box, rule 2). They are applied on live runs only; static runs are unmasked. Kinds:
     - `count`: a `.k-node__sub` text that counts or totals items the reference does not draw. These are the Scenes footer "64 scenes · 1 of 64 all approved" on the five Scenes screens, and the Shots S01 and S02 head subs ("8 shots · 1:32", "6 shots · 1:12") and footer summaries ("8 of 8 approved", "1 of 6 approved") wherever those boxes are compared. The seeds hold only the rows and cards the reference draws and never invent the rest. The live string is gated by a unit test on the seeded data instead (S2-T11a for the Scenes footer, S2-T15 for the Shots texts), and the drawn text by the static run. S03's "Splitting scene" and "Claude is splitting the scene into shots" are not counts and stay gated.
     - `u31` (review of Build amendment 5, MINOR 4): the box of the `.k-ghost` that reads "S04 to S64 · 61 more scenes. Shots nodes appear when you press Generate videos." All five Scenes references draw it, and under the U31 default it is not built. It is masked in every diff that contains it (a region, a full screen, S4-T22's canvas body), and S4-T22 prints it as a U31 exception. The task that builds the owner's U31 answer removes it.
     - `u29`: the `.k-srow__title` box of the reference's `k-srow--selected` row on the three scene screens (S05 on `scene-review` and `scene-approve-confirm`, S04 on `scene-approved`). Under the U29 default that row shows the slugline in place of the drawn name. `.k-srow__title` is one `nowrap` line in a 52 px row (`bundle.css:244, :247`), so masking the box changes nothing else. The task that builds the owner's U29 answer removes the mask.
   - **Placeholder media.** Where the app shows user media, the references draw placeholders: the 150 px sheet thumbnails in the scene panel (an SVG silhouette, `R/fixtures/scene-data.ts` `PlaceholderImage`) and the video card posters (a flat colour with a shade band, `R/fixtures/canvas-data.ts` `POSTER`, `POSTER_SHADE`). The live components load `app-media://p/<project>/<asset>`: thumbnails and sheet images through `imageUrl` (`R/cards/GenerationCard.tsx:254`), and video posters through the private `mediaUrl(…, 'poster')` (`:252`, used at `:393`). Headless Chromium on the fixture server cannot load that URL. So on live runs the image box, and every row below it, has no defined size. Ruling: on live-seeded runs the fixture serves the reference placeholder as the media. `LiveSeed.media` maps each seeded asset id to its placeholder. `LiveFixture` installs **one media resolver override** that both `imageUrl` and the poster variant of `mediaUrl` consult (review of Build amendment 5, M2). For a seeded asset it returns a `data:image/svg+xml` URL that draws the placeholder at its drawn size. Sheet silhouettes take their fill from the computed `--surface-hover` token, so no colour is typed. Posters take their colour and shade from the fixture data `POSTER` and `POSTER_SHADE` (`canvas-data.ts:175-186`), which the reference draws and which already carry `kine-allow` placeholder comments. Without the override, both functions return today's `app-media://` URLs (unit test). The live fixture alone installs it. Release builds leave it out because `R/App.tsx:11` mounts `FixtureRoot` only in dev and test builds; `scripts/guard.sh` does not check this, since it only excludes `/fixtures/` from its scans (`:9`). So a grep check in S2-T11a's acceptance asserts that the setter is called only under `R/fixtures/` (review MINOR 2). Load timing (review MINOR 8): a `data:` image decodes asynchronously, and `shot.mjs` (read-only) waits only for `networkidle` and fonts. So `LiveFixture` decodes every seeded media URL (`Image.decode()`) before it mounts the screen, and `measure-regions.mjs --live` exits 1 if any `img` inside a measured region is not `complete` with `naturalWidth > 0`. No mask is used, so the image frame, the image box and the layout below them are all gated. S2-T11a builds the resolver for the thumbnails, and S2-T15 routes the posters through it.

Full-screen live-seeded diffs are not moved. `canvas-full-pipeline` has no app chrome in the reference (no title bar, §3 tab-strip paragraph), so its live-seeded full-screen percent is recorded only (S4-T22); its live node regions carry the gate, and from S4-T22 its **canvas body** diff (the reference artboard and the live shot translated by the screen's common `(dx, dy)`, on the one rectangle both share, with overlays over the pane masked in both crops, S4-T22) gates edges and the space between nodes. This rule covers every live-seeded region on every screen once S2-T10c is merged; the "(live node box, §3)" notes on task rows are reminders only, and a row without one is not an exception.

## 4. Slices and tasks

### S1 Foundation check

Exists already, with evidence (ANALYSIS §1.1, A1 §1.9-1.10, §4): tokens and fonts (`R/main.tsx:3-6` imports `tokens.css`, `bundle.css`, `legacy-aliases.css`, `base.css`; Inter + JetBrains Mono), theme (`R/theme.ts`, G7 spec passes), the `?fixture=` route (`R/App.tsx:11-21`, `R/fixtures/index.ts`), shot/diff/lint scripts wired (`apps/desktop/package.json` `design:lint`, `fixtures`; `apps/desktop/tests/visual/README.md`), behavior harness (`playwright.behavior.config.ts`, 54 specs green, `tests/behavior/live-app.ts`). S1 adds only what is missing.

Exit: all S1 tasks pass; baseline numbers recorded; no change in any existing diff number.

#### S1-T01 Record the e2e and visual baseline
- Goal: close the baseline gap: `pnpm e2e` was never run by A1 (ANALYSIS §4). Record e2e results and every current static fixture diff so later regressions are measurable.
- Files: `docs/redesign/baseline.md` (new).
- Depends on: none.
- Refs: all nine variant-A/canvas/scene screens.
- IDs: none (baseline).
- Data/IPC: none.
- Acceptance: `baseline.md` lists the exact e2e command, pass/fail/skip per spec at `9cee78e` (or the S1 start commit), and the static diff percent for each fixture in `R/fixtures/index.ts` against its PNG. Failures are recorded, not fixed. Standard gates.
- Docs: this file only.
- Parallel: S1-T02.

#### S1-T02 Toast primitive
- Goal: add the Toast the design needs for H2, following G3.
- Files: `R/ui/Toast.tsx` (new), `R/ui/ToastHost.tsx` (new), `R/ui/index.ts`, `R/ui/Toast.test.tsx` (new), `R/shell/AppShell.tsx` (mount the host), `apps/desktop/tests/behavior/G3-toast-results-only.spec.ts`, `R/ui/fixtures/ToastFixture.tsx` + registry entry `ui-toast` in `R/fixtures/index.ts`.
- Depends on: none.
- Refs: `H/design/components/Toast.md`, `bundle.css` `k-toast`, `k-toast__title`, `k-toast__text` (no reference HTML draws a toast).
- IDs: G3.
- Data/IPC: none.
- Acceptance: toast takes title, optional line, optional action; bottom-right; auto-dismiss after 6 s unless it has an action (Toast.md; the conflict with B&M §6, which calls the duration Unspecified, is owner question Q13 in §8.1, safe default 6 s); the OS notification when the window is in the background (Toast.md) is **not built** (Q17, §8.1); no error variant exists in the API (G3). Unit test covers dismiss timing and the action case. Behavior spec G3 asserts the toast API has no error/decision path and the rendered toast uses only `k-toast*` classes. No reference PNG exists, so no diff; `design:lint` clean.
- Docs: `docs/spec/13-ui.md` primitives list gains Toast (one line).
- Parallel: S1-T01, S1-T03.

#### S1-T03 Live-seeded fixture mode
- Goal: let `shot.mjs` render the **live** components (not only the presentational fixture views) so every UI task can diff the real code. `?fixture=<name>&source=live` mounts the live screen (`ProjectScreen`, later `HomeScreen`) on a store seeded from the fixture data, with a stub client that answers queries from the seed and records commands.
- Files: `R/fixtures/live/seed.ts` (new), `R/fixtures/live/stub-client.ts` (new), `R/fixtures/live/LiveFixture.tsx` (new), `R/fixtures/FixtureRoot.tsx`, `R/fixtures/live/seed.test.ts` (new).
- Depends on: none.
- Refs: `REF/canvas-full-pipeline.html`, `REF/canvas-app-view.html`, `REF/scene-review.html` (data only; the seed reuses `R/fixtures/canvas-data.ts`, `canvas-app-view-data.ts`, `scene-data.ts`).
- IDs: none (harness).
- Data/IPC: none (stub lives only in dev/test builds, gated like `FixtureRoot`, `R/App.tsx:11`).
- Acceptance: unit test parses each seed with the project-snapshot zod schema. `?fixture=canvas-full-pipeline&source=live` renders the current live `ProjectScreen` without errors; its diff percent today is recorded in `docs/redesign/baseline.md` (expected high: the live canvas is not reworked yet). Static fixture numbers unchanged. Release build contains no fixture chunk (guard passes).
- Docs: `apps/desktop/tests/visual/README.md` documents `&source=live`.
- Parallel: S1-T02.

#### S1-T04 Region boxes per node and panel
- Goal: give tasks that change one node a stable region diff before the whole screen matches.
- Files: `apps/desktop/tests/visual/regions/{canvas-full-pipeline,canvas-app-view,canvas-node-spec,scene-review,scene-approved,scene-approve-confirm,home-a-history,home-a-empty,home-spec}.txt` (new), `apps/desktop/tests/visual/regions/*.icons.txt` (new), `apps/desktop/tests/visual/measure-regions.mjs` (new), `apps/desktop/tests/visual/regions.sh` and `crop.mjs` (optional mask boxes), `apps/desktop/tests/visual/measure-regions.test.mjs` (new), `docs/redesign/baseline.md`.
- Depends on: S1-T01 (`baseline.md`), S1-T03.
- Refs: the nine reference HTML files; `H/MIGRATION.md` ("Region rectangles were measured with the styles routed in").
- IDs: none.
- Data/IPC: none.
- Acceptance:
  - Styles routed in: the reference HTML links `ds/kine/tokens.css` and `ds/kine/components/bundle.css`, and the files are `REF/ds/kine/tokens.css` and `REF/ds/kine/components/bundle.css` (the 2026-11-30 handoff moved them from `REF/ds/`; hotfix HF-ds-path, `e222dc8`, Build amendment 6). `measure-regions.mjs` opens each page with Playwright and routes every request for `ds/kine/<path>` to `REF/ds/kine/<path>` (`DS_DIR`), and fonts to `REF/ds/kine/fonts/`. It **fails** (exit 1) if any stylesheet request fails or if `getComputedStyle(document.body).backgroundColor` is not the dark `--bg` value read from `REF/ds/kine/tokens.css`, so an unstyled page can never write boxes.
  - It writes the bounding boxes of each `k-node--*`, `k-detail`, `k-dialog`, `k-inspector`, `k-tree`, `k-ctoolbar`, `k-minimap`, `k-composer`, `k-hgrid` element (selectors only, no values typed by hand), named by selector plus index, and per region the boxes of every `svg.k-icon` inside it (`*.icons.txt`, used by the Q16 mask rule in §3).
  - `regions.sh` and `crop.mjs` accept optional mask boxes per region; a masked box is filled with the same flat colour in both crops before `diff.mjs` runs. Test (`measure-regions.test.mjs`): a mask changes the diff only inside its box.
  - Known-box check: for `canvas-node-spec`, the first `k-node--sheet` box written by the script equals the box of the same element measured in the static fixture `?fixture=canvas-node-spec` (same selector, ±1 px), asserted in `measure-regions.test.mjs`. This proves the reference was styled when measured.
  - `regions.sh` runs every region against the static fixtures. The plan makes no claim that they already match (MIGRATION §8 gives full-screen numbers, not node regions). Each region's percent is recorded in `docs/redesign/baseline.md`. A static region above 2 % is recorded as `baseline > 2 %` and **does not block** S1; the task that names that region in its acceptance must bring it to ≤ 2 %, and every other task must not raise it.
  - Standard gates.
- Docs: `apps/desktop/tests/visual/README.md` (routing, masks, the baseline rule).
- Parallel: none.

### S2 Rework the implemented canvas

Scope: data model and migration `0002`; the engine commands the live canvas uses; remove the Style node and the shots sub-canvas; the live Script, Scenes, Sheet and Shots nodes render the approved views; video cards; edges and ports; surface (toolbar, zoom); project screen layout; the live scene panel with per-scene approval; Generate videos with the Claude split.

Exit: every S2 task verified; slice verifier runs all diffs (static and live-seeded) for canvas-full-pipeline regions Script, Scenes, Sheet, Shots, canvas-node-spec card-state and sheet regions, and on the three scene screens every region and part of §3 rule 8 (Build amendment 5). The gate holds every region and part these screens draw except the ones named here, each gated by a later task: `scenes-row.6`, `not rendered` while U31 is open; the whole Scenes region, recorded (its parts carry the gate); `detail-head.0`, `dialog-part.0` and the whole `k-detail.0` and `k-dialog.0`, recorded while U29 is open (printed by S4-T22); `detail-section.5` "Edit with Claude" on `scene-review` and `scene-approve-confirm` (S4-T06); `k-tree.0` (S4-T15); `k-minimap.0` (S4-T16); Shots S01 and S02 (S4-T09) on every screen; and the full-screen percent of `scene-approve-confirm` and `scene-approved` (recorded; S4-T22 gates it with the U29 panel and dialog masks). Parts of the scene screens are gated on live-seeded runs only (static recorded, §3 rule 8). The `count` and `u29` live-only masks apply, and the placeholder media are unmasked. The live-seeded runs of the scene screens use the tab-strip mask (§3, Q19); live-seeded node regions at the live node box, §3, S2-T10c; the scene screens at their reference opening view, with partly shown nodes compared on their visible part and hidden ones reported `hidden`, §3 rule 7, S2-T10e); both lints; every fixture behavior spec (`pnpm --filter @kine/desktop behavior`, app-launching specs left out by S2-T10d); every headless replacement named in the S2 verification files (§3 e2e-skip rule). e2e and app-launching specs are not run (owner rule: e2e skipped); the slice verification file lists them as "not run (owner rule: e2e skipped)" and copies every "not covered" line from the S2 task files.

#### S2-T01 Supersede the conflicting decision-log rows and the source order
- Goal: make the spec agree with the handoff before code depends on it (LEDGER authority decision). Uses the `kine-spec-change` mechanics; the owner instruction is PROMPT-2.
- Files: `docs/spec/README.md` (decision log, glossary), `AGENTS.md` (sources of truth, verification line).
- Depends on: none.
- Refs: `workflow-requirements.md`, A2 §1.1, §1.12.
- IDs: W1, W6, W12, W19, W20, W21, W22, W25 (doc statements).
- Data/IPC: none.
- Acceptance: new DL rows (next free numbers after DL-48) with "supersedes/amends" links on the old rows:
  - DL-49 authority: handoff order (reference HTML → `bundle.css`/`tokens.css` → `behavior-and-motion.md` + `workflow-requirements.md` → other docs → PNG) sits above the decision log for UI, workflow and behavior; amends DL-48 "presentation-only" (data-model, IPC and logic change in planned, migration-tested tasks).
  - DL-50 no autopilot, nothing generates automatically; amends DL-10 (review and pre-flight only on demand).
  - DL-51 no Style node; style data stays in `project.style_json` / `scene.style_override_json`; film look shown in the scene panel; where style is edited is OPEN (Q2); amends DL-15 (voice half unchanged).
  - DL-52 "Generate videos" everywhere; supersedes DL-19.
  - DL-53 per-scene approval with irreversible confirmation (OPEN-2); Script read-only after approval, changes through Duplicate as new version, shape OPEN (Q3); amends DL-11.
  - DL-54 Claude writes the sheet prompt (W12); supersedes DL-20.
  - DL-55 one Shots node per scene on the root canvas; no sub-canvas.
  - DL-56 draft 480p then final where the manifest declares a native draft; other models show Final; OPEN (Q4); amends DL-04 only by the label wording.
  - DL-57 Home is built in this redesign (S5) to `home-generation.md`; amends DL-42 (name "Refine with Claude"), DL-43 (image, video and audio references), DL-45 (Favorites is a separate toggle), DL-46 (timing).
  - Glossary rows "Node" and "Look" replaced with A2 §1.1 text.
  - `AGENTS.md` sources of truth: a new item 0 for UI/workflow/behavior naming `H/` and its order; PRD item defers to `workflow-requirements.md`; a line "UI tasks also pass `shot.mjs` + `diff.mjs` ≤ 2 %, `lint-tokens.mjs`, `lint-motion.mjs`, one behavior test per ID"; a line pointing the redesign to `H/PROMPT-2-canvas-and-home.md` and `docs/redesign/`.
  - `grep -n "DL-10\|DL-15\|DL-19\|DL-20" docs/spec/README.md` shows each old row marked amended/superseded. Standard gates.
- Docs: as files.
- Parallel: S2-T02 may be built beside it (disjoint files), but **S2-T01 merges first**; S2-T02 merges only after S2-T01 is on the slice branch (§2: the DL task lands before any code depends on it).

#### S2-T02 Remove the Style node
- Goal: W1 has no Style node. Remove the node and its creation; keep the style data and its commands (Q2 safe default).
- Files: `C/domain/style.ts` (drop `ensureStyleNode` and its callers), `C/domain/layout.ts` (drop `STYLE_NODE_POS`), `C/commands/style/update.ts` (no node creation), `C/queries/project-snapshot/nodes.ts`, `R/nodes/StyleNode.tsx` (delete) + its CSS module, `R/store/dev-flags.ts` (drop the Style gate), `apps/desktop/e2e/style-node.spec.ts` (replaced), core tests for style.
- Depends on: none.
- Refs: `REF/canvas-full-pipeline.html` (no Style node).
- IDs: W1.
- Data/IPC: no schema change; `style.update` and `scene.styleOverride` keep their payloads and stop creating or touching a node.
- Acceptance: unit test: after `script.approve` and `style.update`, the project has no node of type `style` and `project.style_json` holds the update. `style-node.spec.ts` is replaced by `apps/desktop/e2e/style-data.spec.ts` (new) covering the same command round trip without a node. `R/nodes/StyleNode.tsx` gone; `nodeTypes` has no `style`. Standard gates; static diffs unchanged.
- Docs: `docs/spec/13-ui.md` (remove the `style` row, 13:83), `docs/spec/04-state-machines.md:51` (drop `style` key).
- Parallel: S2-T01 (merge order: S2-T01 first).

#### S2-T03 W8 layout constants
- Goal: new nodes are placed at the W8 columns.
- Files: `C/domain/layout.ts`, `C/domain/layout.test.ts`, the callers that place Script, Scenes, Sheet and Shots nodes: `C/commands/script/approve.ts`, `C/commands/scene/create-videos.ts`, and the sheet node placement in `C/domain/subjects.ts:121-126` (`SHEET_NODE_POS_X0 + SHEET_NODE_STEP_X * index`, `SHEET_NODE_POS_Y`); `apps/desktop/tests/visual/layout-constants.test.ts` (new).
- Depends on: S2-T02, S1-T04.
- Refs: `workflow-requirements.md` W8, `canvas-nodes.md` Layout rules, `REF/canvas-full-pipeline.html`.
- IDs: W8.
- Data/IPC: none (existing rows move in S2-T05).
- Constants and their source: the column x values and the gaps are W8's numbers. Core cannot read rendered heights, so stacking uses two height constants in `C/domain/layout.ts`: `SHEET_NODE_H` and `SHOTS_NODE_H`. Their values are the heights of the first `k-node--sheet` and first `k-node--shots` boxes in `apps/desktop/tests/visual/regions/canvas-full-pipeline.txt` (written by S1-T04 from the reference), copied once with a comment naming that file and box. `layout-constants.test.ts` (desktop side, where the regions file lives) imports the core constants and asserts they equal those boxes, so a re-measure that changes a height fails the test instead of drifting. Stacking: Sheet *i* at y = 150 + *i* × (`SHEET_NODE_H` + 24); Shots node *i* (scene order) at y = *i* × (`SHOTS_NODE_H` + 62).
- Acceptance: unit tests: Idea 0, Script 380, Sheets 800, Scenes 1160, Shots 1640, Film 2568, Video editor 3108; top row y = 0; the stacking formulas above; `layout-constants.test.ts` passes. Constants exported for Film and Editor (used in S4). Standard gates.
- Docs: `docs/spec/13-ui.md` layout paragraph links W8 instead of old numbers.
- Parallel: none.

S2-T04 is split in five commits so the build and e2e stay green after each (review M7; d and e added during the build, §10 "Build amendment 1"): (a) additive core grouping, (b) the renderer moves to the root canvas while the old command still runs, (c) the core stops creating `shot` nodes, (d) the project snapshot carries the shot rows and the shot cards' card, take and attempt rows, and the Shots node reads them, (e) `scene.snapshot` is dropped once nothing reads it.

#### S2-T04a Project snapshot groups cards by the scene's Shots node
- Goal: W22 data path, additive: the project snapshot returns, for every Shots node, its shot cards in `order_key` order, whether a card sits on a legacy `shot` node of canvas `scene:<id>` or directly on the Shots node. Nothing else changes.
- Files: `C/queries/project-snapshot.ts` and `C/queries/project-snapshot/*` (grouping), `S/queries/project.ts` or the file that holds the project snapshot schema (the builder names it from `S/queries/`), core snapshot tests.
- Depends on: S2-T03.
- Refs: `REF/canvas-full-pipeline.html` Shots node, `canvas-nodes.md` Shots row.
- IDs: W22.
- Data/IPC: project snapshot gains `shotsCards: {[shotsNodeId]: cardId[]}` (additive; existing fields unchanged). Grouping rule: a card of kind `shot_video` belongs to `scene.shots_node_id` of its `shot.scene_id`.
- Acceptance: unit tests: cards on legacy `shot` nodes and cards on the Shots node both appear under the right Shots node in order; a scene without a Shots node has no entry. `pnpm verify` and every e2e spec unchanged and green. Standard gates.
- Docs: `docs/spec/03-api-contract.md` project snapshot shape.
- Parallel: none.

#### S2-T04b Shots strip on the root canvas; remove the sub-canvas UI
- Goal: W22 UI: the Shots node on the root canvas renders its cards; the `scene:<id>` sub-canvas, its route and its shot nodes leave the renderer.
- Files: `R/canvas/SceneCanvas.tsx` + test + CSS (delete), `R/nodes/ShotCardNode.tsx` + CSS (delete), `R/canvas/nodeTypes.ts` (drop `shot`), `R/nodes/ShotsNode.tsx` (renders `R/canvas/design/ShotsNodeView.tsx` with the existing `R/cards/GenerationCard.tsx` per card from `shotsCards`), `R/canvas/ProjectScreen.tsx` (no sub-canvas switch, `:65`), `R/store/index.ts` + `types.ts` (drop `sceneId`, `openScene`, `closeScene`), `R/nodes/ScenesNode.tsx` (the `onCreateVideos` handler at `:444-449` still calls `scene.createVideos` and no longer calls `openScene`; the Shots node simply appears on the root canvas, and pan-and-select on a second press comes in S2-T14), renderer tests; e2e `shots.spec.ts`, `shot-card.spec.ts`, `thin-path.spec.ts`.
- Depends on: S2-T04a.
- Refs: `REF/canvas-full-pipeline.html` Shots node.
- IDs: W22, M4.
- Data/IPC: none. `shot.create` still creates its `shot` node (removed in S2-T04c); the renderer no longer reads those nodes. As built (`f125eca`), the Shots node still loads its shot, card, take and attempt rows through `scene.snapshot` on mount (`R/nodes/ShotsNode.tsx:181`), because the project snapshot carries sheet cards only (`C/queries/project-snapshot/cards.ts:4`); S2-T04d moves that read to the project snapshot.
- Acceptance: renderer unit test: Shots node renders cards in order in a horizontally scrolling strip. The three e2e specs drive the root canvas: shots are made with the `shot.create` command (the manual "Add shot" form has no design, U24) and the card is asserted inside the Shots node on the root canvas; the replaced assertions ("opens the shots canvas", "Back returns", the sub-canvas card) are listed in the commit body with their replacements. Behavior M4 (no node animation) still passes. canvas-full-pipeline "Shots" region percent recorded (target met for S03 in S2-T15 and for S01 and S02 in S4-T09; Build amendment 5). Standard gates.
- Docs: `docs/spec/13-ui.md:21-25, 58, 84-85` (no scene shots canvas).
- Parallel: none.

#### S2-T04c `shot.create` attaches the card to the Shots node
- Goal: W22 engine: no new `shot` node and no `scene:<id>` canvas is ever written.
- Files: `C/commands/shot/create.ts` (`:95-100` no longer calls `ensureNode` for a `shot` node; the card's `node_id` = `scene.shots_node_id`, already required at `:78`), `C/commands/shot/update.ts`, core shot/scene tests.
- Depends on: S2-T04b (no renderer reads `shot` nodes).
- Refs: `canvas-nodes.md` Shots row.
- IDs: W22.
- Data/IPC: `shot.create` stops creating a node. `scene.snapshot` stays in this task: it finds a scene's cards through `card.shot_id`, not through the node (`C/queries/scene-snapshot.ts:30`, takes `:34`, attempts `:39`), so the Shots node keeps loading a new card's rows through it until S2-T04d. No schema change (FK target is still `node`; legacy rows are migrated in S2-T05).
- Acceptance: unit tests: `shot.create` writes no node and attaches its card to the Shots node; `scene.snapshot` on that scene returns the new shot, its card (with `node_id` = the Shots node), its takes and attempts, and an empty `nodes` list; S2-T04a grouping tests still pass. e2e `shots.spec.ts`, `shot-card.spec.ts`, `thin-path.spec.ts` pass unchanged from S2-T04b. Standard gates.
- Docs: `docs/spec/02-domain-model.md:144-145` (node types, canvas `root` only).
- Parallel: none.

#### S2-T04d Project snapshot carries shots and shot cards; the Shots node reads them
- Goal: W22 data path for the root canvas: everything the Shots node shows comes from `project.snapshot` and the live patches, so the renderer stops calling `scene.snapshot`.
- Files: `C/queries/project-snapshot/shots.ts` (new; key `shots`, every `shot` row in the shape `scene.snapshot` returns, `C/queries/scene-snapshot.ts:25-28`, ordered by `scene_id, order_key, id`), `C/queries/project-snapshot/{cards,takes,attempts}.ts` (also return the rows of cards with a `shot_id`, with the filters of `C/queries/scene-snapshot.ts:30-39`, per section: cards `c.deleted_at IS NULL` (`:30`); takes and attempts `t.deleted_at IS NULL` only (`:34`, `:39`), so a soft-deleted shot card's takes and attempts are returned, as `scene.snapshot` returns them; the sheet-card rows and their filters are unchanged), `S/snapshot/shots.ts` (new; registers `shots: z.array(ShotSnapshotSchema)` from `S/queries/scene.ts`), `S/snapshot/index.ts`, the section comments in `S/snapshot/{cards,takes,attempts}.ts` ("scene cards keep loading through `scene.snapshot`" removed), `C/queries/project-snapshot/project-snapshot.test.ts`, `S/snapshot/sections.test.ts`, `S/entities.test.ts` (adds `shots` to the registered-section list at `:151` and `shots: []` to the full snapshot built at `:158`; the section is required by the strict snapshot schema); `R/nodes/ShotsNode.tsx` (remove `seedScene`, the `scene.snapshot` effect at `:177-186` and the `projectRow` reload at `:164`; the strip reads the `shots`, `cards`, `takes`, `attempts` slices that `seedFromSnapshot` fills, `R/store/project-stream.ts:22-32`), `R/nodes/ShotsNode.test.tsx` (the "seeds a scene snapshot" case at `:50` replaced), `R/store/project-stream.test.ts`, `R/fixtures/live/seed.ts:115` (adds `shots: []`; the section is required by the strict snapshot schema).
- Depends on: S2-T04c.
- Refs: `REF/canvas-full-pipeline.html` Shots node, `canvas-nodes.md` Shots row.
- IDs: W22.
- Data/IPC: `project.snapshot` gains a `shots` section and its `cards`, `takes` and `attempts` sections also carry the shot cards' rows (additive; row shapes are the existing `ShotSnapshotSchema`, `CardSnapshotSchema`, `TakeSnapshotSchema`, `AttemptSnapshotSchema`, so the live patches and the seeded rows agree). No database change. `scene.snapshot` is unchanged and unread after this task.
- Acceptance: core unit tests (test-first): on a seeded project with one sheet card and a scene with two shots, their cards, takes and attempts (one take soft-deleted, one card soft-deleted), the project snapshot's `shots`, `cards`, `takes` and `attempts` hold exactly the rows `scene.snapshot` returns for that scene plus the unchanged sheet rows (so the soft-deleted card is absent from `cards` while its takes and attempts are present, and the soft-deleted take is absent), and the full snapshot parses with `projectSnapshotSchema()`; schema tests: `shots` is a registered section, and `S/entities.test.ts` passes with the updated section list and snapshot object. Renderer unit tests: `ShotsNode` sends no query (mock `getKine().query` never called), and renders each card's folder, prompt and duration from a store seeded by `seedFromSnapshot`; after a `stream.reset` re-seed the strip still shows the same cards. `grep -rn "scene.snapshot" apps/desktop/src` prints nothing. The S1 fixture seeds still parse with the project-snapshot schema. e2e `shots.spec.ts` (including the relaunch case, whose card now comes from the project snapshot), `shot-card.spec.ts`, `thin-path.spec.ts` and `overlay.spec.ts` pass unchanged. Standard gates.
- Docs: `docs/spec/03-api-contract.md` project snapshot shape (`shots` section; shot cards in `cards`, `takes`, `attempts`), `docs/spec/13-ui.md` §7 `loaded` row (no lazy `scene.snapshot` on open; shot rows come with the project snapshot; the row says the `loaded.scenes` slice, still declared at `R/store/types.ts:19`, `R/store/index.ts:14` and cleared at `R/store/apply-frame.ts:70`, is unused and nothing fills it; the field itself is left as is).
- Parallel: none.

#### S2-T04e Drop `scene.snapshot`
- Goal: remove the query of the removed sub-canvas once nothing reads it.
- Files: `C/queries/scene-snapshot.ts` (delete), its cases in `C/commands/shot/shot-commands.test.ts`, `S/queries/scene.ts` (drop `SceneSnapshotPayloadSchema`, `SceneSnapshotResultSchema` and the `scene.snapshot` registration, `:10, :66-81`; keep `ShotSnapshotSchema`, `CardSnapshotSchema`, `TakeSnapshotSchema`, `AttemptSnapshotSchema`, which the project snapshot sections import), the comments that name `scene.snapshot` in `C/queries/project-snapshot/{nodes,attempts}.ts`. `C/queries/registry.ts`: none (queries are found by glob, so deleting the file removes the query).
- Depends on: S2-T04d (the last reader is gone).
- Refs: `canvas-nodes.md` Shots row.
- IDs: W22.
- Data/IPC: `scene.snapshot` query removed. No database change.
- Acceptance: unit test: `scene.snapshot` is not in the query map. `grep -rn "scene.snapshot\|SceneSnapshotResult\|SceneSnapshotPayload" apps/desktop/src apps/desktop/e2e packages/core/src packages/schema/src` prints nothing (source and e2e only; build output such as `out/` is not searched). S2-T04a and S2-T04d snapshot tests still pass. e2e `shots.spec.ts`, `shot-card.spec.ts`, `thin-path.spec.ts` pass unchanged from S2-T04d. Standard gates.
- Docs: `docs/spec/03-api-contract.md:120` (drop the `scene.snapshot` row).
- Parallel: none.

#### S2-T05a Migration runner: foreign keys off around `migrate()`, then a foreign-key check with automatic restore
- Goal: make table rebuilds safe (review 1 B1), and make a failed foreign-key check leave the file exactly as it was before the open (review 2 M1). Today `openSqlite` turns on `foreign_keys = ON` (`C/db/sqlite.ts:11`), and drizzle's better-sqlite3 migrator runs all pending migrations inside one `BEGIN … COMMIT` (`drizzle-orm/sqlite-core/dialect.js:657`). SQLite ignores `PRAGMA foreign_keys` inside a transaction, so the `PRAGMA foreign_keys=OFF` that drizzle-kit writes into a rebuild does nothing, and `DROP TABLE` of a parent then either fails (`ON DELETE no action` children) or cascade-deletes children (`ON DELETE cascade`). No migration in the repo has rebuilt a table yet, so there is no precedent.
- Files: `C/db/migrate.ts` (`runMigrations`, `:68-84`), `C/db/migrate.test.ts`, `C/project/db.ts` (`:43-46`) and `C/app/db.ts` (`:35-38`): both already close and rethrow; their `catch` changes to `if (sqlite.open) sqlite.close()` because `runMigrations` may have closed the handle itself (better-sqlite3 `Database#open`; the builder confirms the property in the better-sqlite3 API doc and cites it in the code).
- Depends on: S2-T04e (keeps the S2-T04 chain whole before any migration, so §7's revert order holds).
- Refs: SQLite "foreign_keys" pragma (no-op inside a transaction) and the ALTER TABLE "making other kinds of table schema changes" procedure, both cited in `C/db/migrate.ts` with their URLs (sqlite.org/pragma.html#pragma_foreign_keys, sqlite.org/lang_altertable.html#otheralter); drizzle `dialect.js:657-675`.
- IDs: none (safety for W1, W22 data).
- Data/IPC: none.
- Why a check alone is not enough (review 2 M1): drizzle commits inside `migrate()` (`dialect.js:657-671`), so a check that runs afterwards sees an already committed file. If the runner only threw, the next launch would find no pending migration (`migrate.ts:73-79`), skip the check and open the damaged file. The runner therefore restores the pre-migration file itself before it throws.
- Mechanism (only when migrations are pending; step 0 is the existing backup at `:79-81`, written when `opts.backup` is given and `from > 0`):
  1. Read the current `PRAGMA foreign_keys` value; set `PRAGMA foreign_keys = OFF` **outside** any transaction.
  2. Run `migrate()` as today.
  3. Run `PRAGMA foreign_key_check`. No rows: restore the pragma (step 4) and return as today.
  4. Restore `PRAGMA foreign_keys` to the value read in step 1 (in a `finally`, guarded by `db.open`, so it also runs when `migrate()` throws).
  5. On any violation row, with `opts.backup` given:
     - `from > 0`: close the handle, copy `<file>.bak-v<from>` over `<file>`, delete `<file>-wal` and `<file>-shm` if present (they belong to the damaged file; the backup is a single `VACUUM INTO` file, `:44-47`), keep the backup file, then throw `kineError('internal', 'migration <from>→<to> left foreign key violations (<table, rowid, parent> …); the database was restored from <file>.bak-v<from>')`.
     - `from = 0`: no backup exists, and no user data can exist, because no migration had run before this open. Close the handle, delete `<file>`, `<file>-wal` and `<file>-shm`, then throw the same error with "the new empty database was removed". The next open starts again from an empty file (and fails the same way until the migration is fixed).
  6. Without `opts.backup` (unit tests only; both production callers pass it, `C/project/db.ts:36`, `C/app/db.ts:31-33`): throw the error and leave the file; the error says "not restored".
- Result: a database whose migration fails the check is never left at the new version. Every later open re-runs the same migration from the restored version and fails the same way, so no damaged file is ever opened.
- Acceptance: unit tests on temp files:
  - a test migration folder whose second migration rebuilds a parent table (create `__new_p`, copy, `DROP TABLE p`, rename) with children of both kinds (`ON DELETE no action` and `ON DELETE cascade`) seeded: the migration succeeds, every child row survives (counts and ids), and `foreign_key_check` is empty;
  - the same rebuild through a runner with the old behaviour fails or loses the cascade children (documents why the change exists);
  - restore (`from = 1`, with `backup`): a database at migration 1 with seeded rows, then a pending migration 2 that leaves an orphan row. `runMigrations` throws the named error; the handle is closed; no `-wal`/`-shm` file is left; `bak-v1` still exists. Reopening the file with `openSqlite` shows one row in `__drizzle_migrations` and exactly the seeded rows (counts and ids), with `PRAGMA foreign_keys` = `1`. A second `runMigrations` on the reopened file throws the same error and leaves the same state.
  - `from = 0`, with `backup`: a fresh file whose first migration leaves an orphan row. `runMigrations` throws, and the file and its `-wal`/`-shm` are gone.
  - Without `backup`: throws, and the message says "not restored".
  - Callers: `openProjectDb` and `openAppDb` on the restore case rethrow the named error without a second-close error.
  - `foreign_keys` is `1` after a successful run; no-pending-migration runs do not touch the pragma.
  - Existing `migrate.test.ts` cases pass. Standard gates.
- Docs: `docs/spec/02-domain-model.md` §7 migrations: one paragraph on the runner's foreign-key handling and the automatic restore (`from > 0`) or removal (`from = 0`).
- Parallel: none (schema owner).

#### S2-T05 Migration `0002`: node set, scene and card links
- Goal: the schema can express the workflow invariants (ANALYSIS §2). One forward migration, tested. Only the `node` table is rebuilt; every other change is `ALTER TABLE … ADD COLUMN`.
- Files: `C/project/schema.ts`, `S/events/node.ts`, `S/entities.ts`, `migrations/project/0002_*.sql` (new) + `meta/*` (generated with `pnpm --filter @kine/core db:generate:project`, then the data steps added by hand), `C/project/migrate-0002.test.ts` (new), test fixture builder `C/project/__fixtures__/v2-db.ts` (new), `C/commands/scene/create.ts` and the extraction write in `C/node-work/scenes.ts` (set `script_version_id`, see below).
- Depends on: S2-T05a, S2-T02, S2-T04c (no code creates `style` or `shot` nodes any more).
- Refs: `workflow-requirements.md` Domain invariants; spec 16 §4 (studio node type); FK map read from `migrations/project/0000_wide_violations.sql` and `0001_certain_lila_cheney.sql` (only `card.node_id` references `node`, `0000:62`).
- IDs: W1, W8, W17, W19, W22.
- Data/IPC:
  - `NODE_TYPES` = `idea, script, sheet, scenes, shots, film, editor, studio` (`studio` only on canvas `studio`, used by S5; adding it now avoids a second `node` rebuild; W1 conflict stated in A-4). `node` is rebuilt (create `__new_node`, copy, drop, rename) for the new CHECK. Safe because of S2-T05a: with foreign keys off, dropping `node` neither fails on `card.node_id` (`0000:62`, `no action`) nor cascades.
  - Data steps, in this order, **before** the copy into `__new_node`:
    1. Re-point cards: every card whose `node_id` is a `shot` node gets `node_id = scene.shots_node_id` of its `shot.scene_id`. Every such scene has a Shots node, because `shot.create` refuses a scene without one (`C/commands/shot/create.ts:78`).
    2. The copy into `__new_node` excludes `type IN ('style','shot')` rows (all `scene:%` rows are `shot` nodes). `style` rows hold only a position; the data is in `project.style_json`.
    3. Positions: Script node at the old default (0,0) → (380,0); Scenes node at (600,0) → (1160,0); Shots and Sheet nodes at their old computed defaults → the W8 slots of S2-T03; any node not at an old default keeps its position (A-13).
  - `scene.script_version_id` TEXT **NULL** FK → `script_version.id`, added with `ALTER TABLE scene ADD COLUMN` (no `scene` rebuild: `scene_subject` and `dialogue_line` reference `scene` with `ON DELETE cascade`, `0001:9,52`, and `shot.scene_id` with `no action`, `0000:230`). "Set on every scene" is enforced in code: `scene.create` and the extraction write set it to the project's approved script version, with unit tests. Backfill: `project.script_locked_version_id`; if that is null, the `script_version` row with `approved_at IS NOT NULL` (at most one, `script_version_one_approved_uq`); if neither exists, the column stays `NULL` and `scene.detail` (S2-T08) returns `scriptVersionId: null`. The migration never aborts on this.
  - `scene.approved_at` backfill (the column exists since `0000`): every scene with `shots_node_id IS NOT NULL` gets `approved_at = COALESCE(approved_at, <that Shots node's created_at>)`. This keeps the invariant "a Shots node exists only after its scene is approved".
  - Behavior change for those scenes (review 2 m3), stated: today a scene with a Shots node refuses only `estDurationSec`; slugline and summary stay editable (`C/commands/scene/update.ts:18-22`). S2-T05 itself changes no command. From S2-T09 on, the approval guards refuse every edit of an approved scene, so these backfilled scenes become fully locked (slugline and summary too). That is what W19 asks for, and S2-T09's acceptance tests it on a backfilled scene.
  - `scene_subject.look_id` freeze for backfilled scenes (review 2 m2), in the same data step, after `look_id` is added and after the `approved_at` backfill: for every `scene_subject` row whose scene was just backfilled approved and whose `look_id` is `NULL`, set `look_id` to the look S2-T09 would freeze (rule A-6): the subject's first locked look (`look.locked_sheet_asset_id IS NOT NULL`) in look order. `look` has no order column (`0001:33-46`), so look order is `ORDER BY look.id`: look ids are ULIDs (`C/domain/subjects.ts:73`), which sort by creation time. S2-T08 and S2-T09 use the same order. A subject with no locked look keeps `look_id = NULL`, as a live approval would. This makes the approved content immutable (`workflow-requirements.md:57`) and lets S2-T06's `lookUsage` count these scenes.
  - Scenes approved only through the old list approval (`node.approval = 'approved'` on the Scenes node, `C/commands/scene/scenes-approve.ts:22`) and **without** a Shots node are **not** backfilled: per-scene approval is an irreversible confirmation (W19, OPEN-2) the user never gave for each scene. They show "Not approved" and stay editable, which is today's behaviour for them (editable until a Shots node exists). Listed for the owner as Q14 with this default. The real project on disk has no scenes (LEDGER baseline), so no real data is affected.
  - `scene.text` TEXT NULL (written in S2-T07). `scene_subject.look_id` TEXT NULL FK → `look.id` (`ADD COLUMN`, no rebuild).
  - `scene.autopilot_json` kept, unused (forward-only; dropping it needs a `scene` rebuild and gains nothing). `NODE_STATES` unchanged (`paused` stays, Q5).
  - If drizzle-kit emits a rebuild for `scene` or `scene_subject`, the builder replaces it by hand with `ALTER TABLE … ADD COLUMN` and leaves the generated snapshot as is. Check: `grep -c "DROP TABLE" migrations/project/0002_*.sql` prints `1` and that statement is `DROP TABLE \`node\``.
- Acceptance: `migrate-0002.test.ts`:
  - Build (review 2 m4): `v2-db.ts` copies `0000`, `0001` and a journal cut to those two entries into a temp migrations folder, creates `<tmp>/project.db` with `openSqlite`, runs `runMigrations` on the temp folder (without backup), and seeds. The migration under test then runs through **`openProjectDb(<tmp>, { migrationsFolder: <real migrations/project> })`**, the production path. It passes `backup` (`C/project/db.ts:36`) and writes `schema_version` (`:38-40`). Asserting the backup and `schema_version` through `runMigrations` alone would not work.
  - Seed: a Style node; a moved Script node; a default Scenes node; a scene **A** with a Shots node, two `shot` nodes on `scene:<A>`, shots, cards on those nodes, takes, attempts and jobs; a scene **B** with a Shots node and no shots; a scene **C** with no Shots node on a list-approved Scenes node; one row in **every** table that references a rebuilt or touched table: `card`, `take`, `attempt`, `job`, `shot`, `shot_look`, `scene_subject`, `dialogue_line`; for the look freeze: on scene A, a subject with an unlocked look and two locked looks, and a subject with no locked look; on scene C, a subject with a locked look;
  - variants: `script_locked_version_id` set; null with an approved version; null with no approved version.
  - After the open it asserts: `__drizzle_migrations` has 3 rows; `project.schema_version = 3`; the CHECK rejects `style` and `shot`; cards of scene A point at A's Shots node; no `scene:%` and no `style` rows; for each of `card`, `take`, `attempt`, `job`, `shot`, `shot_look`, `scene_subject`, `dialogue_line` the row count and the set of ids equal the seed; `node_idem_key_unique` and `node_canvas_idx` exist again; `PRAGMA foreign_key_check` returns no rows; positions as specified; `scene.script_version_id` per the three backfill variants; `approved_at` set on A and B, `NULL` on C; scene A's `scene_subject.look_id` = the first locked look by `look.id` for the first subject and `NULL` for the subject with no locked look; scene C's `look_id` stays `NULL` (not backfilled approved); `<tmp>/project.db.bak-v2` exists.
  - Unit tests: `scene.create` and the extraction write set `script_version_id`.
  - A second test copies the real project (`~/Projects/kine-db/my-first-film/project.db`) to a temp dir **if present** (skipped otherwise; the file is never committed), migrates the copy and runs `foreign_key_check`.
  - Standard gates.
- Docs: `docs/spec/02-domain-model.md` scene, node, scene_subject tables (A2 §1.3 rows 02:104-117, 02:116 noted unused, 02:144-148), migration list.
- Parallel: none (schema owner). **Owner gate**: the orchestrator records owner consent before this commit lands, because the real project is rewritten (with a backup) the next time the owner opens the app (§6).

#### S2-T06 `look.lock` and unlock
- Goal: locking a variant works (today it fails at runtime, A1 §0.3). W14: a locked variant cannot change or unlock while used.
- Files: `C/domain/lock.ts` (new), `C/commands/subject/look-lock.ts` (new), `C/commands/subject/look-unlock.ts` (new) (or one command with `locked: boolean` if `S/commands/subject.ts:79` already declares that shape), `C/domain/subjects.ts` (`lookUsage` counts `shot_look` **and** `scene_subject.look_id` of approved scenes), tests. Source: adapt `task/02/2.08` (`faf21ab`) by cherry-picking its lock files only; its derived-look part is not taken (U11).
- Depends on: S2-T05.
- Refs: `workflow-requirements.md` W14; `docs/spec/04-state-machines.md` look lock section.
- IDs: W14.
- Data/IPC: implements the declared `look.lock` command; no schema change.
- Acceptance: unit tests: lock sets `look.locked_sheet_asset_id`; unlock and `sheet.generate`/`sheet.upload` on that look are refused while a shot or an approved scene uses it, with a G9-style message (names the reason and the next step); `R/sheets/LockDialog.tsx:91` and `LookList.tsx:70` calls now succeed (renderer unit test with a fake client). e2e `sheet-node.spec.ts` lock step passes. Standard gates.
- Docs: `docs/spec/03-api-contract.md` `look.*` row, `docs/spec/04-state-machines.md` look lock.
- Parallel: S2-T07 (disjoint core files).

#### S2-T07 Scene text at extraction
- Goal: W17 needs the scene text. Scenes extracted after script approval store their slice of the approved script.
- Files: `C/node-work/scenes.ts`, a pure helper `C/domain/scene-text.ts` (new) + test, `tooling/fake-claude/fixtures/*` if a fixture needs a second scene.
- Depends on: S2-T05.
- Refs: W17.
- IDs: W17.
- Data/IPC: writes `scene.text` (`scene.script_version_id` is already written since S2-T05); no LLM schema change (ruling A-5: the text is cut from the approved script markdown between the scene's slugline and the next slugline, deterministic, no Claude call; listed in §8.2).
- Acceptance: unit tests on the helper (first, middle, last scene; slugline missing → text `null`); scenes extracted in the fake-claude flow carry text and version id. Standard gates.
- Note: S2-T05 also edits `C/node-work/scenes.ts`; S2-T07 runs after it, never beside it.
- Docs: `docs/spec/02-domain-model.md` `scene.text` row.
- Parallel: S2-T06.

#### S2-T08 Scene detail query
- Goal: one query returns everything the scene panel shows (W17).
- Files: `S/queries/scene.ts` (`scene.detail`; the file exists and is already in `S/queries/index.ts`), `C/queries/scene-detail.ts` (new; the registered query, top level because queries are discovered only as `C/queries/*.ts`, §3), `C/queries/scene-detail/*` (new; helpers) + tests.
- Depends on: S2-T07.
- Refs: `REF/scene-review.html`, `REF/scene-approved.html`, `R/scenes/design/ScenePanel.tsx` props.
- IDs: W17.
- Data/IPC: new query `scene.detail {sceneId}` → number, name, status, `scriptVersionId` (nullable, S2-T05 backfill rule), slugline, estimated duration, character count, location (subject, variant name, locked image asset), summary, text, characters (subject, locked image asset, look used), props (subject, variant), film look (from `project.style_json` + `scene.style_override_json`, read-only), approved flag, `shotsNodeId`.
- Acceptance: unit tests with a seeded project, including "look used" = `scene_subject.look_id` when set, else the subject's first locked look in look order (`ORDER BY look.id`; `look` has no order column, `0001:33-46`; ruling A-6), else `null`. Standard gates.
- Docs: `docs/spec/03-api-contract.md` queries table.
- Parallel: none.

#### S2-T09 `scene.approve` per scene
- Goal: approval belongs to one scene, is irreversible and starts nothing (W19, C13).
- Files: `S/commands/scene.ts`, `C/commands/scene/approve.ts` (new) + test, guards in `C/commands/scene/{update,delete,reorder}.ts`, `C/commands/subject/*` (scene_subject edits), `C/domain/scene-status.ts` (new; row status), `C/commands/scene/scene-commands.test.ts` (any case that edits the slugline or summary of a scene with a Shots node is replaced by the `locked` refusal and listed in the commit body).
- Depends on: S2-T08.
- Refs: `REF/scene-approve-confirm.html` (copy), W19.
- IDs: W19, W16, C13.
- Data/IPC: new command `scene.approve {sceneId}`: writes `scene.approved_at`, freezes `scene_subject.look_id` to the look used (A-6, look order `ORDER BY look.id`, the same rule as the `0002` backfill); no unapprove (OPEN-2); `scenes.approve` stays until S2-T11b removes it.
- Acceptance: unit tests: approve sets `approved_at` once (second call returns `already_approved`); after approval `scene.update` (slugline, summary and duration), `scene.delete`, `scene.reorder` of that scene and its `scene_subject` changes are refused (`locked`); the same refusals hold for a scene backfilled approved by `0002` (seeded through the S2-T05 fixture builder), which today could still change its slugline and summary (behavior change per W19, S2-T05 m3 note); no job, attempt or LLM run is created by approving (C13); row status derives Not approved / Approved / In progress / All approved per `docs/spec/04-state-machines.md` §6. Standard gates.
- Docs: `docs/spec/04-state-machines.md:183-184` (Scene lock per A2 replacement), `docs/spec/03-api-contract.md:98`.
- Parallel: none.

#### S2-T10 Project screen layout host
- Goal: the project page has the regions of `canvas-app-view.html`: title bar with the project tab, left Outline panel slot (240 px), canvas, right slot for the inspector or the 420 px scene panel, status bar.
- Files: `R/canvas/ProjectScreen.tsx` + CSS module (removed in favor of `k-*`), `R/store/index.ts` (`ui.selection {kind: 'node'|'scene'|'card', id}`, `ui.rightPanel`), `R/canvas/ProjectScreen.test.tsx`.
- Depends on: S2-T04b.
- Refs: `REF/canvas-app-view.html`, `H/design/docs/app-shell.md`.
- IDs: G6, M8.
- Data/IPC: none.
- Acceptance: live-seeded `canvas-app-view` regions title bar (`0 0 1440 44`, measured with the tab-strip mask, §3, Q19: S2-T10 was judged on the verifier's box `410,0,340,44`, which S2-T10b's test proves equals the measured `regions/canvas-app-view.masks.txt`), status bar and panel frames ≤ 2 % (content of outline and inspector comes in S4). The Outline/Assets switch, Canvas/List switch and Share render as drawn and do nothing (U26, existing inert behavior from the fixture). G6 and M8 behavior specs pass on the live app. Standard and UI gates.
- Docs: `docs/spec/13-ui.md` project screen section.
- Parallel: S2-T06, S2-T07 (renderer vs core, disjoint).

#### S2-T10b Measure the tab-strip mask (Build amendment 2)
- Goal: write each title-bar screen's tab-strip box from the reference HTML, so live-seeded gates read it instead of a typed box (§3, Q19), and make the live tab strip's active state a behavior check.
- Files: `apps/desktop/tests/visual/measure-regions.mjs`, `apps/desktop/tests/visual/measure-regions.test.mjs`, `apps/desktop/tests/visual/regions/{canvas-app-view,scene-review,scene-approve-confirm,scene-approved,home-a-history,home-a-empty}.masks.txt` (new), `apps/desktop/tests/visual/regions.sh` (`-m <masks file>`: appends each mask box to every region it runs; a full-screen diff runs as region `full 0 0 <vw> <vh>`), `apps/desktop/tests/visual/README.md`, `apps/desktop/tests/behavior/G6-home-tab-not-closable.spec.ts`.
- Depends on: S1-T04, S2-T10.
- Refs: the six reference HTML files with a title bar; `H/design/components/bundle.css:78` (`.k-tab`).
- IDs: G6.
- Data/IPC: none.
- Acceptance: `node tests/visual/measure-regions.mjs` writes a masks file for exactly the six screens that have a `.k-tab` (none for `canvas-full-pipeline`, `canvas-node-spec`, `home-spec`), from selectors only. Test (`measure-regions.test.mjs`): the `canvas-app-view` box is `410 0 340 44` and the `home-a-history` box is `450 0 340 44` (±1 px); `regions.sh -m` changes the diff of a region that crosses the box only inside it, and leaves a region that does not cross it unchanged. The existing `regions/*.txt` and `*.icons.txt` files are unchanged. The G6 live spec also asserts `k-tab--active` on the project tab and not on Home on the project screen, and the inverse on Home; if the live title bar does not use that class, the builder stops (plan gap). The live-seeded `canvas-app-view` title bar re-run with `-m regions/canvas-app-view.masks.txt` is ≤ 2 % (percent recorded in the verification file). Standard gates; G6 behavior spec.
- Docs: `apps/desktop/tests/visual/README.md` (`*.masks.txt` format, `-m`, and the tab-strip mask in the **Masks** paragraph's list of allowed masks).
- Parallel: any S2 task that does not touch `apps/desktop/tests/visual/` or the G6 spec (none of the remaining S2 tasks does).

#### S2-T10c Measure live node boxes (Build amendment 3)
- Goal: crop live-seeded node regions at the live node's box, measured from the live DOM (§3 "Live node regions"), so a node gate measures the node and not the live viewport's offset.
- Files: `apps/desktop/tests/visual/measure-regions.mjs` (`--live <screen>`), `apps/desktop/tests/visual/regions.sh` (`-l <live file>`), `apps/desktop/tests/visual/crop.mjs` (only if the shifted masks need it), `apps/desktop/tests/visual/measure-regions.test.mjs`, `apps/desktop/tests/visual/README.md`.
- Depends on: S1-T04, S2-T10b (same files; built on its version).
- Refs: `REF/canvas-full-pipeline.html` (node layer origin `left:60px;top:80px`); `docs/redesign/verification/S2-T16.md` (the live Script box `840,349` and the viewport transform).
- IDs: none (harness).
- Data/IPC: none.
- Acceptance:
  - With the fixture server running, `node tests/visual/measure-regions.mjs --live canvas-full-pipeline` writes `out/visual/canvas-full-pipeline.live.txt` in the §3 format, one line per region whose live element is inside `.react-flow__viewport`, from selectors only. Regions outside it get no line.
  - Tests in `measure-regions.test.mjs`, starting their own fixture server as the S1-T04 known-box test does:
    - Every written box equals `getBoundingClientRect()` of the same selector and index on the live page (±1 px).
    - Every `dx dy` equals the live origin minus the reference origin.
    - A viewport scale other than 1 makes `--live` exit 1, and so does a selector with one or more live elements whose count differs from the reference count.
    - A selector with no live element (on `canvas-full-pipeline` today `k-node--idea.0`, `k-node--film.0`, `k-node--editor.0`, `k-node--planned.0`; the live seed, `fixtures/live/seed.ts:56-69`, has none of them) writes a `<name> not-rendered` line, is printed `not rendered`, and `--live` still exits 0 (§3 rule 4).
    - The spec-sheet exception (§3 rule 4), tested on the count-matching function with synthetic counts (the `canvas-node-spec` seed comes in S2-T17): on `canvas-node-spec`, 6 live `k-node--sheet` elements against 13 reference ones give lines for indices 0 to 5 and `not-rendered` lines for 6 to 12, exit 0; 14 live elements exit 1. On every other screen 6 against 13 exits 1.
    - A live box that is not fully inside the screenshot or the `.react-flow` pane, or that intersects `.k-statusbar` or another element over the pane, is written with the flag `off`, and `regions.sh -l` fails that region with `off screen` without cropping (§3 rule 6). Tested on a page whose viewport is panned so one node leaves the pane.
  - Tests on synthetic images, no app:
    - Take a live image that is the reference translated by `(dx, dy)`. With `regions.sh -l`, a region that has a live line gives 0 %. The same region at the reference box gives more than 2 %.
    - A content mask shifted with the region changes the diff only inside the shifted box.
    - A tab-strip mask that crosses a moved region gives equal pixels in the masked area of both crops (§3 rule 3).
    - A live box 2 px taller than the reference fails with `size mismatch`.
    - A region with no live line is cut at the reference box in both images.
    - A region with a `not-rendered` line prints `<name> not rendered` and no percent, and is not cropped (§3 rule 4; review 2 of Build amendment 3, MINOR 1).
    - Without `-l`, every output is the same as today.
  - The committed `regions/*.txt`, `*.icons.txt` and `*.masks.txt` files are unchanged.
  - Recorded in the verification file, no gate here (the node tasks own the gates): every live-seeded `canvas-full-pipeline` region run with `-l`, its percent and its `dx dy`; every region printed `not rendered`; and every region flagged `off screen` (§3 rule 6), each one reported as a plan gap for the planner before S2-T17 is verified.
  - Standard gates.
- Docs: `apps/desktop/tests/visual/README.md`: `--live`, the `.live.txt` format (with the `not-rendered` line and the spec-sheet exception), `-l`, the moved and screen-fixed mask rules, that live files are generated per run, and the live node box in the **Masks** and region paragraphs.
- Parallel: S2-T19 and S2-T10d (neither touches `apps/desktop/tests/visual/`, and no dependency either way). S2-T14, the S2-T16 fix and S2-T17 depend on S2-T10c for verification only (§3 task format): they may be built at the same time on their own files, and their live node gates are judged after S2-T10c merges.

#### S2-T10d Keep app-launching specs out of the behavior run (review 2 of Build amendment 3, MAJOR 1)
- Goal: make "every fixture behavior spec" and `behavior --grep "<ID>"` (§3) runnable without starting Electron, through one mechanism in the behavior config, and give the app-launching tests that have no fixture check yet a port on a live-seeded fixture.
- Files: `apps/desktop/playwright.behavior.config.ts`; `apps/desktop/tests/behavior/G6-home-tab-not-closable.spec.ts` and `M8-panel-dialog-instant.spec.ts` (their app-launching tests, `:23` and `:49`, move out unchanged; the fixture tests stay); `G6-home-tab-not-closable.app.spec.ts` and `M8-panel-dialog-instant.app.spec.ts` (new; the moved tests, bodies unchanged, listed in the commit body; a move, not a deletion); `C7-live-lod-script-scenes.fixture.spec.ts`, `G6-home-tab-not-closable.fixture.spec.ts` and `M8-panel-dialog-instant.fixture.spec.ts` (new ports).
- Depends on: none (the behavior harness exists, S1-T02; the G6 and M8 live tests merged with S2-T10 and S2-T10b, `6133dd6`, `20fbf27`).
- Refs: §3 behavior line and e2e-skip rule; `apps/desktop/playwright.behavior.config.ts:8` (`testDir`, no `testIgnore` today); `R/main.tsx:19` and `vite.fixtures.config.ts:12` (the fixture server exposes `__kineStore`).
- IDs: C7, G6, M8 (ports only).
- Data/IPC: none.
- Mechanism: at config load, the config reads every `tests/behavior/*.spec.ts` and puts in `testIgnore` each file whose source imports `./live-app` or imports `_electron` from `playwright` or `@playwright/test` (the import name from either module, as the LEDGER grep matches it; review 3 MINOR 4). There is no hand-kept list, so a new app-launching file is caught too. The rule is per file, which is why the mixed files are split first. With `KINE_LIVE_APP=1` the list is empty. No agent sets the flag in this run (§3).
- Acceptance:
  - `pnpm --filter @kine/desktop behavior --list` lists no test from the eight app-launching files (§3, with the G6 and M8 ones now `G6-home-tab-not-closable.app.spec.ts` and `M8-panel-dialog-instant.app.spec.ts`) and every test from every other spec file, including the fixture tests of `G6-home-tab-not-closable.spec.ts` and `M8-panel-dialog-instant.spec.ts`. `--list` with `--grep "C1"`, `"C3"`, `"C7"`, `"G6"`, `"G8"`, `"H10"`, `"M4"` and `"M8"` lists only fixture tests, or zero tests where no fixture test has that ID (review 3 MINOR 4: `--grep "G8"` and `"H10"`, and `"C1"` before S2-T19, end in Playwright's `No tests found` with exit 1, `runner/index.js:6761-6769, :7239`; the verification file records that output and exit code as the pass for those greps, and shows that no app-launching test is listed). `KINE_LIVE_APP=1 pnpm --filter @kine/desktop behavior --list` lists the eight files too (it only lists; nothing is run). The outputs go in the verification file.
  - Ports, each with the assertions of the app-launching test on a live-seeded fixture (steps that need a real project become the seeded project):
    - `C7-live-lod-script-scenes.fixture.spec.ts` on `?fixture=canvas-full-pipeline&source=live`: below 40 % zoom the Script and Scenes nodes render their header only (icon, title, badge), and at 100 % their body.
    - `G6-home-tab-not-closable.fixture.spec.ts` on `?fixture=canvas-app-view&source=live`: tabs `['Home', 'The Last Ferry']`, the project tab selected and `k-tab--active` and Home not, Home without a close control, and pressing "Close The Last Ferry" sets `ui.screen` to `home` (read through `__kineStore`). The "Home is the only tab, active" step needs the live Home screen, which the live fixture does not render before S5-T11a, so it stays with `G6-home-tab-not-closable.spec.ts:5` (the static `shell-home` fixture) and is listed in the verification file.
    - `M8-panel-dialog-instant.fixture.spec.ts` on `?fixture=canvas-app-view&source=live`: the Outline aside and the inspector frame are at their final state as soon as the selection changes (no transition, no animation, opacity 1), set through `__kineStore` as the live test sets it. The scene-panel part is added by S2-T11a, once the live scene panel exists.
  - The ported app-launching tests are kept, unchanged and unrun.
  - `grep -lE "live-app|_electron" apps/desktop/tests/behavior/*.fixture.spec.ts` prints nothing.
  - A bare `pnpm --filter @kine/desktop behavior` passes. Its spec count is recorded as the fixture-only baseline (S1's 56 included the app-launching tests).
  - Standard gates.
- Docs: the config's header comment (`playwright.behavior.config.ts:3-4`) states the `testIgnore` rule, the `.app.spec.ts` name for app-launching tests and `KINE_LIVE_APP`. No README is edited (S2-T10c owns `tests/visual/README.md`). Once it merges, the orchestrator's LEDGER command can be replaced by the §3 command (an orchestrator step).
- Parallel: every S2 task except S2-T16 (which depends on it for verification only) and S2-T11a (which extends the M8 port; it is built on S2-T10d's version). No other task touches `playwright.behavior.config.ts` or these spec files, and S2-T10d depends on none.

#### S2-T10e Reference framing for live fixtures; partly shown nodes (Build amendment 4)
- Goal: the live-seeded fixtures open each canvas screen at the reference's own pan, read from the reference DOM, and `--live` / `regions.sh -l` compare the part of a node that the reference shows (§3 rule 7). Then the node gates on `canvas-app-view` and the scene screens measure the node, not the framing.
- Files: `apps/desktop/tests/visual/measure-regions.mjs` (static: writes `regions/<screen>.view.txt`; `--live`: reads it, classifies full, partial and hidden, writes `vis`, `framing`, `hidden` and `overmask`), `apps/desktop/tests/visual/regions.sh` (`-l` reads the new fields; `-l` with a file that does not exist exits 2 and names the path, in place of today's silent fallback to reference-box crops at `regions.sh:53`, review of Build amendment 4, MINOR 3), `apps/desktop/tests/visual/crop.mjs` (only if the clipped masks need it), `apps/desktop/tests/visual/measure-regions.test.mjs`, `apps/desktop/tests/visual/regions/{canvas-full-pipeline,canvas-app-view,scene-review,scene-approve-confirm,scene-approved}.view.txt` (new, generated by the script and committed), `apps/desktop/tests/visual/README.md`, `R/fixtures/live/view.ts` (new: parses a view file and returns the opening view for a fixture name, from `import.meta.glob('../../../../tests/visual/regions/*.view.txt', { query: '?raw', import: 'default', eager: true })`, the `?raw` pattern `R/onboarding/DoneStep.tsx:9` already uses) + `view.test.ts` (new), `R/fixtures/live/LiveFixture.tsx` (`:15`: `setOpeningViewport({ ...openingViewFor(name), zoom: 1 })` replaces the typed `{ x: 60, y: 80, zoom: 1 }`; `60,80` stays only as the fallback for a screen with no view file). If Vite, `tsc` or the lint refuses that import from outside `src/renderer`, the fallback is a `LiveSeed.viewport` field in `R/fixtures/live/seed.ts`, set on every seed whose screen has a view file. `seed.test.ts` then reads each view file with `node:fs` and asserts that the field equals its `view` line. The builder records which way was taken, and invents no third way.
- Depends on: S2-T10c (same visual files; built on its version), S2-T19 (owns the opening view, `R/canvas/live/flow.ts:41-52`, and the zoom-1 line in `LiveFixture.tsx`).
- Refs: `REF/canvas-full-pipeline.html`, `REF/canvas-app-view.html`, `REF/scene-review.html`, `REF/scene-approve-confirm.html`, `REF/scene-approved.html` (`.k-canvas` and its first child, line 13 of each); `H/design/components/bundle.css:198` (`.k-canvas` `overflow:hidden`); `docs/redesign/verification/S2-T10c.md` (off-screen finding).
- IDs: none (harness).
- Data/IPC: none.
- Acceptance:
  - `node tests/visual/measure-regions.mjs` writes view files for exactly the five screens above, from selectors only. A test asserts the §3 rule 7 expected values (`view`, `pane` and the `over` classes per screen: none on `canvas-full-pipeline`; `k-minimap`, `k-ctoolbar` and `k-zoom` on `canvas-app-view`; `k-minimap` and `k-zoom` on `scene-review` and `scene-approved`; those two plus `k-dialog` on `scene-approve-confirm`). It also asserts that no view file is written for `canvas-node-spec`, `home-a-history`, `home-a-empty` or `home-spec`. Every other committed `regions/*` file is unchanged.
  - `view.test.ts`: the parser reads a view file. Each of the five fixture names gets its file's `view` at zoom 1, and a name with no file gets `60,80`.
  - Tests in `measure-regions.test.mjs` (own fixture server, as in S2-T10c):
    - `--live canvas-full-pipeline` writes the same lines as before this task (every region full; `dx dy` `240 44`).
    - `--live canvas-app-view` writes `0 0` as `dx dy` on every node line, `hidden` (with its clipped box) for `k-node--scenes.0`, `vis` on `k-node--shots.0` and `.2`, a full line on `.1`, `not-rendered` for `k-node--film.0`, and an `overmask` line for each over-pane box. `k-node--shots.0` is the case that proves the clip of §3 rule 7 (raw live box `276 -106 828 320`, reference box `276 0 828 214`): its line is `k-node--shots.0 276 0 828 214 0 0 vis 276 44 828 170 276 44 828 170`.
    - `--live scene-review` writes `0 0` on every node line and a full line for `k-node--scenes.0`.
    - The `framing` flag is tested on a page panned so that a reference-hidden node enters the pane, and on a page panned by 2 px so that a full, a partial and a hidden line each get `framing` from the offset alone.
    - No `over` line and no `overmask` is written for a box that only shares an edge with the pane (`k-inspector` on `canvas-app-view`, `k-detail` on the scene screens).
  - Tests on synthetic images, no app:
    - A partial region whose live image equals the reference inside `V` gives 0 % with `-l`, and is cut at `V_ref` and `V_live`.
    - A `V_live` 2 px narrower than `V_ref` fails with `size mismatch`.
    - An `overmask` box drawn differently in the two images leaves the partial region at 0 %.
    - A `hidden` line prints `<name> hidden` with no crop and no percent.
    - A `framing` line prints `framing mismatch` and sets rc = 1.
    - `regions.sh -l <path that does not exist>` exits 2 and prints the path, with no crop.
    - A region on a screen with no view file, and every run without `-l`, gives the same output as today.
  - The C1 (with its M4 assertions, S2-T19), C4, G6 and M8 fixture specs that open `canvas-app-view` are checked against the new framing: every pointer coordinate they use must still fall on an empty pane point. C1's `emptyPoint` (pane + `24,88`, `C1-zoom-range.fixture.spec.ts:29-30`) lies left of Shots at x 276. C4 fits the view before its drag (`C4-marquee-select.fixture.spec.ts:24-26`). G6 and M8 set state through the store. A coordinate that now falls on a node is moved to an empty point and listed in the commit body. No spec is run in this session (LEDGER owner rule "skip the playwright tests in verifications"); the verification file says "not run (owner rule)" for each.
  - Recorded in the verification file, no gate here: each `canvas-app-view` and `scene-review` line from `--live`, with its class, `V` boxes and `-l` result, and the live-seeded full-screen percent of both screens.
  - Standard gates (this session: `pnpm turbo run lint typecheck test && bash scripts/guard.sh` plus `node --test tests/visual/*.test.mjs` in verification; the builder runs `pnpm verify`).
- Docs: `apps/desktop/tests/visual/README.md`: the view file and its lines, the opening view, the full, partial and hidden classes, the `vis`, `hidden`, `framing` and `overmask` lines, and what `-l` prints for each. The `R/fixtures/live/LiveFixture.tsx` comment at `:14` names the view file.
- Parallel: S2-T13, S2-T05, S2-T06, S2-T07 (core files; disjoint, no dependency either way). Not with S2-T11a (`seed.ts`, `seed.test.ts` on the fallback path), S2-T11b (`LiveFixture.tsx`), S2-T15 (`measure-regions.mjs` and its test) or S2-T17 (`seed.ts`, `seed.test.ts` on the fallback path). All four are built on S2-T10e's version. S2-T11a, S2-T11b, S2-T14, S2-T17 and S2-T18 depend on it for verification only.

S2-T11 is split in two commits (review M7): (a) the node rows and opening the panel, (b) the approve dialog and the removal of list approval.

#### S2-T10f Part regions and live-only masks (Build amendment 5)
- Goal: the region tooling of §3 rule 8, so the Scenes node, the scene panel and the approve dialog are gated part by part. A missing or excepted part then no longer fails or hides the rest.
- Files: `apps/desktop/tests/visual/measure-regions.mjs` (the fixed part selector list of §3 rule 8, per screen; the static run writes part lines into `regions/<screen>.txt` and writes `regions/<screen>.livemasks.txt`; `--live` writes live boxes for the parts, including the `k-detail` and `k-dialog` parts, applies the first-N count rule to part selectors, and subtracts the heights of `not-rendered` parts in the size checks of their region; review of Build amendment 5: writes `u31` live masks and exits 1 on an incomplete `img` in a measured region), `apps/desktop/tests/visual/regions.sh` (new option `-k <live masks file>`, content masks moved with the live box; `-k` with a missing file exits 2 and names the path), `apps/desktop/tests/visual/measure-regions.test.mjs`, the regenerated `regions/{canvas-full-pipeline,canvas-app-view,scene-review,scene-approve-confirm,scene-approved}.txt` and the new `regions/<same five>.livemasks.txt`, `apps/desktop/tests/visual/README.md` (parts, `-k`, the two mask kinds), `docs/redesign/baseline.md` (static percent of every part).
- Depends on: S2-T10e (same visual files; built on its version).
- Refs: `docs/redesign/verification/S2-T11a.attempt1.md` (region analysis), the five reference files above, `H/design/components/bundle.css:213-215, :244, :247`.
- IDs: none (harness).
- Data/IPC: none.
- Acceptance:
  - The static run writes, for the selectors only, `scenes-head.0`, `scenes-row.0` to `.6` and `scenes-foot.0` on the five screens, and `detail-head.0`, `detail-section.0` to `.5` and `detail-foot.0` on the three scene screens. It also writes `dialog-part.*` on `scene-approve-confirm`. A test asserts, on `scene-review`, that `scenes-row.6` holds the text "58 more scenes", that the first `.k-overline` of `detail-section.5` reads "Edit with Claude", that `detail-foot.0` holds "Approve scene", and that `dialog-part.0` on `scene-approve-confirm` is the `k-dialog__title`. Region lines written before this task are unchanged.
  - `livemasks.txt`: a test asserts a `count` line on `scenes-foot.0` (and on `k-node--scenes.0`) on all five screens, `count` lines in `k-node--shots.0` and `.1` on `canvas-full-pipeline`, `count` lines for the S01 and S02 head and footer texts wherever their boxes lie inside a region on the three scene screens and `canvas-app-view` (review MINOR 3); a `u29` line in `scenes-row.4` on `scene-review` and `scene-approve-confirm` and in `scenes-row.3` on `scene-approved`, and no `u29` line on `canvas-full-pipeline` or `canvas-app-view`; and one `u31` line (the scenes `.k-ghost`) on each of the five screens (review MINOR 4).
  - `--live` exits 1 if an `img` inside a measured region is not `complete` with `naturalWidth > 0` (synthetic test; review MINOR 8).
  - Synthetic tests: a part selector with fewer live than reference elements writes `not-rendered` for the remaining indices and exits 0, and with more it exits 1; a `k-detail` part below a heading that is 22 px taller live is cropped at its live box (0 % on a translated copy); a hidden region with a 36 px `not-rendered` part and a live height 36 px smaller is not `framing`; a `-k` mask moves with the region and is not applied without `-l`.
  - The S2-T10e verifier's follow-up (LEDGER 2026-11-29, surviving mutant): a `classifyFramed` test that a node inside the pane which overlaps an over-pane box is `partial`.
  - The live classes and `dx dy` of every node region on the five screens are unchanged from S2-T10e (test). Standard gates.
- Docs: `apps/desktop/tests/visual/README.md`.
- Parallel: the S2-T11a fix commit, with one shared file. The unmerged S2-T11a commit edits `apps/desktop/tests/visual/README.md`, which this task owns. Merge order: S2-T10f first, then S2-T11a is rebased onto it, keeping both README edits (an orchestrator merge step; review MINOR 6). Not parallel with S2-T15 (both edit `measure-regions.mjs` and its test; S2-T15 is built on this version).

#### S2-T11a Live Scenes node rows; a row opens the scene panel
- Goal: Scenes node rows per W16 (number, slugline, status from S2-T09's row status); clicking a row opens the live scene panel in the right slot (R1) with the W17 sections in order, read-only; the panel's Approve button is rendered as drawn and opens nothing until S2-T11b. The row keeps today's "Create videos" button and handler (`ScenesNode.tsx:444-449`) so the e2e flows keep working; S2-T14 replaces it with the drawn "Generate videos" row button.
- Files: `R/nodes/ScenesNode.tsx` (renders `R/canvas/design/ScenesNodeView.tsx`; the inline edit form, add/delete/move-down controls, the "Approve list" button and the style-override editor leave the node, U24/U25), `R/nodes/ScenesNode.module.css` (removed), `R/nodes/ScenesNode.test.tsx` (the "Approve list" cases at `:88`, `:143-145`, `:163` replaced by row-status cases), `R/scenes/ScenePanelLive.tsx` (new; wires `R/scenes/design/ScenePanel.tsx` to `scene.detail`), `R/store/index.ts` (`ui.selection` kind `scene`), tests; `R/fixtures/live/seed.ts` (review 2 of Build amendment 3, MAJOR 2; review 3 MINOR 1: the `scene-review` seed sets the existing `LiveSeed.selection` field, `seed.ts:13-14`, to `{ kind: 'scene', id: <S05> }`; `install` already sets `selection` and `rightPanel: rightPanelFor(selection)` from it, `LiveFixture.tsx:18-20`, so the live-seeded `scene-review` opens the panel, as its gate needs; no `ui` part is added; Build amendment 5: `LiveSeed.media` maps every asset id the S05 panel shows (five: three characters, one location, one prop) to its `scene-data.ts` placeholder), `R/fixtures/live/media.ts` (new, Build amendment 5: builds the `data:image/svg+xml` placeholder of §3 rule 8 from a `PlaceholderImage` at its drawn size, with token colours from computed `:root` styles), `R/fixtures/live/LiveFixture.tsx` (Build amendment 5: decodes the seed's `media` and installs the media resolver override before mounting; nothing else changes), `R/cards/GenerationCard.tsx` (Build amendment 5: one media resolver hook consulted by `imageUrl`, `:254`, and by `mediaUrl`, `:252`; no other change), `R/fixtures/live/seed.test.ts` (the `scene-review` seed's selection names a seeded scene; every asset id the panel shows has a `media` entry); behavior spec `R1-row-opens-panel.spec.ts` (new; fixture spec on `?fixture=scene-review&source=live`, §3 e2e-skip rule 1), `M8-panel-dialog-instant.fixture.spec.ts` (extended from S2-T10d: the scene panel frame (`.k-detail`) is at its final state as soon as a scene is selected, on the live-seeded `scene-review`; the static M8 tests stay); e2e `scenes.spec.ts` (not edited unless §3 e2e-skip rule 2 needs it).
- Depends on: S2-T09, S2-T10, S2-T10b (tab-strip mask file), S2-T10d (file order: it creates the M8 port this task extends), S2-T10e (verification only: reference framing and partly shown nodes on `scene-review`, §3 rule 7; file order for `seed.ts` and `seed.test.ts` if S2-T10e took the fallback), S2-T10f (verification only: part regions and live-only masks, §3 rule 8; Build amendment 5).
- Refs: `REF/canvas-full-pipeline.html` Scenes node, `REF/scene-review.html`, `canvas-nodes.md` Scene review panel.
- IDs: W16, W17, R1, M8.
- Data/IPC: none (`scene.detail` from S2-T08). `scenes.approve` still exists.
- Acceptance: live-seeded canvas-full-pipeline "Scenes" region and its parts recorded (at the live node box, §3; ≤ 2 % is met in S2-T14, once the row button is the drawn one). Live-seeded `scene-review` (tab-strip mask, §3, Q19; `regions.sh -m … -l … -k regions/scene-review.livemasks.txt`; Build amendment 5, §3 rule 8), region by region:
  - **Gated ≤ 2 %:** `scenes-head.0`; `scenes-row.0`, `.1`, `.2` and `.5`; `scenes-row.4` (S05, selected, with its `u29` title mask); `scenes-foot.0` (with its `count` mask); `detail-section.0` to `.4` (Scene, Scene text, Characters, Location and props, Style; the thumbnails are the fixture placeholders of §3 rule 8, unmasked); `detail-foot.0`; `k-zoom.0`.
  - **Excepted here, gated later:** `scenes-row.3` (S04 keeps "Create videos" in this task; gated by S2-T14). `scenes-row.6` is `not rendered` (U31, no "N more" row is built); it is gated by the task that builds the owner's U31 answer and printed as an exception by S4-T22 while U31 is open. `detail-head.0` is recorded: the slugline heading wraps under the U29 default. It is gated by the task that builds the U29 answer and printed as an exception by S4-T22 while U29 is open. Its string is gated by a unit test ("S05 · " + the slugline). `detail-section.5` (Edit with Claude) is `not rendered` and is gated by S4-T06. `k-tree.0` is recorded (static baseline 2.31 %, `baseline.md`; outline content is S4-T15, which gates it). `k-minimap.0` is recorded (static baseline 19.76 %; gated by S4-T16). `k-node--shots.0` to `.2` are recorded (no shot card is seeded yet, so the live node is the empty strip and `size mismatch` is expected; S03 is gated by S2-T15 and S01 and S02 by S4-T09). `k-node--scenes.0` and `k-detail.0` whole are recorded, because their parts carry the gate (§3 rule 8).
  - Unit test: the live Scenes footer string for the seed (the `count` mask's replacement).
  - Node regions use the S2-T10e opening view and §3 rule 7 (Build amendment 4): `k-node--scenes.0` full, `k-node--shots.0` to `.2` partial (each compared on its visible `240×320` part left of the panel), `k-node--sheet.0` to `.3` `not rendered` (until S2-T17) or `hidden` (not gated here). This seed's selection opens the panel, so the live pane ends at 1020 as in the reference.
  - Placeholder media (§3 rule 8): `imageUrl` and `mediaUrl` return today's `app-media://` URLs when no override is installed, and the seed's placeholder URL under the live fixture (unit tests). `grep -rn --exclude='*.test.*' "<setter name>" apps/desktop/src/renderer` lists calls only under `R/fixtures/` besides its definition (review MINOR 2; re-review N2: unit tests may call the setter directly, so test files are excluded from the check). On the live-seeded `scene-review`, every thumbnail `img` is `complete` with `naturalWidth > 0` when measured (S2-T10f check; review MINOR 8).
  - Static scene-review parts are recorded, not gated (§3 rule 8, review M3). A `framing mismatch` (which §3 rule 7 sets for an offset over 1 px) or an `off screen` on this screen is a failure that the builder reports and does not mask. The R1 row press uses the Scenes node in the pane at its reference place (`300,104`). Footer "Add scene" calls the existing `scene.create`. R1 and M8 pass on the live-seeded `scene-review` (fixture specs above), and a `ScenesNode` unit test checks that a row press opens the panel. The `scenes.spec.ts` flows this row would have changed (inline edit, delete, reorder and "Approve list", `:100-151`) are carried by core command tests (e2e skipped, §3): `scene.update`, `scene.delete`, `scene.reorder` (the engine keeps them, U24) and `scenes.approve` (`S/commands/scene.ts:45-49`), each reading the persisted values back after closing and reopening the project directory (the relaunch), and `scenes.approve` asserting the node approval. Standard and UI gates.
- Docs: `docs/spec/13-ui.md:81` (Scenes row text from A2), `R/nodes/ScenesNode.tsx:1` comment updated; `H/MIGRATION.md` is **not** touched here (S3-T08).
- Parallel: none.

#### S2-T11b Approve a scene from the panel; remove list approval
- Goal: Approve in the panel opens the confirmation (R3) and calls `scene.approve`; after approval the lock note shows and Generate videos is unlocked (R4); before approval Generate videos is locked with the reason (R6). The old list approval leaves engine and UI.
- Files: `R/scenes/ScenePanelLive.tsx`, `R/scenes/design/ApproveSceneDialog.tsx` (wiring only), `R/nodes/ScenesNode.tsx` (`:451` `onApprove` handler removed), `C/commands/scene/scenes-approve.ts` (delete) + its test, `S/commands/scene.ts` (drop `scenes.approve` payload/result), the command registry entry, `R/store/index.ts` (the approve confirm's open state is `ui.approveSceneId: string | null`, set by the panel's Approve, cleared by Cancel and after `scene.approve`, so a seed can open it), `R/fixtures/live/seed.ts` (review 2 of Build amendment 3, MAJOR 2: new seeds `scene-approve-confirm`, the `scene-review` seed (S05 selected through `LiveSeed.selection`) plus `ui.approveSceneId` = S05, and `scene-approved`, the pipeline seed with scene S04 from `SCENE_APPROVED`, `R/fixtures/scene-data.ts:116`, approved and selected through `LiveSeed.selection`; both from their static fixture data only; review 3 MINOR 1: `LiveSeed` gains an optional `ui` partial that holds only `approveSceneId`; Build amendment 5: each new seed's `media` maps the panel's locked asset ids to their `scene-data.ts` placeholders, §3 rule 8), `R/fixtures/live/LiveFixture.tsx` (review 3 MINOR 1: `install` merges the seed's `ui` partial after it sets `selection` and `rightPanel`, `LiveFixture.tsx:18-20`, without overwriting either), `R/fixtures/live/seed.test.ts` (key list extended to the five seeds; each new seed parses with the project-snapshot schema; the selected and confirm scene ids exist in the seed), tests; behavior specs `R3-approve-confirm-dialog.fixture.spec.ts`, `R4-approved-lock-note.fixture.spec.ts`, `R6-generate-videos-locked.fixture.spec.ts` and `G1-approve-dialog-focus.fixture.spec.ts` (new; on the live-seeded `scene-review`, `scene-approve-confirm` and `scene-approved`; the static specs stay); e2e `scenes.spec.ts` (not edited unless §3 e2e-skip rule 2 needs it).
- Depends on: S2-T11a, S2-T10e (file order: S2-T10e changes `LiveFixture.tsx:15` first; verification: the two new seeds open at their screens' `view` from `regions/scene-approve-confirm.view.txt` and `regions/scene-approved.view.txt`, §3 rule 7), S2-T10f (verification only: parts and live-only masks, §3 rule 8; Build amendment 5).
- Refs: `REF/scene-approve-confirm.html`, `REF/scene-approved.html`, `REF/scene-review.html` footer.
- IDs: W19, R3, R4, R6, G1.
- Data/IPC: `scenes.approve` removed (no caller left after this commit).
- Acceptance: live-seeded scene-approve-confirm and scene-approved, judged at the S2-T10e opening view (Build amendment 4) with the tab-strip mask (§3, Q19) and the live-only masks (`-k`, §3 rule 8). Build amendment 5: the full-screen percent of both screens is recorded, not gated. Under the U29 default the panel heading and the dialog title wrap. The Shots nodes have no seeded cards until S2-T15 and S4-T09, and the outline and minimap content come in S4-T15 and S4-T16. S4-T22 gates the full screens, with the U29 and U31 exceptions printed while those are open. Gated ≤ 2 % (review of Build amendment 5, MINOR 9). On `scene-approve-confirm`: `scenes-row.0`, `.1`, `.2`, `.4` (S05, selected, with its `u29` title mask) and `.5`. On `scene-approved`: `scenes-row.0`, `.1`, `.2`, `.4` and `.5` (all unselected; S04 is the selected row there). On both: `scenes-head.0`, `scenes-foot.0` (`count` mask), `detail-section.*`, `detail-foot.0` and `k-zoom.0`; on `scene-approve-confirm` also `dialog-part.1` and later (text, note, actions). `scenes-row.3` (S04) stays excepted until S2-T14 on `scene-approve-confirm`. On `scene-approved`, `scenes-row.3` (S04, selected, with its `u29` title mask) needs the drawn "Generate videos" button from S2-T14: it is excepted here and gated by S2-T14. Recorded, gated later as in S2-T11a: `scenes-row.6` (U31), `detail-head.0` and `dialog-part.0` (U29; their strings are unit-tested), `detail-section.5` on `scene-approve-confirm` (Edit with Claude, S4-T06), `k-tree.0` (S4-T15), `k-minimap.0` (S4-T16), `k-node--shots.*` (S2-T15, S4-T09), and the whole `k-node--scenes.0`, `k-detail.0` and `k-dialog.0`. The node regions of both screens are recorded with their §3 rule 7 class: Scenes full, Shots partial, Sheets `not rendered` or `hidden`. On `scene-approve-confirm` the `k-dialog` box is an `overmask` wherever it crosses a Shots crop. A `framing mismatch` (§3 rule 7, an offset over 1 px included) fails the task. R3, R4, R6 and G1 (approve dialog focus and return) pass as the fixture specs above. Unit tests: no `scenes.approve` in the command map; in `ScenePanelLive`, Approve sets `ui.approveSceneId` and sends nothing, Confirm sends one `scene.approve`, Cancel sends nothing and clears it. A core test of `scene.update` on an approved scene returns `locked` (the refused edit `scenes.spec.ts` would have checked; e2e skipped, §3). Standard and UI gates.
- Docs: `docs/spec/03-api-contract.md` (drop `scenes.approve`), `docs/spec/04-state-machines.md` §7 (list approval removed).
- Parallel: none.

#### S2-T12 Generate videos: approval gate and rename
- Goal: W20/R6 engine: `scene.generateVideos` refuses an unapproved scene and, on a second call, returns the existing node. The node's state and work do **not** change in this commit (review 2 M2): the Shots node is created in `ready` with no starter, exactly as `scene.createVideos` does today (`C/commands/scene/create-videos.ts:1-2, :25`, Q-1-93). `preparing` and the split come together in S2-T13, so no commit ever has a `preparing` node with nothing to move it on.
- Files: `C/commands/scene/create-videos.ts` → `C/commands/scene/generate-videos.ts` (renamed), `S/commands/scene.ts`, `C/commands/scene/scene-commands.test.ts`; the renderer caller `R/nodes/ScenesNode.tsx:446` (`command('scene.createVideos', …)` → `command('scene.generateVideos', …)`, button label unchanged until S2-T14); e2e `thin-path.spec.ts`, `shots.spec.ts`, `shot-card.spec.ts`. No `C/node-work/shots.ts` yet (it comes in S2-T13). The command registry is a glob (§3), so the rename needs no registry edit.
- Depends on: S2-T11b.
- Refs: W20, W3, C5, C13.
- IDs: W20, R6, C5, C13.
- Data/IPC: command renamed `scene.createVideos` → `scene.generateVideos {sceneId}` → `{shotsNodeId, created: boolean}`. No alias is kept: the only caller is updated in this commit, so typecheck stays green. Node state at creation: `ready` (unchanged from today).
- Acceptance: unit tests: unapproved → `not_approved`; approved → Shots node row exists in `ready`, linked to the scene, in the command's transaction; second call returns the same id with `created: false`; no job, attempt or LLM run is created (C13). `grep -rn "scene.createVideos" apps packages` prints nothing. The three e2e flows now press "Create videos" on a scene that was not approved, so each gains an approval step before it: `thin-path.spec.ts:239-240`, `shots.spec.ts:84-118` (both presses) and `shot-card.spec.ts` (the `approvedProject()` helper at `:97-110`, used at `:139, :239, :284, :322`) approve the first scene with a `scene.approve` command call (thin-path approves through the panel dialog, as a user would). Shots are still made with `shot.create` (S2-T04b), and no Claude call happens on the press, so card locators are unchanged. Replaced assertions are listed in the commit body; a new assertion in `shots.spec.ts` checks that pressing it on an unapproved scene creates no Shots node. Standard gates. e2e skipped (§3): the gate is the core tests above. The approval steps described for the three e2e specs are not written; the specs are edited only for the rename, because the `grep` above covers `apps` (§3 e2e-skip rule 2).
- Docs: `docs/spec/03-api-contract.md:98`, `docs/spec/02-domain-model.md:115`.
- Parallel: none.

#### S2-T13 Claude splits the scene into shots
- Goal: W20 "Preparing, then Claude splits the scene into shots", node-first: `scene.generateVideos` now creates the Shots node in `preparing` and starts the split; the split writes the shots and their cards.
- Files: `S/llm/split-shots.ts` (new), `S/index.ts` (one `export *` line for it, §3), `C/llm/steps/split-shots.ts` (new) + test, `C/node-work/shots.ts` (new; exports `starter` for type `shots`, found by `C/node-work/registry.ts:22`, so `node.retry` works on a failed split), `C/commands/scene/generate-videos.ts` (create in `preparing`, then start the starter after the transaction, the way `C/commands/node/retry.ts:29-32` does), `tooling/fake-claude/fixtures/slice-1/scene.splitShots/ok.ndjson` (new), `invalid.ndjson` (new), `aliases.json` (new: `{"extract-5": "ok"}`), e2e `thin-path.spec.ts`, `shots.spec.ts`, `shot-card.spec.ts`.
- Depends on: S2-T12.
- Refs: `docs/spec/08-llm-backends.md:285` (`scene.splitShots` step), PLAN 3.02 acceptance (durations ≤ model max), W20, W21.
- IDs: W20, W3, W21, C13, G9.
- Data/IPC: new LLM step `scene.splitShots` on the `claude-cli` backend. fake-claude picks fixtures by step id (`tooling/fake-claude/claude.mjs:3-5`), so the fixture folder is named after the step id. Output per shot: order, duration, prompt text. Duration limit source (ruling A-15; no model is selected at split time): the video model is `project.settings_json.defaultVideoModel` (`S/entities.ts:76`), else the app default `defaults.videoModel` (`S/settings.ts:19`), else none; the limit is that model's manifest max duration; with no model, the limit is the smallest max duration over all `modality: video` manifests in the catalog, so any later model choice still fits. The step input carries the limit; the output schema enforces it and a longer shot is a validation failure (node `failed`, Retry). Writes `shot` rows the way `shot.create` does (`shot.prompt_override` = the prompt, `shot.duration_sec`, `spec_json` from `minimalShotSpec`, `C/commands/shot/create.ts:2, :14-16, :89`) and one `shot_video` card per shot on the Shots node (`not generated`); node → `ready`; on failure → `failed` with a G9 message and the node keeps any output (W4). Node state at creation changes from `ready` (S2-T12) to `preparing`.
- e2e scenarios (review 2 M2). **Not built** (owner rule: e2e skipped, §3 rule 2); kept as the record of what the e2e flows would need. `aliases.json` is used only by `thin-path.spec.ts:174` and is not added; `ok.ndjson` and `invalid.ndjson` are added for the core tests. After this commit, every press runs the split through fake-claude:
  - Fixture format (review 3 m1): the `claude-cli` backend runs with `--output-format stream-json` (`C/llm/backends/claude-cli/args.ts:21-22`), and fake-claude sets the `is_error` exit code only on the `.ndjson` path (`tooling/fake-claude/claude.mjs:68-78`; a `.json` fixture is printed as one line, `:80-87`). Both fixtures are therefore `.ndjson`, copied in shape from `slice-1/script.extract/ok.ndjson` (an `init` event, then a `result` event carrying the structured output). `invalid.ndjson` has the same events with a structured output that fails the step schema (a shot longer than the limit), so the node goes `failed`.
  - `ok.ndjson` returns exactly **one** shot: order 1, duration 4 s, prompt "A paper crane lands on the table." (the values `shots.spec.ts:131-132` already asserts; 4 s must be ≤ the smallest video manifest max, which the builder checks). One shot keeps the single-card locators (`thin-path.spec.ts:246-248`, `shot-card.spec.ts:145-147, :290-291`) unambiguous.
  - `shots.spec.ts` and `shot-card.spec.ts` run with the default scenario `ok` (no `KINE_FAKE_CLAUDE_SCENARIO`, `shot-card.spec.ts:87-90`, `shots.spec.ts:15-19`). `thin-path.spec.ts:174` runs `extract-5`, which `aliases.json` maps to `ok`, as `slice-1/script.extract/aliases.json` already does for extraction.
  - The three specs stop calling `shot.create` for the first shot and use the split's card instead. Each waits for the Shots node to leave Preparing, then addresses the card as before. `shots.spec.ts:101` (`toHaveCount(0)` before the manual shot) becomes `toHaveCount(1)` after the split; the manual prompt/duration edit is replaced by a relaunch check (review 3 m3; the card's Prompt and Duration inputs left the UI in S2-T04b, U24; reading the file checks what was persisted across the close, independent of the snapshot the renderer seeds from S2-T04d on): after `app.close()` the spec opens `<projectRoot>/project.db` read-only with `better-sqlite3`, as `recovery.spec.ts:20, :128` does, and asserts one `shot` row with `prompt_override = 'A paper crane lands on the table.'` and `duration_sec = 4`; after relaunch it asserts the Shots node shows exactly one card (`SH01`) in state `not generated`. This replaces `shots.spec.ts:131-132`.
  - A flow that needs more cards (`shot-card.spec.ts:238-245`, `seedReadyCards(5)`) keeps its extra cards and counts the split's card too (6 cards). Cards are addressed by label (`SH01`…) or `data-state` instead of `.first()`.
  - Every replaced assertion is listed in the commit body.
- Acceptance: unit tests with the fake backend: ok → shots in order with durations within the manifest limit; the three limit sources (project default, app default, none → smallest max) each tested; the Shots node row exists in `preparing` before the LLM run starts (node-first); invalid output → node `failed`, retryable through `node.retry` (starter found by convention); nothing is submitted to a provider (C13). Step schema closed (`additionalProperties: false`) like `script-extract`. e2e skipped (§3): the core tests with the fake backend above are the gate, plus one core test that runs `scene.generateVideos` then the `shots` starter on a seeded approved scene with `scene.splitShots/ok`, closes and reopens the project directory, and reads back one `shot` row (`prompt_override = 'A paper crane lands on the table.'`, `duration_sec = 4`) and one `not generated` card on the Shots node from the project snapshot (what `shots.spec.ts` would have checked across the relaunch). No visual gate (Build amendment 4): this task gates no live node region on any screen, so the reference framing on `canvas-app-view` and the scene screens (§3 rule 7, S2-T10e) does not block it. It changes the created Shots node's state only, and the seeds do not call it. Standard gates.
- Docs: `docs/spec/08-llm-backends.md:280-292` step table row updated (trigger "Generate videos"); `docs/spec/04-state-machines.md` Shots node starts `preparing` (was `ready`, Q-1-93).
- Parallel: none (review 3 M2: S2-T15 now runs `shot-card.spec.ts` and may edit it, so the two file sets are not disjoint; S2-T13 merges first).

#### S2-T14 Generate videos in the UI; Preparing Shots node; focus on second press
- Goal: Generate videos is primary in the panel after approval and appears on the approved row without a Shots node; pressing it shows the new Shots node in Preparing ("Splitting scene", "Claude is splitting the scene into shots"); a second press pans to and selects the existing node.
- Files: `R/scenes/ScenePanelLive.tsx`, `R/nodes/ScenesNode.tsx` (today's "Create videos" row button replaced by the drawn "Generate videos" row button, shown only on an approved row without a Shots node), `R/nodes/ShotsNode.tsx` (preparing state from the reference), `R/canvas/live/focus.ts` (new; pan to node), tests; behavior specs `R5-generate-videos-creates-shots-only.spec.ts`, `C5-second-press-focuses.spec.ts`, `W20-generate-videos.spec.ts`; e2e `thin-path.spec.ts`, `shots.spec.ts`, `shot-card.spec.ts` (button name "Create videos" → "Generate videos"; listed in the commit body).
- Depends on: S2-T13, S2-T10c (verification only: live node gates), S2-T10e (verification only: the `scene-approved` fixture opens at its reference view, §3 rule 7), S2-T10f (verification only: Scenes parts, §3 rule 8; Build amendment 5).
- Refs: `REF/scene-approved.html`, `REF/canvas-full-pipeline.html` (S03 Preparing Shots node, S04 row button).
- IDs: W20, W3, C5, R5, C13.
- Data/IPC: none beyond S2-T12 and S2-T13.
- Acceptance: live-seeded canvas-full-pipeline Scenes ≤ 2 % (live node box, §3) by its parts (Build amendment 5, §3 rule 8): `scenes-head.0`, `scenes-row.0` to `.5` (`.3` is S04 with the drawn "Generate videos" button) and `scenes-foot.0` (with its `count` mask). `scenes-row.6` is `not rendered` (U31), and the whole region is recorded. "Shots S03 (preparing)" is recorded here: its three preparing cards are seeded and gated by S2-T15 (Build amendment 5). On the live-seeded `scene-review`, `scene-approve-confirm` and `scene-approved` (Build amendment 4), `scenes-row.3` (full, at matched framing) is ≤ 2 % (with its `u29` title mask on `scene-approved`, where S04 is the selected row). This gates the drawn "Generate videos" row button on those screens (review of Build amendment 4, MINOR 6). The other Scenes parts stay ≤ 2 % as S2-T11a and S2-T11b left them. The Shots regions (partial) and the Sheet regions (`not rendered` or `hidden`) are recorded with their §3 rule 7 class and `dx dy` (`0 0` expected) and are not gated here; that screen's full screen is gated again by S4-T22. A `framing mismatch` on any line fails the task (§3 rule 7). The C5 spec reads the viewport after the second press relative to the S2-T10e opening view (the pan moves it from there), never against a typed transform. Behavior specs R5, C5, W20 (the row's file names) are fixture specs on `?fixture=canvas-full-pipeline&source=live` and `?fixture=scene-approved&source=live` (seed from S2-T11b). e2e skipped (§3): the three e2e specs are not edited (the button rename is not a typecheck change). Also (headless replacements): unit tests that the Generate videos button shows only on an approved row without a Shots node, that a press sends one `scene.generateVideos`, and that a second press calls `focus.ts` on the existing node and sends nothing; R5's "no attempt" by a core test on the command. Standard and UI gates.
- Docs: `docs/spec/13-ui.md` Scenes and Shots rows; PRD lines change in S3.
- Parallel: none.

#### S2-T15 Video card to the approved design
- Goal: `GenerationCard` renders `R/canvas/design/VideoCard.tsx` for `shot_video` cards with every W24 state except reference avatars (S4-T07) and "approved" (S4-T09, needs take approval). Sheet takes are not changed here (review 3 m4, see Scope).
- Scope (review 3 m4): the swap applies only when `v.kind === 'shot_video'`. The sheet branch (`isSheet`, `R/cards/GenerationCard.tsx:309, :352, :393`) keeps today's markup and the CSS module rules it uses, so the CSS module is reduced to the sheet rules, not removed; it is removed when no sheet caller is left (`R/sheets/LookList.tsx` mounts the card today), by S2-T17 if its one-image redraw stops mounting the card, else by S2-T20. `sheet-node.spec.ts` (`:116, :132` count `generation-card` in the Sheet node) runs unchanged in this task's acceptance.
- Unknown state ruling (review 3 M1, review 4 M1 and m1; H14, DL-29). What the reference draws: `REF/canvas-node-spec.html` draws the unknown card (SH05, `k-vcard--unknown`) with the "Unknown" badge, the note "Submit not confirmed. Check status.", the avatars and, at the right of the bottom row, the same refresh glyph (`M20 11a8 8 0 1 0-2 6`, `M20 5v6h-6`) as the failed card; the glyph appears exactly twice in the file, on those two cards. The caption under it reads "Submit result not confirmed. Check status before retrying to avoid a double charge." So the design puts **one** retry affordance on the unknown card, and no other control. `R/canvas/design/VideoCard.tsx:145, :166-168` already renders that glyph for `failed` and `unknown`; on the live failed card the same glyph is the Retry `k-iconbtn` (`R/cards/GenerationCard.tsx:447-450`). What exists in code: no status check for a canvas attempt before S5 (an unknown submit has no confirmed provider job id; `C/tracker/recover.ts:4` says an unknown attempt is "resolved only by the user (3.12 adds auto-match)"); `attempt.confirmUnknown` (`S/commands/attempt.ts:19`, `C/commands/attempt/confirm-unknown.ts:1-4`) offers only `match` (needs a job id the user types; no design has that field), `resubmit` ("may be charged twice") and `abandon`. Ruling:
  - **The drawn glyph is the unknown card's single entry point.** It renders in the bottom row exactly where the reference draws it, as a `k-iconbtn` wrapping `<Icon name="refresh" size={15} />` (the failed card's markup, `GenerationCard.tsx:447-450`), with `aria-label="Resubmit"`, an existing string (`GenerationCard.tsx:466`). The label is not "Retry", because this control does not check status first (Q18). The card renders no other action while the confirm is closed, so today's separate Resubmit/Abandon button row is removed and the closed card matches the reference box for box.
  - Pressing the glyph sends no command. It opens today's DL-29 inline confirm (`data-testid="confirm-resubmit"`, `GenerationCard.tsx:356-362, :473-484`), restyled `k-btn--sm` only, with today's copy and buttons plus Abandon moved into it: "This may charge twice", **Confirm** (the only control that calls `attempt.confirmUnknown {action: 'resubmit'}`), **Abandon** (calls `{action: 'abandon'}`; the card goes `failed` with Retry) and **Cancel** (closes, sends nothing). While the confirm is open the glyph is hidden, as today's Resubmit button is (`!confirming`, `:463`), so exactly one control named "Resubmit" exists at any time. Copy is today's; no string and no action is invented. Moving Abandon into the confirm is the only layout change, and it is not drawn in the reference either way (the confirm is an opened state the reference does not show).
  - `match` stays engine-only, as today (no UI calls it).
  - The status check H14 asks for ("Retry first checks status") is not built on canvas; it is owner question Q18 (§8.1) with this default. H14 is met here only in its "never resubmit blindly" part: no submit without the Confirm press.
  - Region gate (review 4 m1): no mask is needed for the unknown card. The closed card has the reference's rows and height, and the opened confirm is not a reference state, so it is not diffed. The §3 mask list no longer names this card (A-17).
- Files: `R/cards/GenerationCard.tsx` (shot branch → `VideoCard`; sheet branch unchanged), `R/canvas/design/VideoCard.tsx` (re-review of Build amendment 5, N1; props only: an optional poster image source, drawn as an `img` inside `.k-poster` (`VideoCard.tsx:72-76`) when given; the `{color, shade}` placeholder prop, `:29`, stays for the static fixture), `tests/visual/measure-regions.mjs` (review 3 MINOR 3: a per-screen extra selector list with `canvas-node-spec: ['k-vcard--*']`, expanded as `k-node--*` is, `measure-regions.mjs:72-76`; per screen so that no other screen's regions file gains card lines), `tests/visual/measure-regions.test.mjs` (the extra list is applied to `canvas-node-spec` only), `tests/visual/regions/canvas-node-spec.txt` (regenerated with the `k-vcard--<state>` lines), `R/cards/GenerationCard.module.css` (reduced to the sheet rules), `R/cards/badge.ts` (new; state map), `R/cards/GenerationCard.test.tsx`; behavior specs `W24-video-card-states.spec.ts` (on the static `?fixture=canvas-node-spec`), `C13-nothing-generates.spec.ts` (on `?fixture=canvas-full-pipeline&source=live`); `R/fixtures/live/seed.ts` and `R/fixtures/live/seed.test.ts` (Build amendment 5, the shot-card seed: on every seed built by `pipelineSnapshot`, the `shots`, `cards`, `takes`, `attempts` and `shotsCards` sections hold exactly the cards `SHOTS` draws, `R/fixtures/canvas-data.ts:198-246` (5 on S01, 5 on S02, 3 on S03). Each card is in the state its `ShotCardSpec` names, as far as rows can express it. S03's node is `preparing`, and its three cards use the same row recipe as S2-T15's `preparing` unit test in `GenerationCard.test.tsx` (review MINOR 10). Shot prompts and durations come from the spec. No undrawn shot is added, so the S01 and S02 counts are `count`-masked, §3 rule 8. `media` maps each seeded poster asset to its `POSTER` colour and `POSTER_SHADE`, and the poster `mediaUrl` path goes through the resolver from S2-T11a (review M2). `seed.test.ts` parses the result with the project-snapshot schema and checks the card count and order per Shots node. A drawn state that rows cannot express is a plan gap: the builder stops and reports it); e2e `apps/desktop/e2e/shot-card.spec.ts` (not edited, §3 e2e-skip rule 2; the Acceptance's e2e bullet is the record of the change it would need).
- Depends on: S2-T04b; S2-T13 (file order: S2-T13 rewrites `shot-card.spec.ts`, so S2-T15 is built on S2-T13's version of the spec and merges after it; review 3 M2; under the e2e-skip rule S2-T13 does not rewrite the spec, and the order is kept because S2-T15's unit tests use the split's card shape). S2-T10c in file order only (review 3 MINOR 3: both edit `measure-regions.mjs` and its test, so S2-T15 is built on S2-T10c's version); The video card specimen region stays static only (see Acceptance). S2-T10e (file order: `measure-regions.mjs` and its test, so S2-T15 is built on S2-T10e's version; review of Build amendment 4, MINOR 4). Build amendment 5: S2-T10f (file order: `measure-regions.mjs` and its test; verification: parts and `count` masks), S2-T14 (verification only: the Preparing Shots node that the S03 gate needs) and S2-T11b (file order: `seed.ts`, `seed.test.ts`).
- Refs: `REF/canvas-node-spec.html` "Video card: every state", `H/design/components/GenerationCard.md`, `states-and-feedback.md:11`, `canvas-nodes.md:36`, DL-29.
- IDs: W24, W9, C7, C13, H10, H14 (no blind resubmit only; check-first part is Q18), G9.
- Data/IPC: none. Quality label from the selected/current take kind: `draft` → "Draft 480p", `final`/`standard` → "Final". `cancelled` and `lost` attempt states keep their current rendering (no design, §8).
- Test hooks kept (review 3 M2): `VideoCard` keeps `data-testid="generation-card"`, `card-badge`, `card-note` and `confirm-resubmit`, and the `data-state` and `data-card-id` attributes, so the locators in `shot-card.spec.ts:290-318`, `thin-path.spec.ts:246-264` and `overlay.spec.ts:118` still resolve. Where the reference's badge copy differs from today's text (for example the not-generated badge that `thin-path.spec.ts:249` reads), the spec assertion is changed to the reference copy and the change is listed in the commit body.
- Acceptance:
  - Static canvas-node-spec "video card states" region ≤ 2 %, measured per card at the `k-vcard--<state>` boxes this task adds to `regions/canvas-node-spec.txt` (review 3 MINOR 3; the `k-vcard--selected` modifier line is not gated, its box is a ready card's) (avatars region excluded until S4-T07, approved card excluded until S4-T09; the unknown card is diffed unmasked per the ruling above). There is no live-seeded run of this region (review 2 of Build amendment 3, MAJOR 2): the reference draws the cards as a specimen row, while live cards render only inside a Shots strip, and several drawn states repeat a shot id (`CARD_STATES`, `R/fixtures/canvas-data.ts:319-333`) or show a clock value. The live card is tied to the gated pixels instead: for each state below, a `GenerationCard.test.tsx` case builds the card, take and attempt rows for that state (fixed clock) and asserts that the live card renders `VideoCard` with props equal to that state's `CARD_STATES` entry on every prop except `poster` and `avatars` (review 3 MINOR 2: those two are fixture placeholders, `poster(POSTER.x)` a colour and shade pair at `canvas-data.ts:188` and `AVATARS` the letters `A M H` at `:166`, while the live poster comes from the take's media and the live avatars from sheet references). `poster` is asserted present on the states whose entry draws one; `avatars` is asserted absent until S4-T07 and present from S4-T07, which flips that assertion. States: preparing, not generated (dashed, "No video yet", Generate), waiting, submitting ("Sending to provider"), generating (elapsed), downloading (percent), ready, paused ("Offline. Resumes when you reconnect."), failed (red border, error, Retry), unknown ("Unknown" badge, "Submit not confirmed. Check status.", the refresh glyph as the single control).
  - Unit tests (`GenerationCard.test.tsx`): on a closed unknown card exactly one button exists, the refresh glyph with accessible name "Resubmit", and no button named "Abandon", "Retry" or "Confirm"; pressing the glyph sends no command and shows the confirm, and hides the glyph; Cancel closes it and sends nothing; Confirm sends exactly one `attempt.confirmUnknown {action: 'resubmit'}`; Abandon in the confirm sends `{action: 'abandon'}`; the glyph control never sends `attempt.retry`, `match` or `resubmit` (only Confirm sends `resubmit`), so no unknown-card control submits before Confirm (H14 "never resubmit blindly"). A failed card's glyph is still the `Retry` button. A sheet take still renders today's sheet markup.
  - e2e (record only, not built: owner rule, e2e skipped, §3 rule 2): `shot-card.spec.ts` would pass. The unknown flow at `:298-318` changes in three assertions, all listed in the commit body: `:300` `getByRole('button', { name: 'Resubmit' })` still resolves to exactly one control (the glyph); `:301` is replaced by an assertion that the card has no `Abandon` button while the confirm is closed and that the confirm contains `Abandon` after the glyph is pressed; before the Abandon step at `:316` the test presses the glyph and clicks `Abandon` inside `confirm-resubmit`. The badge, note, confirm text, Cancel, the double-click guard on `Resubmit` (`:313`) and Abandon → `failed` → `Retry` (`:316-318`) are kept as they are. `thin-path.spec.ts`, `overlay.spec.ts` and `sheet-node.spec.ts` pass. (e2e skipped, §3: none of these e2e specs is edited or run. The `GenerationCard.test.tsx` tests above carry the unknown flow and assert the kept test-hook attributes, so the locators stay valid for a later e2e run.)
  - Live Shots regions (Build amendment 5; the shot-card seed above, §3 rule 8). Live-seeded `canvas-full-pipeline` `k-node--shots.2` (S03, preparing, full) ≤ 2 % at the live node box, and the visible part of `k-node--shots.2` on the three scene screens ≤ 2 % (§3 rule 7, partial). S01 and S02 (`k-node--shots.0`, `.1`) are recorded on every screen: they draw approved cards (S4-T09), avatars (S4-T07), the waiting card and its link (S4-T08). S4-T09 gates them, with their `count` masks. Unit tests: the Shots head sub and footer summary strings for the seeded S01 and S02 (the `count` masks' replacement). With the override installed, a seeded poster's `mediaUrl(…, 'poster')` is the `POSTER` placeholder, and without it the URL is today's `app-media://…?v=poster` (unit tests, §3 rule 8, review M2). A `GenerationCard.test.tsx` case asserts that the live card passes `VideoCard` the resolved poster URL as its image source (re-review N1).
  - Below 40 % zoom no poster renders (C7 fixture spec). H10: `H10-hover-proxy-cap.spec.ts` launches Electron, so a `GenerationCard.test.tsx` case carries it (§3 e2e-skip rule 1): with fake timers, five ready shot cards hovered past the rest delay play at most four muted proxies (`playerPool`, `GenerationCard.tsx:322`), and leaving a card stops its proxy. C13 spec: rendering, selecting and opening a node or card start nothing (`__kineFixtureCommands` holds no command, `LiveFixture.tsx:17`), plus a unit test that selecting and opening a card sends no command. Standard and UI gates.
- Docs: `docs/spec/13-ui.md:89-101` badge table and `:156` (no pulse); the unknown row states the refresh glyph ("Resubmit") that opens the confirm with Confirm, Abandon and Cancel, and points to Q18.
- Parallel: none (review 3 M2).

#### S2-T16 Script node to the approved design
- Goal: the live Script node renders `ScriptNodeView`: mono preview, counts (scenes, characters, locations), read-only note after approval, footer Open drawn and inert (U28). "Duplicate as new version" is **not rendered** until Q3 is answered (S4-T21). The pre-approval paste/edit states keep today's controls restyled with `k-*` (their design is Unspecified, §8).
- Open and preview ruling (Build amendment 3; S2-T16 verifier rulings 1 and 2, `docs/redesign/verification/S2-T16.md`):
  - **Open is inert.** No source defines what Open does. `REF/canvas-full-pipeline.html:19` draws a plain `<button>Open</button>`, `canvas-nodes.md:23` only names it, and W6, `behavior-and-motion.md` and `workflow-requirements.md` say nothing about it. The earlier text of this row ("Open opens the existing read-only script view") named a view that does not exist apart from the node: before this task the only read-only view was the approved node's own full-text preview (`R/nodes/ScriptNode.tsx` at `615f9ee`), which is already on screen. So Open renders as drawn (`k-btn k-btn--secondary k-btn--sm`, label "Open") with no handler: pressing it sends no command and changes nothing. No excerpt/full toggle, no `aria-expanded`, no `open` prop on `ScriptNodeView`. What Open should do is owner question U28 (§8.1).
  - **Preview: today's behavior, before and after approval.** The preview always shows the whole text of the shown version, never an excerpt, in today's bounded scroll box (§1, §8: leave Unspecified behavior as it is). `R/nodes/ScriptNode.module.css` stays, reduced to its existing rule `.preview { max-height: 240px; overflow: auto; }` and its comment, and the wrapper keeps `nodrag nowheel` as today. The cap cannot move to a `k-*` class: `.k-doc` has `overflow:hidden` and no height limit (`H/design/components/bundle.css:237`), and no bundle class gives a capped scroll box. `ScriptNodeView` gets one optional prop, the wrapper class. When it is absent the view renders no wrapper, so the static fixture is unchanged. The live node passes `styles.preview`. Upper-case lines (sluglines and cues) render as `<b>` runs over the whole text, as the reference draws them (A-18). The 7-line seed script fits under the cap, so the region is not affected.
  - S2-T20 does not remove `ScriptNode.module.css`: it holds a layout rule the design does not cover.
- Files: `R/nodes/ScriptNode.tsx`, `R/nodes/script/*`, `R/nodes/ScriptNode.module.css` (kept, `.preview` only), `R/canvas/design/ScriptNodeView.tsx` (optional `duplicate`, default true, as drawn; the optional preview wrapper class; the test hooks `data-testid="script-preview"` and `"script-lock"` and the lock `aria-label` carried over from the old live node), tests.
- Depends on: S2-T10, S2-T10c (verification only: live node gates), S2-T10d (verification only: the C7 fixture spec).
- Refs: `REF/canvas-full-pipeline.html` Script node, `canvas-nodes.md` Script row.
- IDs: W6 (read-only part), W4, W9, C7.
- Data/IPC: counts come from the project snapshot (scene and subject counts by kind); no new query.
- Acceptance:
  - Live-seeded canvas-full-pipeline "Script" region ≤ 2 % at the live node box (§3, S2-T10c, `regions.sh -l`), with the footer "Duplicate as new version" box masked and moved with the node. The verification file states the mask and the measured `dx dy`. The static Script region is not raised above `baseline.md`.
  - Unit tests in `ScriptNode.test.tsx`:
    - The approved node is read-only.
    - Open is one button with no `aria-expanded`. Pressing it sends no command and leaves the preview's text and the node's markup unchanged.
    - With a 30-line text the preview holds every line, both before and after approval, inside a wrapper that carries the `.preview` class and `nodrag` and `nowheel`.
    - Before approval the version picker, "Save script", Edit, "Paste new" and Approve behave as today.
  - C7 low-detail header only (`C7-live-lod-script-scenes.fixture.spec.ts`, S2-T10d).
  - e2e skipped (§3): `script.spec.ts` and `thin-path.spec.ts` are not run; the `ScriptNode.test.tsx` tests above are the gate for the script flow.
  - Standard and UI gates.
- Docs: `docs/spec/13-ui.md:80` follows the code. The row must say: the preview is the shown version's whole text in a scroll box capped at 240 px, before and after approval; the approved node is read-only with the lock note; Open is drawn and does nothing (U28); "Duplicate as new version" is not rendered until Q3 (S4-T21). It must not describe an excerpt or a toggle. Before approval the actions are Paste ("Save script"), "Paste new", Edit and Approve. The row's old "Generate" action is dropped, because no Script generate control exists in the node (`R/nodes/ScriptNode.tsx` at `615f9ee`).
- Parallel: S2-T17, S2-T19.

#### S2-T17 Sheet node to the approved design, without the dev flag
- Goal: W10, W13, W14, W15: header (name, type, badge Locked / Generating / Ready / No sheet), one image of the selected variant, variant chips that switch the image, the dashed "+ Look" / "+ Variant" chip opening a menu with "Generate with AI" and "Upload sheet from this computer" (W13 menu), "No sheet yet" state with Upload and Generate with AI, "Verified for Seedance" and "Voice reference · m:ss" lines, "Used in N scenes" for props and locations. Until S4 the two choices open today's flows (`sheet.upload` and `SheetGenerateDialog`).
- Files: `R/nodes/SheetNode.tsx`, `R/sheets/LookList.tsx` (chips + one image), `R/sheets/IdentityBadge.tsx` (restyle), `R/sheets/AddVariantMenu.tsx` (new), `R/sheets/SubjectFieldsForm.tsx` (no longer mounted in the node; file kept), `R/store/dev-flags.ts` (sheet gate removed), CSS modules removed, `R/fixtures/live/seed.ts` (review 2 of Build amendment 3, MAJOR 2: new seed `canvas-node-spec`, the six sheet-section nodes of `REF/canvas-node-spec.html` in reference order, Ali, the ticket and the ferry deck from `SHEETS` and Nadia, Lantern and Customs from `EMPTY_SHEETS`, `R/fixtures/canvas-data.ts:294-298`, with their subjects and looks built as `pipelineSnapshot` builds them, each at the flow position equal to its reference box origin, `regions/canvas-node-spec.txt:1-6`; no Script, Scenes or Shots node and no node-state specimen, §3 rule 4 spec-sheet exception), `R/fixtures/live/seed.test.ts` (key list extended; the new seed parses with the project-snapshot schema and has six sheet nodes, each with its subject; the nine-node check stays on the pipeline seeds), tests; behavior specs `W13-no-sheet-two-choices.spec.ts` and `G2-add-variant-menu.spec.ts` (on `?fixture=canvas-node-spec&source=live`); e2e `apps/desktop/e2e/sheet-node.spec.ts` (not edited unless §3 e2e-skip rule 2 needs it; what follows is the record of the change it would need: the field assertions at `:117-126` and the look-row and `generation-card` counts at `:115-116, :131-132` follow the new node: the dev-flag step at `:105` goes, fields are no longer on the node, variants are chips; replaced assertions listed in the commit body). If the one-image redraw no longer mounts `GenerationCard` for sheet takes, this task also removes its sheet branch and `R/cards/GenerationCard.module.css` (S2-T15 scope).
- Depends on: S2-T06, S2-T10, S2-T15 (file order: S2-T15 owns `R/cards/GenerationCard.tsx` first), S2-T10c (verification only: live node gates), S2-T10e (verification only: §3 rule 7 on the scene screens; file order for `seed.ts` and `seed.test.ts` if S2-T10e took the fallback, review of Build amendment 4, MINOR 4).
- Refs: `REF/canvas-node-spec.html` sheet section and "+ Look / + Variant menu", `REF/canvas-full-pipeline.html` sheet nodes, `H/design/components/Menu.md`.
- IDs: W10, W13, W14, W15, W4, W9, C7, G2.
- Data/IPC: "Used in N scenes" from `scene_subject` counts in the snapshot (no new query).
- Acceptance: static and live-seeded canvas-node-spec sheet regions (character, prop, location, three "No sheet" nodes) and canvas-full-pipeline sheet regions ≤ 2 % (live-seeded at the live node box, §3). On the live-seeded scene screens, the four Sheet regions are `hidden` (§3 rule 7, Build amendment 4: the reference pane starts right of them). They are not gated there, and a `framing mismatch` on them fails the task. `canvas-node-spec` has no view file and keeps the opening view `60,80`, so its sheet regions stay full under rules 1 and 6. The open add-variant menu is diffed static only: an open menu is not seed state, so on the live-seeded `canvas-node-spec` the G2 spec opens it and checks its items and keyboard. G2 menu keyboard spec on the live menu. Lock from the node works (S2-T06). The subject fields form is not reachable from the node (U-fields, §8). Glyphs map-pin (location), package (prop) and shield-check ("Verified for Seedance") have no SCREEN-MAP key: not rendered, masked per §3 (Q16). (e2e skipped, §3: `sheet-node.spec.ts` is not run; `SheetNode` unit tests check the chips, the menu choices and that no fields form renders, and the S2-T03 brief addition, no overlapping sheet nodes, is a unit test on the seeded layout.) Standard and UI gates.
- Docs: `docs/spec/13-ui.md:82`.
- Parallel: S2-T16, S2-T19.

#### S2-T18 Edges and ports
- Goal: edges Idea→Script→Scenes, Script→every Sheet, each Scenes row port→its Shots node, every Shots→Film, Film→Video editor dashed; ports on the header centre line 22 px from the top; Sheets not wired to Shots (W2).
- Files: `R/canvas/live/edges.tsx`, `R/canvas/live/ports.tsx`, `R/canvas/live/live.test.tsx`, `apps/desktop/tests/behavior/C3-selection-edge.fixture.spec.ts` (new); `R/canvas/nodeTypes.ts` (`withPorts` attaches one handle pair per node type, `:30-32`; the Scenes type needs one source handle per row, so `PORTS.scenes` becomes per-row and the handles are rendered by the row); `R/nodes/ScenesNode.tsx` and `R/canvas/design/ScenesNodeView.tsx` (a `k-handle` source per row, with the row's scene id as handle id); `R/canvas/RootCanvas.tsx` (consumes the derived edges, `:10, :111`).
- Depends on: S2-T11b, S2-T14, S2-T19 (S2-T19 owns `RootCanvas.tsx` before this task), S2-T10e (verification only: §3 rule 7 on `scene-review`), S2-T15 (verification only: the seeded shot cards; Build amendment 5).
- Refs: `canvas-nodes.md` Layout rules, `REF/canvas-node-spec.html` edges note, `REF/canvas-full-pipeline.html`.
- IDs: W2, W8, C3.
- Data/IPC: none (edges are derived; Film/Editor edges activate when those nodes exist, S4-T13).
- Acceptance: unit tests on the derived edge list for a seeded project (one per rule; each Scenes row edge leaves from that row's handle; no Sheet→Shots edge); C3 fixture specs (selection edge) pass; live-seeded canvas-full-pipeline edge layer between Script, Scenes and Shots ≤ 2 % in the regions that contain them (live node box, §3); Scenes parts stay ≤ 2 % (S2-T14; Build amendment 5, §3 rule 8). On the live-seeded `scene-review` (Build amendment 4, §3 rule 7), the gated Scenes parts (full, with the new per-row `k-handle`s; `scenes-row.6` stays `not rendered`, U31) stay ≤ 2 %. So does the partial `k-node--shots.2` (S03, seeded by S2-T15), whose visible `240×320` part holds the incoming row edge's end. Build amendment 5: `k-node--shots.0` and `.1` (S01, S02) are recorded until S4-T09 gates them, because their seeded cards draw states that come in S4-T07 to S4-T09. On `canvas-app-view` the Shots regions (S01 and S03 partial, S02 full) are recorded with their percent and not gated here, because the selected card and the inspector content come in S4 and the screen is gated by S4-T22's full screen. Scenes is `hidden` there. A `framing mismatch` on any line of `scene-review` or `canvas-app-view` fails the task (§3 rule 7). The edges between those boxes have no visual gate on these screens until S4-T22 (full screen). Edges between node boxes have no visual gate until S4-T22's canvas body diff; until then they are covered by the edge-list unit tests and the C3 specs (`C3-selection-edge.spec.ts` launches Electron and is not run, §3; the edge-list unit tests and a new `C3-selection-edge.fixture.spec.ts` on `?fixture=canvas-full-pipeline&source=live`, selecting a node and asserting its incoming edge uses `brand-mark`, carry it). Standard and UI gates.
- Docs: `docs/spec/13-ui.md` canvas edges paragraph (per-row Scenes ports, no Sheet→Shots edge).
- Parallel: none (shares `ScenesNode.tsx` with S2-T14 and `RootCanvas.tsx` with S2-T19).

#### S2-T19 Canvas surface: toolbar, zoom control, marquee
- Goal: mount `CanvasToolbar` and `ZoomControl` on the live canvas; Select and Hand tools switch the drag mode; fit view; clicking the zoom value resets to 100 % (C1); the marquee is dashed `brand-mark` (C4).
- Files: `R/canvas/RootCanvas.tsx` (+ remove its CSS module and the direct `lucide-react` import at `:5`), `R/canvas/design/CanvasToolbar.tsx`, `R/canvas/design/ZoomControl.tsx` (props wired), `R/canvas/live/flow.ts`, `R/styles/canvas.css` (new; imported from `R/main.tsx` next to `base.css`; marquee rule on React Flow's selection element using only `var(--brand-mark)` and the bundle's dashed border token; ruling A-12), `apps/desktop/tests/behavior/C1-zoom-range.fixture.spec.ts` and `C4-marquee-select.fixture.spec.ts` (new), tests.
- Depends on: S2-T10.
- Refs: `REF/canvas-app-view.html` toolbar and zoom, `H/design/components/{CanvasToolbar,ZoomControl}.md`.
- IDs: C1, C4, M4.
- Data/IPC: none.
- Acceptance: live-seeded canvas-app-view toolbar and zoom regions ≤ 2 %. C1 click-to-reset and the C4 dashed `brand-mark` marquee are checked by `C1-zoom-range.fixture.spec.ts` and `C4-marquee-select.fixture.spec.ts` (new) on `?fixture=canvas-app-view&source=live`, with the assertions of the app-launching `C1-zoom-range.spec.ts` and `C4-marquee-select.spec.ts`, which are not edited or run (§3); M4 passes as `M4-no-node-animation.spec.ts` plus the M4 assertions of `C1-zoom-range.spec.ts:47` in `C1-zoom-range.fixture.spec.ts`. "Add node", undo and redo render as drawn and do nothing (U23, no engine undo; §8). The toolbar and zoom glyphs mouse-pointer (Select), hand (Hand), square-plus (Add node), corners (Fit) and minus (Zoom out) have no SCREEN-MAP key: the buttons render with their `aria-label` and no glyph, masked per §3 (Q16). Shortcut tooltips come in S4-T17. The live-seeded fixtures still open at viewport scale 1, which §3 rule 4 needs: a fixture behavior spec reads the `.react-flow__viewport` transform on `?fixture=canvas-full-pipeline&source=live` and `?fixture=canvas-app-view&source=live` and asserts scale 1; once S2-T10c is merged, `measure-regions.mjs --live` does not exit 1 for scale on either screen. Standard and UI gates.
- Docs: `docs/spec/13-ui.md` canvas surface paragraph.
- Parallel: S2-T16, S2-T17.

#### S2-T20 Remove leftovers
- Goal: remove code with no design: `R/ui/Panel.tsx` and `FallbackNode` (if no caller is left; Idea gets a real renderer in S4-T14, so the fallback stays until then if needed), `R/ui/AppFrame.tsx`, `R/ui/Gallery.tsx` (only if `e2e/ui.spec.ts` no longer needs it), remaining canvas CSS modules listed in ANALYSIS §1.1 #9 except `R/nodes/ScriptNode.module.css` (kept by S2-T16, Build amendment 3), direct `lucide-react` imports outside `R/shell/icons.tsx`.
- Files: as named; `R/canvas/nodeTypes.ts`.
- Depends on: S2-T11a to S2-T19.
- Refs: SCREEN-MAP icons.
- IDs: none new (cleanup).
- Data/IPC: none.
- Acceptance: `grep -rn "from 'lucide-react'" R/ | grep -v shell/icons.tsx` prints nothing under `R/canvas`, `R/nodes`, `R/cards`, `R/scenes`, `R/sheets`; no unused export (lint); every diff number from S2 unchanged. Code glyphs without a SCREEN-MAP key (the Q16 "code" list, for example `Network`, `Pencil`, `ArrowDown`, `LockOpen`) are removed with their components or left unrendered, never substituted; the remaining ones are reported in the verification file. Standard and UI gates.
- Docs: none.
- Parallel: none.

### S3 Docs sweep

Scope: every A2 §1 row not already fixed in S2, the 31 home differences (A2 §3), agent guidelines pointing at the handoff, `workflow-requirements.md` linked as canonical (never copied). The 6 handoff-internal conflicts (A2 §2) are reported, not edited. Must finish before S4.

Each task: apply the A2 replacement text for its rows; where A2 says **Unspecified**, write "Unspecified (owner): <question id>" instead of choosing; verify by grep that the old statement is gone. Gates: standard (docs only, so `pnpm verify` stays green) plus the grep list in the commit body.

| Task | Files | A2 rows | Parallel |
|---|---|---|---|
| S3-T01 `docs: S3-T01 align the PRD` | `docs/PRD.md` | §1.2 (17 rows); link `workflow-requirements.md` from the pipeline paragraph | T02–T07 |
| S3-T02 `docs: S3-T02 align domain and state machines` | `docs/spec/02-domain-model.md`, `04-state-machines.md` | §1.3, §1.4 rows not done in S2 (keyframe kinds → "Unspecified (Q1)"; node `paused` → "Unspecified (Q5)"; look `source` → "derived from `asset.origin`") | T01, T03–T07 |
| S3-T03 `docs: S3-T03 align api, llm, offline and architecture` | `docs/spec/03-api-contract.md`, `08-llm-backends.md`, `09-offline-errors.md`, `01-architecture.md` | §1.5, §1.6 (autopilot removed; `sheet.writePrompt`, `scene.edit` steps named as planned in S4) | T01, T02, T04–T07 |
| S3-T04 `docs: S3-T04 align the ui spec` | `docs/spec/13-ui.md`, `14-testing.md:126` | §1.7 rows not done in S2; keys table gets C2/C10; Export entry point Film footer | T01–T03, T05–T07 |
| S3-T05 `docs: S3-T05 align the studio spec with home A` | `docs/spec/16-studio.md`, `docs/spec/README.md` DL-42/43/45/46 cross-links | §3 rows 1–31 (Unspecified rows: 3 default, 12, 16, 17, 18 per-filter, 23 menu, 24 draft chip, 27, 28, 29 marked with §8 ids) | T01–T04, T06, T07 |
| S3-T06 `docs: S3-T06 align the project plan` | `docs/spec/PLAN.md` | §1.8 (rows superseded with a pointer to `docs/redesign/PLAN.final.md`; PL-26 closed) | T01–T05, T07 |
| S3-T07 `docs: S3-T07 mark superseded slice plans` | `docs/plans/slice-{1,2,3,5,6,7}.md`, `docs/plans/group-B.md`, `docs/plans/slice-B.md` | §1.9 (banner at top; DL-15 quote amended) | T01–T06 |
| S3-T08 `docs: S3-T08 update status and migration notes` | `docs/PHASE-2-STATUS.md`, `H/MIGRATION.md` (banner + rows of A2 §1.10 only; ruling §2), remaining code comments of A2 §1.10 still present after S2 (grep). A2 says to remove the `S/entities.ts:102` comment "with the column", but the plan keeps `scene.autopilot_json` (S2-T05), so the comment is replaced with: "`scene.autopilot_json`: unused and never written (W21, DL-50: nothing generates automatically). Kept because migrations are forward-only." | §1.10 | after T01–T07 (touches code comments that S2 may have moved) |
| S3-T09 `docs: S3-T09 point agent guidelines at the handoff` | `docs/process/README.md:22`, `docs/process/review-checklists.md:41-42`, `.claude/skills/kine-*/SKILL.md` and `.claude/agents/kine-*.md` (source-order lines only), `AGENTS.md` (anything S2-T01 left) | §1.11, §1.12 | after T08 |
| S3-T10 `docs: S3-T10 record the docs sync` | `docs/redesign/DOC-SYNC.md` | Files changed, statements replaced, statements left (with reason), the 6 handoff conflicts of A2 §2 for the owner, the read-only handoff rows of A2 §1.12 (`H/AGENT-GUIDE.md:41`, `H/PROMPT.md:37,90`) reported for the owner and not edited, the untracked `docs/behavior-and-motion.md` (left; owner decides), a grep table proving no old statement remains ("Create videos", "autopilot", "sub-canvas", "Style node", "Approve list", "three images per character", "presentation-only") | last |

S3 exit: the slice verifier re-runs the grep table and `pnpm verify`.

### S4 Remaining canvas features

Order follows dependencies. Every UI task names its reference and runs the UI gates.

#### S4-T01 Subject extraction creates sheet nodes
- Goal: sheet nodes appear live (W10): after script approval, characters, props and locations are extracted and one Sheet node per subject is created node-first at the W8 Sheets column.
- Files: adapt `task/02/2.01` (`4bbdb7d`): `C/domain/extract-subjects.ts` (new), `C/llm/steps/script-extract.ts` (already returns `subjects`, `S/llm/script-extract.ts:36-52`), `C/commands/subject/create.ts`, tests. The `RootCanvas.tsx` part of that branch is not taken (the canvas changed in S2).
- Depends on: S3 done.
- Refs: W10, W2, `REF/canvas-full-pipeline.html` sheets column.
- IDs: W10, W2, W3, W8.
- Data/IPC: none new (uses `subject`, `look`, node type `sheet`).
- Acceptance: unit tests with fake claude: subjects created once (idempotent on re-run), "nothing invented" (null fields stay null), nodes stacked at x 800 from y 150 with 24 px gaps; e2e `sheet-node.spec.ts` no longer creates subjects by command (e2e skipped, §3: not edited or run; a core test checks that the extraction creates the subjects). Standard gates.
- Docs: `docs/spec/PLAN.md` 2.01 row marked done by redesign.
- Parallel: S4-T05.

#### S4-T02 Upload a sheet as a named variant
- Goal: W12 Upload path and its side panel ("Upload sheet": Name, Choose file, "PNG or JPG. One image holding every view.", Selected file with dimensions "· copied into the project folder", Cancel, Add).
- Files: `S/commands/sheet.ts` (`sheet.upload {subjectId, name, path}`), `S/queries/sheet.ts` (`sheet.probeUpload {path}` → `{width, height, ok}`), `C/commands/sheet/upload.ts` (PNG/JPG only by magic bytes; webp refused), `C/queries/sheet-probe-upload.ts` (new; top level, §3), `R/sheets/UploadSheetPanel.tsx` (new), `R/sheets/AddVariantMenu.tsx` (Upload opens the panel), tests; behavior spec `R7-add-variant-two-paths.spec.ts` (upload half).
- Depends on: S4-T01.
- Refs: `REF/canvas-node-spec.html` "Upload sheet" panel.
- IDs: W12, W14, R7, G1.
- Data/IPC: payload changes from `{lookId}` to `{subjectId, name, path}`; the file path comes from the existing host `dialog.openFile` (`S/host-rpc.ts`) with PNG/JPG filters; the command creates a new `look` + imported asset + take.
- Acceptance: canvas-node-spec "Upload sheet" region ≤ 2 % (static and live). Unit tests: PNG and JPG accepted, webp and a renamed non-image refused with a G9 message, file copied under the project folder, variant named. Panel focus behavior per G1. Standard and UI gates.
- Docs: `docs/spec/03-api-contract.md:95`.
- Parallel: S4-T05.

#### S4-T03 Claude writes the sheet prompt
- Goal: W12 Generate with AI engine: Claude writes the sheet prompt from name, description, reference images, skills; the node's locked variants are attached automatically; output per type (W11).
- Files: `S/llm/sheet-write-prompt.ts` (new), `S/index.ts` (one `export *` line, §3), `C/llm/steps/sheet-write-prompt.ts` (new) + test, `S/commands/sheet.ts` (`sheet.writePrompt`, `sheet.generate {subjectId, name, description, referenceAssetIds, skillIds, modelId, prompt}`), `C/commands/sheet/generate.ts`, `C/llm/templates/sheet.ts` (kept only as the per-type output wording passed to Claude: character front without head, back with head, face; prop front, side, back, detail; location one wide 16:9), fake-claude fixtures.
- Depends on: S4-T02.
- Refs: W11, W12, OPEN-1 (four prop angles).
- IDs: W11, W12, R7.
- Data/IPC: new LLM step and the payload above; `sheet.generate` creates a new variant (look) node-first; the image model list comes from manifests with `modality: image`.
- Acceptance: unit tests: the step input carries the auto-attached locked variants; output schema closed; location requests 16:9 per the model manifest params; generate refused on a locked look. Standard gates.
- Docs: `docs/spec/08-llm-backends.md` step table (`sheet.writePrompt`).
- Parallel: S4-T05. Shared file: both add one line to `S/index.ts` (review 2 m5). Merge order S4-T03, then S4-T05; the second merge keeps both lines (orchestrator merge step, §3). Core steps and commands are found by glob, and the fake-claude fixture folders differ (`sheet.writePrompt/`, `scene.edit/`).

#### S4-T04 Generate with AI side panel
- Goal: the side panel of `canvas-node-spec.html` ("New look · <name>" / "New variant · <name>": name, description, "Claude turns this into the sheet prompt. You can edit it before generating.", reference images with Add, Generation: Model, Skills, Output; Cancel, Generate sheet); the editable prompt appears after Claude writes it; replaces `SheetGenerateDialog`.
- Files: `R/sheets/GenerateSheetPanel.tsx` (new), `R/sheets/SheetGenerateDialog.tsx` (delete), `R/sheets/AddVariantMenu.tsx`, tests; behavior spec R7 (generate half).
- Depends on: S4-T03.
- Refs: `REF/canvas-node-spec.html` three "Generate …" panels.
- IDs: W12, R7, G1, M8.
- Data/IPC: none beyond S4-T03. The Skills row shows the step's default skills read-only (picker U16, §8). Where the prompt editor sits after "Claude writes" is shown in the reference as the description field note only; the panel shows the written prompt in the same `k-input` field type the reference uses for the description (ruling A-9, listed).
- Acceptance: three panel regions ≤ 2 % (static and live). R7 spec passes (both paths, one image per variant). Standard and UI gates.
- Docs: `docs/spec/13-ui.md:82`.
- Parallel: S4-T06.

#### S4-T05 Edit with Claude engine with Undo
- Goal: W18/R2 engine: a scene-scoped Claude edit that may change text, characters, looks and location before approval; each exchange stored; changed fields reported; Undo restores the previous values.
- Files: `S/llm/scene-edit.ts` (new), `S/index.ts` (one `export *` line, §3), `C/llm/steps/scene-edit.ts` (new), `S/commands/scene.ts` (`scene.editWithClaude {sceneId, request}`, `scene.undoEdit {sceneId, editId}`), `C/commands/scene/{edit-with-claude,undo-edit}.ts` (new), storage of exchanges in the existing `llm_run` table plus `kv` or a JSON file under `scenes/<folder>/` (builder picks the existing mechanism the runner already uses for run logs, `C/llm/run-log.ts`), tests, fake-claude fixtures.
- Depends on: S3 done.
- Refs: W18, `REF/scene-review.html` Edit section.
- IDs: W18, R2.
- Data/IPC: two commands; refused after approval (`locked`).
- Acceptance: unit tests: edit applies, returns changed field names; undo restores exactly; refused on an approved scene; no generation started. Standard gates.
- Docs: `docs/spec/03-api-contract.md`, `08-llm-backends.md` (`scene.edit` step).
- Parallel: S4-T01, S4-T02, S4-T03. With S4-T03 it shares the `S/index.ts` barrel line: S4-T03 merges first (§3). S4-T01 and S4-T02 add no barrel line (S4-T02 edits the existing `S/commands/sheet.ts` and `S/queries/sheet.ts`, which `S/commands/index.ts` and `S/queries/index.ts` already export) and share no other file with S4-T05.

#### S4-T06 Edit with Claude in the scene panel
- Goal: R2 live: request and reply stay in the panel, changed fields as chips, Undo; replaced by the lock note after approval.
- Files: `R/scenes/ScenePanelLive.tsx`, `R/scenes/design/ScenePanel.tsx` (props only), `R/fixtures/live/stub-client.ts` (review of Build amendment 5, M4: `answerQuery` answers the exchange query S4-T05 defines from the seed), `R/fixtures/live/seed.ts` and `R/fixtures/live/seed.test.ts` (Build amendment 5: the `scene-review` seed, and the `scene-approve-confirm` seed built from it, carry the reference's one exchange, "Move the engine failure to the start and make it rain." with its reply, its changed-field chips "Scene text" and "Weather: rain", and Undo, in the stored shape S4-T05 defines. The draft "Give Mara a line about the radio." is seeded through `LiveSeed.ui` if the draft lives in the store. If it does not, the builder stops and reports it as a plan gap, §3 e2e-skip rule 1), tests; behavior spec R2 moved to the live app.
- Depends on: S4-T05.
- Refs: `REF/scene-review.html`.
- IDs: W18, R2, R4.
- Data/IPC: none.
- Acceptance: live-seeded `scene-review` and `scene-approve-confirm` `detail-section.5` (Edit with Claude) ≤ 2 % (review M4) (tab-strip mask, §3, Q19; at the S2-T10e opening view, §3 rule 7; parts, §3 rule 8). The other gated parts of S2-T11a stay ≤ 2 %. The whole `k-detail.0` is ≤ 2 % once U29 is answered and built; while U29 is open it is recorded. Build amendment 5: the full screen is recorded here, not gated, because Shots S01 and S02 (S4-T09), the outline (S4-T15) and the minimap (S4-T16) come later. S4-T22 gates it. R2 live spec passes. Standard and UI gates.
- Docs: none beyond S4-T05.
- Parallel: S4-T04.

#### S4-T07 Locked variants attach to cards; reference avatars
- Goal: W2: at split time each shot gets the scene's looks used (characters, location, props) as `shot_look` rows; cards show lettered avatars and the quality label.
- Files: `C/node-work/shots.ts`, `C/domain/shot-looks.ts` (new) + test, `R/canvas/design/VideoCard.tsx` props, `R/cards/GenerationCard.tsx`, `R/fixtures/live/seed.ts` and `R/fixtures/live/seed.test.ts` (review of Build amendment 5, M5: the seeded shot cards carry the reference avatars through the rows S4-T07 reads, for example `shot_look`, so the live cards draw "A M H"; the snapshot has none today, `seed.ts:118`; if the snapshot cannot carry them, the builder stops and reports a plan gap), tests.
- Depends on: S4-T06.
- Refs: `REF/canvas-node-spec.html` cards ("A M H"), `canvas-nodes.md` Video card.
- IDs: W2, W24.
- Data/IPC: writes `shot_look`; no schema change.
- Acceptance: unit test: avatars equal the scene's frozen looks; the S2-T15 per-state `GenerationCard.test.tsx` cases now assert `avatars` present (review 3 MINOR 2); canvas-node-spec card-states region now ≤ 2 % including avatars. Standard and UI gates.
- Docs: `docs/spec/02-domain-model.md` shot_look note.
- Parallel: none.

#### S4-T08 Chained shots wait until the previous shot is approved
- Goal: W23/C11: a card chained to the previous shot shows Waiting and "After SHnn is approved" until that shot is approved, and **Generate is unavailable** on it (disabled, nothing queued). After the previous shot is approved, the card shows Not generated with Generate pressable; it submits only when the user presses Generate (W21, C13). No attempt is ever created ahead of the press, so approving a shot never submits anything (review M3).
- Files: `S/llm/split-shots.ts` (adds `chainPrev: boolean` per shot; ruling A-7), `C/llm/steps/split-shots.ts`, `C/domain/chain.ts` (new; pure "is waiting" rule: `shot.chain_prev` and the previous shot in order not approved), `C/commands/card/generate.ts` (refuses a waiting card with `chain_waiting`, G9 message naming the previous shot), `C/queries/project-snapshot/*` (card `waitingOn: shotLabel | null`), `R/cards/GenerationCard.tsx`, `R/cards/badge.ts`, `R/canvas/design/ShotsNodeView.tsx` (chain glyph between chained cards, SCREEN-MAP `link`), tests; behavior spec `C11-chained-card-waits.spec.ts`.
- Depends on: S4-T07.
- Refs: `REF/canvas-full-pipeline.html` S02 SH04, `REF/canvas-node-spec.html` Waiting card (SH02).
- IDs: W23, C11, W22, W21.
- Data/IPC: `shot.chain_prev` written by the split; snapshot field `waitingOn`; `card.generate` gains the `chain_waiting` refusal. The existing `blocked_chain` attempt state is **not** used by this flow (no attempt exists while waiting); it stays in the engine unchanged.
- Lock glyph (review m4; ruling A-16): W23 and C11 say "with a lock", but the references draw no lock on a chained card: `canvas-full-pipeline.html` and `canvas-node-spec.html` show the clock "Waiting" badge and a link glyph between the cards (recorded in `H/MIGRATION.md:199`). Under the DL-49 order the reference HTML wins, so **no lock glyph is drawn**: the card shows exactly the reference's clock badge, "Waiting", "After SHnn is approved" and the link glyph. The lock wording is owner question Q15; if the owner wants a lock, a later task places it.
- Acceptance: unit: the waiting rule (chained + previous not approved → waiting; previous approved → not waiting; first shot never waits); `card.generate` on a waiting card is refused and creates no take, attempt or job; after the previous shot is approved, the card is not waiting and still has no attempt until `card.generate` is called. C11 spec: Generate disabled while waiting, enabled after approval, and approving the previous shot creates no attempt. Static canvas-node-spec Waiting card region ≤ 2 %. Build amendment 5: the live `canvas-node-spec` seed holds no cards (review 2 of Build amendment 3, MAJOR 2), so that region is static only. The live-seeded canvas-full-pipeline S02 region is recorded here and gated by S4-T09, because S02 also draws an approved card. Standard and UI gates.
- Docs: `docs/spec/04-state-machines.md` chain wait (waiting is a card display state with Generate unavailable, not an attempt state).
- Parallel: none.

#### S4-T09 Approve a take; selected take
- Goal: approving a take selects it and approves the shot (canvas-node-spec "Approved: Selected take approved. Locked into the Film node."); the footer shows "n of m approved".
- Files: `S/commands/take.ts` (new; `take.approve {takeId}`), `S/commands/index.ts` (one `export *` line, §3), `C/commands/take/approve.ts` (new) + test, `R/canvas/design/ShotsNodeView.tsx` footer count, `R/cards/*` approved state, `R/fixtures/live/seed.ts`, `R/fixtures/live/seed.test.ts` and `R/fixtures/live/LiveFixture.tsx` (review of Build amendment 5, M5: the seeded S01 and S02 approved cards get approved takes with posters, and SH02 on S02 is selected through `LiveSeed.selection` on `canvas-full-pipeline`. A fixed clock is a `now` override in the module that computes the elapsed time, installed by `LiveFixture` from a seed `clock` value; without it the module uses `Date.now()`, which a unit test checks); behavior spec `W24-approved-card.spec.ts`.
- Depends on: S4-T08.
- Refs: `REF/canvas-node-spec.html` Approved card, `REF/canvas-full-pipeline.html` footers.
- IDs: W24, W27, W22, W23.
- Data/IPC: writes `card.selected_take_id`, `shot.approved_at`, `shot.status = 'approved'`. Reject with reasons, compare and un-approve are U5 (not built).
- Acceptance: unit tests; approved card region ≤ 2 %; footer count region ≤ 2 % (static; on live runs it carries the `count` mask, and the unit test on the seeded string replaces it, §3 rule 8); Build amendment 5: live-seeded Shots S01 and S02 ≤ 2 % with their `count` masks and the `POSTER` placeholder media (§3 rule 8). This means `k-node--shots.0` and `.1` on `canvas-full-pipeline` (full, live node box) and their visible parts on the three scene screens (partial, §3 rule 7). S02's generating card shows "0:42" through the fixture clock above. If selecting SH02 opens a panel that moves or covers a gated node (rule 6 `off screen`), the builder stops and reports a plan gap and never masks it; after a take is approved, the next chained card stops waiting and its Generate becomes pressable, and no take, attempt or job is created by the approval (W23, W21, C13). Standard and UI gates.
- Docs: `docs/spec/03-api-contract.md` take commands.
- Parallel: none.

#### S4-T10 Generate and Generate drafts
- Goal: W21/W22/W25: Generate on a card and Generate drafts on the Shots node submit draft takes (480p) for not-generated cards in script order; only on press.
- Files: `S/commands/shots.ts` (new; `shots.generateDrafts {shotsNodeId}`), `S/commands/index.ts` (one `export *` line, §3), `C/commands/shots/generate-drafts.ts` (new), `C/tracker/submitter.ts` and `C/tracker/limiter.ts` (existing; submit in script order with the limiter respected; there is no `scheduler.ts`), `C/commands/card/generate.ts` (draft kind where the manifest declares `draft`, else standard per DL-56), tests; behavior spec `W21-generate-drafts-only-on-press.spec.ts`.
- Depends on: S4-T09.
- Refs: `REF/canvas-full-pipeline.html` footer, W25, `S/manifest.ts:148-153`, `C/providers/byteplus/models/seedance-2-5.ts:48-50`.
- IDs: W21, W22, W25, C13.
- Data/IPC: one command.
- Acceptance: unit tests with a fake clock (order, limiter, draft kind); W21 spec: opening, selecting or approving never submits; Generate drafts submits exactly the not-generated cards that are not waiting (S4-T08); waiting chained cards are skipped and stay without an attempt. e2e thin-path extended through Generate drafts with the fake provider (e2e skipped, §3: replaced by a core test that runs Generate drafts with the fake provider on a seeded scene and reads the attempts back). Standard and UI gates.
- Docs: `docs/spec/04-state-machines.md` §4 draft.
- Parallel: none.

#### S4-T11 Finalize
- Goal: W25: Finalize on the inspector and "Finalize approved" on the Shots node generate the final take for approved shots whose selected take is a draft; when the final take is ready it becomes the selected take and the shot stays approved (ruling A-8).
- Files: `S/commands/take.ts` (`take.finalize {takeId}`; file from S4-T09), `S/commands/shots.ts` (`shots.finalizeApproved`; file from S4-T10), `C/commands/take/finalize.ts` (new), `C/commands/shots/finalize-approved.ts` (new), `C/providers/byteplus/seedance.ts` (finalize parameters per spec 06 §3.1 and PLAN 3.05; facts from the existing manifest only), tests.
- Depends on: S4-T10.
- Refs: W25, `docs/spec/06-model-manifests.md` draft section.
- IDs: W25, W24, C13.
- Data/IPC: two commands. The draft expiry warning (U7) is not built.
- Acceptance: unit and contract tests with the fake provider; quality label flips to Final. Standard and UI gates.
- Docs: `docs/spec/03-api-contract.md`.
- Parallel: none.

#### S4-T12 Inspector for the selected video card
- Goal: the right panel shows the selected card (`canvas-app-view.html`): header "Sxx · SHyy" + state, Takes (T1, T2 chips, display only), Prompt, References (the frozen looks), Generation (Model, Quality, Duration, Seed), Approve take (S4-T09), Finalize (S4-T11). Re-roll and Compare render as drawn and do nothing (U5, §8).
- Files: `R/canvas/InspectorLive.tsx` (new), `R/canvas/design/Inspector.tsx` (props), `R/canvas/ProjectScreen.tsx` (mounts it in the right slot from S2-T10), tests.
- Depends on: S4-T11 (Approve take and Finalize exist).
- Refs: `REF/canvas-app-view.html` inspector, `H/design/components/Inspector.md`.
- IDs: W24, W25, W27, C3.
- Data/IPC: reads `take.detail` (exists).
- Acceptance: live-seeded canvas-app-view inspector region ≤ 2 %. Standard and UI gates.
- Docs: `docs/spec/13-ui.md` inspector.
- Parallel: S4-T13 (no dependency either way; disjoint files: T13 is core plus `FilmNode`, `EditorNode`, `nodeTypes.ts`, `edges.tsx`).

#### S4-T13 Film node and the planned Video editor node
- Goal: W26/W27/W7: the Film node lists one row per scene with 52×30 thumbnails of each shot's selected take in scene then shot order, header counts, note "Order: scene, then shot. Selected takes only.", footer Export clips and Export timeline; the Video editor node is dashed, no fill, "Planned · v1.1", disabled "Open editor". Both are ensured node-first, idempotently, whenever the project has at least one Shots node (ruling A-10, revised for review 2 m6), at the W8 columns; Shots→Film and Film→Editor (dashed) edges show. Two call sites, so projects that got their Shots nodes before this task (migrated or backfilled scenes, and the state the S2 e2e flows leave) get them too: every `scene.generateVideos` call (first or repeat), and a project open hook that runs on every open.
- Files: `C/domain/film.ts` (new; derived rows, and `ensurePipelineEndNodes(tx)` = `ensureNode` with idem keys `film:root` and `editor:root`, no-op when the project has no Shots node) + test, `C/commands/scene/generate-videos.ts` (calls it on every call), `C/project/hooks/pipeline-end-nodes.ts` (new; `onOpen` calls it; found by the hooks glob, `C/project/service.ts:30-31`, and runs inside the open transaction like `hooks/script-node.ts`), `C/queries/project-snapshot/*`, `R/nodes/FilmNode.tsx` (new), `R/nodes/EditorNode.tsx` (new) (render `FilmNodeView`, `EditorNodeView`), `R/canvas/nodeTypes.ts` (ports for `film`, `editor`), `R/canvas/live/edges.tsx` (Shots→Film, Film→Editor dashed become live), `R/fixtures/live/seed.ts` (Film and Editor nodes), `R/fixtures/live/seed.test.ts`, tests; behavior spec `W7-editor-disabled.spec.ts`, `W27-film-derived.spec.ts`.
- Depends on: S4-T11 (selected takes come from take approval, S4-T09, and finalize, S4-T11).
- Refs: `REF/canvas-full-pipeline.html` Film and Video editor nodes, `canvas-nodes.md`.
- IDs: W1, W7, W26, W27, W8, C7.
- Data/IPC: node types `film`, `editor` (allowed since 0002); no film table (W27). Export clips and Export timeline render as drawn and do nothing (export engine and dialog U15, §8).
- Acceptance: live-seeded canvas-full-pipeline Film and Video editor regions ≤ 2 % (live node box, §3; paperclip and scissors glyphs have no SCREEN-MAP key: masked per §3, Q16); unit: Film rows change only when a selected take changes; ensure (review 2 m6): a project with Shots nodes and no Film/Editor node (seeded as the S2 state) gets exactly one of each on open; a second open and a repeat `scene.generateVideos` (`created: false`) add none; a project with no Shots node gets neither; a read-only open (newer schema, `C/db/migrate.ts:76-77`) writes nothing (the service runs `onOpen` hooks only when the database is not read-only, `C/project/service.ts:205`); W7 spec: Open editor is disabled and focus skips nothing else. Standard and UI gates.
- Docs: `docs/spec/02-domain-model.md` node list, `13-ui.md` (film, editor rows).
- Parallel: S4-T12.

#### S4-T14 Idea node renderer; Skip stays the default path
- Goal: W1/W5: an `idea` node renders `IdeaNode` (logline, structure, chips, footer Edit, Regenerate) when one exists; a new project opens with Script in paste mode and no Idea node (that is Skip, today's behavior). How an Idea is created (input form) is U20 and not built; Edit and Regenerate render as drawn and do nothing.
- Files: `R/nodes/IdeaNode.tsx` (new), `R/canvas/nodeTypes.ts` (FallbackNode removed if unused), `R/fixtures/live/seed.ts` (idea node), `R/fixtures/live/seed.test.ts`, tests; behavior spec `W5-skip-to-script.spec.ts`.
- Depends on: S4-T13 (file order only: both edit `nodeTypes.ts` and `seed.ts`; there is no logic dependency).
- Refs: `REF/canvas-full-pipeline.html` Idea node.
- IDs: W1, W5.
- Data/IPC: none (no idea table; U20).
- Acceptance: live-seeded Idea region ≤ 2 % (live node box, §3; seed contains an idea node); W5 spec on the live app. Standard and UI gates.
- Docs: `docs/spec/13-ui.md` node table, Idea row ("renders when present; creation Unspecified, U20; a new project starts at Script = Skip").
- Parallel: S4-T15, S4-T16.

#### S4-T15 Outline panel
- Goal: C8: the 240 px Outline tree lists the pipeline (Idea, Script, Sheets groups, Scenes with scenes, Shots, Film, Video editor) from the live store; clicking a row pans the canvas to that node.
- Files: `R/canvas/OutlineLive.tsx` (new), `R/canvas/design/OutlineTree.tsx` (props), `R/canvas/live/focus.ts`, `R/canvas/ProjectScreen.tsx` (mounts it in the left slot from S2-T10), tests; C8 spec moved to the live app.
- Depends on: S4-T12 (file order: both edit `ProjectScreen.tsx`), S4-T13 (Film and Video editor rows exist in the seed).
- Refs: `REF/canvas-app-view.html` Outline, `H/design/components/OutlineTree.md`.
- IDs: C8.
- Data/IPC: none. Assets tab stays inert (U26).
- Acceptance: live-seeded outline region ≤ 2 % (paperclip and scissors row glyphs masked per §3, Q16) on `canvas-app-view` and, Build amendment 5, on the three scene screens (`k-tree.0`, live-seeded only; the static `ScenePanelFixture.tsx` draws no outline content, so its static percent, baseline 2.31 %, is recorded, §3 rule 8, review M3). C8 live spec. Standard and UI gates.
- Docs: `docs/spec/13-ui.md` project screen section, Outline paragraph (rows and click-to-pan, C8).
- Parallel: S4-T14, S4-T16.

#### S4-T16 Minimap
- Goal: C9: the minimap shows live nodes with run/ok/bad marks (`k-minimap__node--*`) and the viewport; dragging pans; hidden below 1100 px window width.
- Files: `R/canvas/MinimapLive.tsx` (new), `R/canvas/design/Minimap.tsx` (props), `R/canvas/RootCanvas.tsx` (mounts it over the canvas, where `canvas-app-view.html` draws it), tests; C9 spec moved to the live app.
- Depends on: S4-T13 (Film and Video editor nodes appear in the minimap region); S2-T18 (last earlier owner of `RootCanvas.tsx`).
- Refs: `REF/canvas-app-view.html`, `H/design/components/Minimap.md`.
- IDs: C9.
- Data/IPC: none.
- Acceptance: live minimap region ≤ 2 % on `canvas-app-view` and, Build amendment 5, on the three scene screens (`k-minimap.0`, live-seeded only; the static percents, baselines 19.76 % and 12.52 %, are recorded, §3 rule 8, review M3). C9 live spec. Standard and UI gates.
- Docs: `docs/spec/13-ui.md` canvas surface paragraph, minimap line (marks, drag to pan, hidden below 1100 px).
- Parallel: S4-T14, S4-T15.

#### S4-T17 Canvas keys
- Goal: C2: V select, H hand, ⇧1 fit, Space held to pan; Ctrl replaces ⌘ on Windows; keys shown in toolbar tooltips with `k-kbd`. ⌘K (Command) and N (add node) have no designed target (§8): not bound, not shown.
- Files: `R/canvas/live/keys.ts` (new), `R/canvas/design/CanvasToolbar.tsx` (tooltips), `R/canvas/RootCanvas.tsx` (binds the keys), tests; behavior spec `C2-canvas-keys.spec.ts`.
- Depends on: S4-T14, S4-T15, S4-T16 (all S4 mounts done; S4-T16 last edited `RootCanvas.tsx`).
- Refs: `H/design/components/{CanvasToolbar,Kbd,Tooltip}.md`, `REF/canvas-app-view.html`.
- IDs: C2, G10.
- Data/IPC: none.
- Acceptance: C2 spec (each bound key, Space hold, platform modifier); G10: tooltip text duplicates a visible label or the key only. Standard and UI gates.
- Docs: `docs/spec/13-ui.md` keys table.
- Parallel: none.

#### S4-T18 Node keyboard
- Goal: C10: nodes are focusable; Enter opens (Scenes row → panel, video card → overlay per C12, Script → Open); arrow keys move focus between connected nodes. Delete with confirmation has no designed dialog copy or deletable-node rule (§8): not bound.
- Files: `R/canvas/live/node-focus.ts` (new), node components (`tabIndex`, handlers), tests; behavior spec `C10-node-keyboard.spec.ts`.
- Depends on: S4-T17.
- Refs: `H/design/docs/accessibility.md`, C10.
- IDs: C10, G5.
- Data/IPC: none.
- Acceptance: C10 spec (focus, Enter, arrows along edges); G5 focus ring visible on nodes. Standard gates.
- Docs: `docs/spec/13-ui.md` keys table.
- Parallel: none.

#### S4-T19 Retry on every failed or interrupted node
- Goal: C6/W4: Script, Sheet, Scenes and Shots nodes in `failed` or `interrupted` keep their output and show Retry in the footer (red or amber border per `canvas-node-spec.html` node states), calling `node.retry`.
- Files: `R/canvas/design/NodeFrame.tsx` (state frame already there), node components, tests; behavior spec `C6-node-retry.spec.ts`.
- Depends on: S4-T18.
- Refs: `REF/canvas-node-spec.html` "Node states".
- IDs: C6, W4, G9.
- Data/IPC: none (`node.retry` exists).
- Acceptance: node-state regions ≤ 2 %; C6 spec on a failed Shots split (fake claude `invalid`). Standard and UI gates.
- Docs: `docs/spec/13-ui.md` node states paragraph (failed/interrupted keep output and show Retry on every node type); `docs/spec/09-offline-errors.md` only if its retry row names fewer node types.
- Parallel: none.

#### S4-T20 Detail overlay from a video card
- Goal: C12 to the extent designed: clicking a video card opens the existing detail overlay; its take list uses `k-takes`/`k-take` (`--selected` in `brand-mark`, take number, Draft or Final) with arrow keys and Esc (TakeStrip.md); focus returns to the card (G1). The overlay's overall layout has no reference (§8) and keeps today's structure, restyled to `k-*` classes only where a component doc names them.
- Files: `R/overlay/Overlay.tsx` + CSS module, `R/overlay/TakeStrip.tsx` (new), tests; behavior spec `C12-card-opens-overlay.spec.ts`, `G1-overlay-focus-return.spec.ts`.
- Depends on: S4-T19.
- Refs: `H/design/components/TakeStrip.md`, C12.
- IDs: C12, G1.
- Data/IPC: none.
- Acceptance: specs pass; `design:lint` clean; no diff target (no reference screen). Standard gates.
- Docs: `docs/spec/13-ui.md` overlay row notes "layout Unspecified".
- Parallel: none.

#### S4-T21 Duplicate as new version (BLOCKED on Q3)
- Goal: W6: the Script node footer "Duplicate as new version" creates a new editable version after approval.
- Files, data/IPC: depend on Q3. If Q3 = new script version: migration `0004` replaces `script_version_one_approved_uq` with a current-version rule (`project.script_current_version_id`), a command `script.duplicate`, scenes of the new version get their own Scenes node (`scenes:<versionId>` idem key already exists). If Q3 = new project: a `project.duplicate` command and no schema change.
- Depends on: S4-T20 and the owner's answer.
- Refs: `REF/canvas-full-pipeline.html` Script footer.
- IDs: W6.
- Acceptance: the Script region diff without exclusions ≤ 2 %; migration test if a migration is needed; behavior spec `W6-duplicate-new-version.spec.ts`. Standard and UI gates.
- Docs: DL-53 closed, `docs/spec/02`, `03`, `04`.
- Parallel: none. If Q3 is still open when S4 ends, the task is reported blocked and S4 closes without it (it blocks no other task).

#### S4-T22 Visual regression script
- Goal: one command that runs every static and live-seeded diff and region check, so S5, S6 and S7 can prove the canvas did not regress.
- Files: `apps/desktop/tests/visual/all.sh` (new), `apps/desktop/package.json` (`visual` script), `apps/desktop/tests/visual/measure-regions.mjs` (the `body` line, below), `apps/desktop/tests/visual/regions.sh` (reads it), `apps/desktop/tests/visual/measure-regions.test.mjs`, `apps/desktop/tests/visual/README.md`.
- Depends on: S4-T20.
- Refs: all nine screens.
- IDs: none new.
- Data/IPC: none.
- Acceptance: `pnpm --filter @kine/desktop visual` exits 0 with every canvas and scene screen ≤ 2 % full screen (live-seeded canvas-app-view included, at its reference opening view from `regions/<screen>.view.txt`, §3 rule 7, S2-T10e), except the Script footer region while S4-T21 is blocked (stated in the script output). Build amendment 5: while U29 is open, the three scene screens are gated by their regions and parts (§3 rule 8), with `detail-head.0` and `dialog-part.0` printed as U29 exceptions. Their full screens stay gated at ≤ 2 % with the measured `k-detail.0` box masked, and on `scene-approve-confirm` also the `k-dialog.0` box (review of Build amendment 5, M1). The script prints both masks. While U31 is open, `scenes-row.6` is printed `not rendered` on the five Scenes screens, and the `u31` ghost box is masked and printed. Every live run passes the screen's `livemasks.txt` (`regions.sh -k`, S2-T10f), and the script prints which `count` and `u29` masks it applied. On live-seeded runs the script first writes each screen's live node boxes (`measure-regions.mjs --live`, S2-T10c) and runs every region with `regions.sh -l` (§3, live node box; `hidden` regions are printed and not gated, partial ones are cut at their visible part, and `framing mismatch` fails the run, §3 rule 7); every live-seeded `canvas-full-pipeline` region is ≤ 2 %, and its live-seeded full-screen percent is printed and not gated, because the reference artboard has no app chrome (§3, Build amendment 3). **Canvas body** (review of Build amendment 3, MINOR 3): `measure-regions.mjs --live canvas-full-pipeline` also writes one line `body <x> <y> <w> <h> <dx> <dy>`, where `(dx, dy)` is the offset every node shares (§3 rule 5) and the box is the reference artboard intersected with the live `.react-flow` pane's box shifted by `−(dx, dy)`. Both are axis-aligned rectangles, so the box is one rectangle (review 2 of Build amendment 3, MINOR 2). Elements drawn over the pane (`.k-statusbar` and every element §3 lists as outside the viewport) are not cut out of the box. Each one that intersects the moved box gets one line `bodymask <x> <y> <w> <h>` (its live box, in live page coordinates) and is masked in both crops as rule 3 masks a screen-fixed box: at its place in the live crop and shifted by `−(dx, dy)` in the reference crop. `regions.sh -l` cuts the reference at the box and the live shot at the box moved by `(dx, dy)`, with every node region's content masks moved with it and every `bodymask` applied, and the body diff is ≤ 2 %. If the nodes do not share one offset (a rule 5 finding), the body fails with `offset mismatch`. If the reference draws something in the body that no task builds, the builder stops and reports it (plan gap) and never masks it. Tests: on synthetic images, a live image that is the reference translated by `(dx, dy)` gives a 0 % body; a node offset 2 px from the others gives `offset mismatch`; an overlay drawn into the middle of the live body only is masked by its `bodymask` line and leaves the body at 0 %. On live-seeded runs of the screens with a title bar, the script applies each screen's tab-strip mask from `regions/<screen>.masks.txt` (`regions.sh -m`, S2-T10b; §3, Q19) and prints the box; static runs are unmasked. Standard gates.
- Docs: README (the `visual` command and that it applies the tab-strip mask on live-seeded runs; the **Masks** paragraph already lists that mask from S2-T10b).
- Parallel: none.

S4 exit: slice verifier runs `pnpm visual`, every fixture behavior spec and every headless replacement named in the S4 verification files (§3 e2e-skip rule). e2e and app-launching specs are not run (owner rule: e2e skipped); the slice verification file lists them as "not run (owner rule: e2e skipped)" and copies every "not covered" line from the S4 task files.

### S5 Home generation (variant A)

Backend before UI. Facts about providers other than BytePlus come only from `docs/spec/05`, `06` with source URLs or from a `kine-researcher` fact file the orchestrator obtains **before** dispatching the task (builders do not browse); anything not confirmed is marked UNVERIFIED and gets a contract test.

#### S5-T01 Manifest-driven composer options
- Goal: H1–H3 on real manifests: per-model option specs (aspect, duration, resolution, audio, image count, size, seed) from `ModelManifestSchema.params`; model list per type from `catalog.models` (saved-key providers only); the fallback rule (H2) as pure logic.
- Files: `S/queries/catalog.ts` (resolved option specs), `C/catalog/option-specs.ts` (new) + test, `C/queries/catalog-models.ts` (returns the specs), `R/home/studio/logic.ts` + `logic.test.ts` (read option specs instead of `types.ts` fixture models), `R/home/studio/types.ts`.
- Depends on: S4 done.
- Refs: `REF/home-spec.html` model menu and options per model, DL-07 (values from manifests).
- IDs: H1, H2, H3.
- Data/IPC: `catalog.models` result gains `optionSpecs` and `default` per option.
- Acceptance: unit tests: type switch selects the first configured model of the new type (H1, tagged A); no model → `null` ("No model"); an unsupported value falls back to the default and reports which option changed (H2); grouping by provider, selected checked, Manage providers last (H3). Standard gates.
- Docs: `docs/spec/16-studio.md` §3.2 (already aligned in S3; add the result shape).
- Parallel: S5-T02.

#### S5-T02 Studio schema migrations
- Goal: storage for Home (spec 16 §4 as aligned in S3-T05).
- Files: `C/app/schema.ts`, `migrations/app/0001_*.sql` (new) (`projects.kind TEXT NOT NULL DEFAULT 'project'`), `C/project/schema.ts`, `migrations/project/0003_*.sql` (new) (`studio_submission` + indexes, `take.favorite INTEGER NOT NULL DEFAULT 0` + partial index, `card.kind` CHECK adds `studio` via `card` rebuild), `S/entities.ts`, migration tests.
- Depends on: S5-T01 (no file overlap; ordered to keep one schema owner).
- Refs: spec 16 §4.
- IDs: H11, H17.
- Data/IPC: as listed; `studio_submission.refine` replaces `enhance` naming (S3-T05).
- Rebuild mechanism: `card` is rebuilt for the new `card_kind_check` (`0000:52-63`). `take.card_id` references `card` with `ON DELETE no action` (`0000:255`), so the rebuild relies on S2-T05a (foreign keys off around `migrate()`, then `foreign_key_check`). The rebuild applies to **every** project on next open, not only the studio library. `take.favorite` and the app `projects.kind` column are `ALTER TABLE … ADD COLUMN` (no rebuild). Check: `grep -c "DROP TABLE" migrations/project/0003_*.sql` prints `1` (`card`), and `migrations/app/0001_*.sql` contains no `DROP TABLE`.
- Acceptance:
  - Project `0003` test from **v3**: built like S2-T05 (temp folder with `0000`–`0002` and a cut journal, `runMigrations` there, seed), then migrated through `openProjectDb` with the real folder (the path that passes `backup` and writes `schema_version`), seeding one row in every table that references `card` or its children: `card` (each existing kind), `take`, `attempt`, `job`, plus `shot`, `shot_look`, `node`: after migrate, for each of `card`, `take`, `attempt`, `job`, `shot`, `shot_look` the row count and the set of ids equal the seed, `take.favorite = 0` on every take, the CHECK accepts `studio` and still rejects an unknown kind, the five `card` indexes of `0000:65-69` exist again, `PRAGMA foreign_key_check` returns no rows, `__drizzle_migrations` has 4 rows, `project.schema_version = 4`, `project.db.bak-v3` exists.
  - App `0001` test from **v1** (app.db already has `0000` applied, so `from = 1`, `C/db/migrate.ts:44-45`), migrated through `openAppDb` (it passes `backup`, `C/app/db.ts:31-33`): every `projects` row kept with `kind = 'project'`, `__drizzle_migrations` has 2 rows, backup `app.db.bak-v1` exists.
  - The real app.db and project copy tests (skipped if absent, never committed), each followed by `foreign_key_check`.
  - Standard gates.
- Docs: `docs/spec/02-domain-model.md` migration list.
- Parallel: none (schema owner). Owner gate as for S2-T05 (real app.db changes on next launch).

#### S5-T03 Studio contracts
- Goal: zod contracts for every studio command, query and event (spec 16 §8 aligned): `studio.generate`, `studio.attach`, `studio.favorite`, `studio.retry`, `studio.history {type: 'all'|'image'|'video', favorites: boolean, cursor?, limit}`, `studio.models`; events `studio.card.updated`.
- Files: `S/commands/studio.ts` (new), `S/queries/studio.ts` (new), `S/events/studio.ts` (new), the barrels `S/commands/index.ts`, `S/queries/index.ts`, `S/events/index.ts` (one `export *` line each, §3), round-trip tests (new).
- Depends on: S5-T02.
- Refs: spec 16 §8, H12 (favorites is a separate boolean).
- IDs: H12, H9.
- Data/IPC: contracts only.
- Acceptance: vitest round trips; card menu, re-run, delete and studio overlay commands are **not** added (Unspecified, §8). Standard gates.
- Docs: `docs/spec/03-api-contract.md` studio rows.
- Parallel: none.

#### S5-T04 Studio library bootstrap
- Goal: H17: `<projectsRoot>/_studio/` created and opened at engine start with registry row `kind = 'studio'` and one `studio` node on canvas `studio`; project lists and commands ignore it.
- Files: `C/studio/library.ts` (new) + test, `C/queries/projects-list.ts` (filter `kind = 'project'`; there is no `C/app/projects.ts`).
- Depends on: S5-T03.
- Refs: spec 16 §4.
- IDs: H17.
- Data/IPC: none new.
- Acceptance: unit tests with temp dirs; project list excludes the library. Standard gates.
- Docs: none beyond S3.
- Parallel: S5-T05, S5-T06.

#### S5-T05 Refine with Claude step
- Goal: H8 first phase: `studio.refinePrompt` LLM step; on failure, timeout or Claude unavailable the raw prompt is sent and the card says so (spec 16 §7 fallback). Default state of the toggle follows DL-42 (on, remembered) until the owner answers Q6.
- Files: `S/llm/studio-refine-prompt.ts` (new), `S/index.ts` (one `export *` line, §3), `C/llm/steps/studio-refine-prompt.ts` (new) + test, fake-claude fixtures.
- Depends on: S5-T03.
- Refs: spec 16 §7, `REF/home-spec.html` "Refining prompt" / "Claude is rewriting your prompt".
- IDs: H8.
- Data/IPC: LLM step.
- Acceptance: conformance tests with the fake backend for ok, timeout, invalid, unavailable. Standard gates.
- Docs: `docs/spec/08-llm-backends.md` step table.
- Parallel: S5-T04, S5-T06.

#### S5-T06 Attach references
- Goal: H4/H5 engine: `studio.attach` copies image, video and audio files into `_studio/inputs/`, probes them, and validates counts and roles (first frame, last frame, reference; first/last once each, only when the model supports them; none in Image mode) against the manifest.
- Files: `C/commands/studio/attach.ts` (new), `C/studio/inputs.ts` (new), `C/studio/roles.ts` (new) + tests.
- Depends on: S5-T03.
- Refs: `REF/home-spec.html` reference tiles and counter, `S/manifest.ts` refs limits.
- IDs: H4, H5.
- Data/IPC: command from S5-T03.
- Acceptance: unit tests for limits per type, role uniqueness (choosing again moves it), Image-mode refusal. Standard gates.
- Docs: none beyond S3.
- Parallel: S5-T04, S5-T05.

#### S5-T07 Submit: node-first card, then refine, then provider
- Goal: H7/H8: `studio.generate` writes submission, card, take and attempt in one transaction before any work, then refine (if on), then hands off to the tracker; prompt and references are not cleared by the engine.
- Files: `C/commands/studio/generate.ts` (new), `C/studio/submit.ts` (new), tracker hand-off, tests.
- Depends on: S5-T04, S5-T05, S5-T06.
- Refs: spec 16 §6, H7, H8, H13, H14.
- IDs: H7, H8, H13, H14, C13.
- Data/IPC: command from S5-T03.
- Acceptance: unit tests: rows exist before the refine run starts; lifecycle Refining prompt → Submitting → Waiting → Generating → Downloading → Ready with exits Failed, Paused, Unknown (display order per H8; engine order per spec 04 §3 is recorded in the test, A2 §3 row 5); content-filter failures are not auto-retried (H13, `C/providers/byteplus/errors.ts:45-53`); unknown checks status before any resubmit (H14). e2e with the fake provider. Standard gates.
- Docs: none beyond S3.
- Parallel: none.

#### S5-T08 History query and favorites
- Goal: H11/H12/H17: cursor-paged history newest first, type filter and a separate favorites flag, filtered count; `studio.favorite` toggles `take.favorite`.
- Files: `C/queries/studio-history.ts` (new; top level, §3), `C/commands/studio/favorite.ts` (new), tests.
- Depends on: S5-T07.
- Refs: `REF/home-a-history.html` header ("History", "<n> generations · saved on this computer"), H12.
- IDs: H11, H12, H17.
- Data/IPC: from S5-T03. Page size: the existing limit ≤ 60 from spec 16 §8 (pagination UI and virtualization thresholds Unspecified, §8).
- Acceptance: unit tests on filters combined, count, paging, favorite toggle. Standard gates.
- Docs: none beyond S3.
- Parallel: S5-T09.

#### S5-T09 Connectivity monitor: offline pauses and resumes
- Goal: H15/G4: confirmed offline pauses polls, submits and downloads with reason `offline` and resumes after connectivity is stable (PLAN 3.10 acceptance: stable 5 s); the app Banner gets its offline source.
- Files: `C/connectivity/*` (new folder) + tests, `C/tracker/*` (pause/resume), `R/shell/live-status.ts` (banner source).
- Depends on: S5-T07.
- Refs: H15, G4, `docs/spec/09-offline-errors.md`.
- IDs: H15, G4.
- Data/IPC: event for connectivity state (in S5-T03 contracts if missing, added here with its test).
- Acceptance: unit tests with a fake network and clock; G4 (one banner) as a renderer unit test on `R/shell/live-status.ts` and the app banner fed the offline connectivity event (e2e skipped, §3: there is no live-seeded screen with a connectivity stream, and this row's Files do not give one). Standard gates.
- Docs: `docs/spec/09-offline-errors.md`.
- Parallel: S5-T08.

#### S5-T10 Studio stream to the renderer
- Goal: H9: studio card updates coalesced to about 250 ms; only the affected card re-renders.
- Files: `C/events/stream-hub.ts` (studio stream), `R/store/studio-stream.ts` (new), `R/store/entities/studio.ts` (new), tests.
- Depends on: S5-T08.
- Refs: H9, `H/design/docs/motion-and-performance.md` re-render budget.
- IDs: H9.
- Data/IPC: studio stream over the existing port.
- Acceptance: store test counts renders (one card per update); behavior spec `H9-coalesced-updates.spec.ts`. Standard gates.
- Docs: none.
- Parallel: none.

#### S5-T09b Status bar items: provider labels, free disk space, running generations (Build amendment 6, review M2, M3)
- Goal: the status bar as every reference with one draws it (`app-shell.md`: "health of Claude Code and each provider key, disk space, running generations. Warnings say why"). Left: Claude Code, then one item per supported provider, the name alone when its key works, "<Provider>: no key" (`home-a-history.html`) or "<Provider>: paused" (`providers-list.html` and the other S6 screens) as a warning. Right, after `k-statusbar__spacer`: "412 GB free" and "2 generations running" on `home-a-history.html`, `home-a-empty.html` and the four Providers and Skills screens; "412 GB free" and "1 generation running" on `canvas-app-view.html`, `scene-review.html`, `scene-approve-confirm.html` and `scene-approved.html`. Today `liveStatusItems` lists only keyed providers by bare name (`R/shell/live-status.ts:14-17`), and `R/home/HomeScreen.tsx:88` and `R/canvas/ProjectScreen.tsx:156` pass `right: []` (`R/shell/StatusBar.tsx:10-11, :23-26` already renders them).
- Files: `S/queries/tracker.ts` (new; `tracker.activity` → `{running: number}`), `S/queries/index.ts` (one `export *` line, §3), `C/queries/tracker-activity.ts` (new; top level) + test, `R/shell/live-status.ts` (`liveStatusItems` from `provider.list`; `statusRight(freeBytes, running)`), `R/shell/live-status.test.ts`, `R/home/HomeScreen.tsx` and `R/canvas/ProjectScreen.tsx` (pass the items), `R/fixtures/live/stub-client.ts` (`answerQuery` answers `storage.freeSpace`, `tracker.activity` and `provider.list` from the seed; today it answers only `project.snapshot` and `script.versions`, `:20-24`), `R/fixtures/live/seed.ts` and `seed.test.ts` (each seed gains `freeBytes`, `running` and `providers` with the values its reference draws: 412 × 10⁹ bytes; running 1 on the canvas and scene seeds; BytePlus connected and Kling with no key), tests.
- Depends on: S5-T09 (`R/shell/live-status.ts`, `C/tracker/*`), S6-T04 (`provider.list`; it may run early). S5-T11a depends on S5-T09b (`HomeScreen.tsx`, file order).
- Refs: the ten references above; `R/onboarding/StorageStep.tsx:11-15` (decimal GB formatting, already used for setup).
- IDs: none new (app shell; G4's status-bar half, PV1 in the status bar).
- Data/IPC: one query. Disk: the existing `storage.freeSpace` on the effective projects root (`C/queries/storage-free-space.ts:16`), formatted "<n> GB free" with the existing decimal-GB formatter; read when the screen mounts and after each `settings.updated` of `projectsRoot` (no polling, as O4). Running: U40 (which attempts count is not specified); default: the tracker's attempts in `submitting`, `generating` or `downloading` across the open project and the studio library, written "1 generation running" / "<n> generations running" as drawn, and "0 generations running" at zero; re-read on each attempt or studio card event the screen already receives. Provider labels: from `provider.list` (S6-T04): Connected → name; no key → "<name>: no key"; Paused → "<name>: paused"; Rejected and untested labels are not drawn (U41; default: Rejected → "<name>: paused", because its jobs are paused too, A-26; untested → "<name>: no key").
- Live gate (no mask): the stub answers the three queries from the seed with the reference values, as S6 rule 6 does for its placeholders. A region diff cannot see these items (the live status bar was 1.87 % with no right items at all, `docs/redesign/verification/S2-T10.md:25, :49`), so the gate is a DOM-text check: a fixture check on `?fixture=canvas-app-view&source=live` and `?fixture=scene-review&source=live` reads the `.k-statusbar` items, left and right, and asserts the reference strings in order. `home-a-history` and `home-a-empty` get the same check in S5-T11c and S5-T15, because the Home live fixture arrives with S5-T11a. The S6 screens get it in S6-T13 and S6-T14.
- Acceptance: unit tests: the formatter output for 412 × 10⁹ bytes is "412 GB free"; `running` counts only the three states and both scopes; singular, plural and zero strings; each provider label state, including a provider with no key being listed; `seed.test.ts` parses the new seed fields. The DOM-text checks above. Live `k-statusbar` region ≤ 2 % on those screens (tab-strip mask, §3, Q19). Standard and UI gates.
- Docs: none here; `docs/spec/13-ui.md` status bar line in S6-T20.
- Parallel: none (`seed.ts` and `stub-client.ts` are shared with S5-T11a and S5-T15; `HomeScreen.tsx` with S5-T11a).

S5-T11 is split in three commits (review M7). Each leaves Home usable: the parts not yet mounted keep today's Home components.

#### S5-T11a Home A layout: sidebar projects and the History grid
- Goal: `HomeScreen` renders the Home A frame: sidebar projects (per the reference: percentage or "Done", film icon, "Import project", New project) and the History header and grid on `studio.history` with the type filter and the separate Favorites toggle (H12). The composer area still mounts today's composer.
- Files: `R/home/HomeScreen.tsx`, `R/home/ProjectList.tsx` (removed from Home), `R/home/studio/{HomeA,HistoryHeader,HistoryGrid}.tsx` (data props), `R/home/studio/useStudio.ts` (new; history part), `R/fixtures/live/seed.ts` (studio history; `home-a-history` seed), `R/fixtures/live/seed.test.ts`, `R/fixtures/live/LiveFixture.tsx` (renders `HomeScreen` for a Home seed; today it renders only `ProjectScreen`, `LiveFixture.tsx:7,38`), tests; behavior spec H12 moved to the live app (fixture spec kept; §3 e2e-skip rule 1: a fixture spec on `?fixture=home-a-history&source=live`).
- Depends on: S5-T10, S5-T09b (Build amendment 6: `HomeScreen.tsx` file order; the status bar items S5-T11c's full-screen gate needs).
- Refs: `REF/home-a-history.html`, `H/design/components/{Sidebar,SegmentedControl}.md`.
- IDs: H12, G6.
- Data/IPC: none beyond S5-T03.
- Acceptance: live-seeded home-a-history sidebar, history header and grid regions ≤ 2 % (card internals are S5-T12; the grid region is measured on ready cards only). H12 and G6 specs pass on the live app. Standard and UI gates.
- Docs: `docs/spec/16-studio.md` §3 references to the screens (layout).
- Parallel: none.

#### S5-T11b Composer: type switch, model menu, options, Refine, send
- Goal: the live composer with the type switch (H1), model menu (H3), option chips on S5-T01's option specs (H2 logic, no toast yet), the Refine toggle and send (H7: the prompt and references stay after send).
- Files: `R/home/studio/Composer.tsx` (data props), the model menu inside `R/home/studio/Composer.tsx` (there is no `ModelMenu.tsx` at `9cee78e`; a new file is allowed if the builder splits it out, marked new in the commit body), `R/home/studio/useStudio.ts` (composer part), `R/home/studio/HomeA.tsx` (mount), tests; behavior specs H1, H3 moved to the live app (fixture specs kept); new `H7-send-keeps-prompt.spec.ts`.
- Depends on: S5-T11a.
- Refs: `REF/home-spec.html` composer and model menu, `REF/home-a-history.html`, `H/design/components/{Composer,Menu,Chip}.md`.
- IDs: H1, H3, H7, G2.
- Data/IPC: none beyond S5-T03.
- Acceptance: home-spec composer (without the references strip) and model menu regions ≤ 2 %. H1, H3, H7, G2 (model menu keyboard) pass on the live app. "Manage providers" keeps today's behavior (destination Unspecified, §8). Send is the button only (⌘Enter Unspecified, Q9). Standard and UI gates.
- Docs: `docs/spec/16-studio.md` §3.2 composer paragraph points at `home-spec.html` (S3-T05 already aligned the text; this adds the screen reference).
- Parallel: none.

#### S5-T11c References strip: picker, drag-drop, roles, limit
- Goal: the references strip of the composer (H4–H6): add through the host file picker (`dialog.openFile`, `S/host-rpc.ts:52`) and drag-drop, tiles with roles, the counter and the limit per type from the manifest.
- Files: `R/home/studio/RefsStrip.tsx` (data props), `R/home/studio/Composer.tsx` (mount), `R/home/studio/useStudio.ts` (attach part), tests; behavior specs H5, H6 moved to the live app (fixture specs kept); new `H4-add-reference-limit.spec.ts`.
- Depends on: S5-T11b.
- Refs: `REF/home-spec.html` reference tiles and counter, `REF/home-a-history.html`.
- IDs: H4, H5, H6.
- Data/IPC: none beyond S5-T03 (`studio.attach`, S5-T06).
- Acceptance: home-spec reference tile regions ≤ 2 %; live-seeded home-a-history **full screen** ≤ 2 % (all of S5-T11 is now mounted; tab-strip mask, §3, Q19). H4, H5, H6 pass on the live app. Build amendment 6: the S5-T09b DOM-text check of the `.k-statusbar` items on `?fixture=home-a-history&source=live` ("Claude Code", "BytePlus", "Kling: no key", "412 GB free", "2 generations running"). Standard and UI gates.
- Docs: `docs/spec/16-studio.md` §3 references paragraph (roles and limits from manifests).
- Parallel: none.

#### S5-T12 Live history cards
- Goal: H8, H13, H14, H15 on cards: every state from `home-spec.html` with its copy; failed red border, reason, Retry; unknown "Submit not confirmed" with Retry that checks first; paused "Offline. Resumes when you reconnect."; star on ready cards only (H11); cards update in place.
- Files: `R/home/studio/GenCard.tsx`, tests; behavior specs H8 (new `H8-card-lifecycle.spec.ts`), H11, H13, H14, H15 moved to live.
- Depends on: S5-T11c.
- Refs: `REF/home-spec.html` card states.
- IDs: H8, H11, H13, H14, H15, G9.
- Data/IPC: none.
- Acceptance: home-spec card-states region ≤ 2 %; specs pass with the fake provider. Cancelled and Lost keep the engine states with no new card design (§8). Standard and UI gates.
- Docs: `docs/spec/16-studio.md` §3 history card states (copy per `home-spec.html`; S3-T05 aligned the rows, this task adds the screen reference and the Cancelled/Lost "no design" note).
- Parallel: none.

#### S5-T13 Hover player on Home cards
- Goal: H10: hovering a ready video card plays a muted proxy, capped by `R/cards/player-pool.ts`; leaving stops it.
- Files: `R/home/studio/GenCard.tsx` (player part), `R/home/studio/useHoverPlayer.ts` (new), tests; behavior spec H10 extended to Home.
- Depends on: S5-T12 (both edit `GenCard.tsx`).
- Refs: H10.
- IDs: H10.
- Data/IPC: none.
- Acceptance: H10 spec on Home (cap and stop). Standard gates.
- Docs: `docs/spec/16-studio.md` §3 history card hover line (muted proxy, shared player cap, H10).
- Parallel: none.

#### S5-T14 Option fallback toast
- Goal: H2: when a model change drops an unsupported value, it falls back to the default and a toast says so (G3: result only).
- Files: `R/home/studio/Composer.tsx`, tests; behavior spec `H2-option-fallback-toast.spec.ts`.
- Depends on: S5-T13, S1-T02.
- Refs: H2, Toast.md.
- IDs: H2, G3.
- Data/IPC: none.
- Acceptance: H2 spec; toast copy names the option and the new value using only words from the option labels (the exact sentence is not drawn; ruling A-11 listed). Standard gates.
- Docs: `docs/spec/16-studio.md` §3.2 option fallback line (falls back to the default and a toast reports it, G3).
- Parallel: none.

#### S5-T15 Empty Home
- Goal: H16: with no history, the "how it works" state (three steps, "Making a full film? New project") replaces the grid; New project calls `project.create`; the first submit swaps in the grid.
- Files: `R/home/studio/HowItWorks.tsx`, `R/home/HomeScreen.tsx`, `R/fixtures/live/seed.ts` (`home-a-empty` seed, empty studio, §5), `R/fixtures/live/seed.test.ts`, tests; H16 spec moved to live (§3 e2e-skip rule 1: `H16-empty-history.fixture.spec.ts` on `?fixture=home-a-empty&source=live`).
- Depends on: S5-T14.
- Refs: `REF/home-a-empty.html`.
- IDs: H16.
- Data/IPC: none.
- Acceptance: live-seeded home-a-empty full screen ≤ 2 % (tab-strip mask, §3, Q19); H16 live spec; the S5-T09b DOM-text check of the `.k-statusbar` items on `?fixture=home-a-empty&source=live` (Build amendment 6). Per-filter empty states stay Unspecified (§8). Standard and UI gates.
- Docs: S3-T05 already replaced the empty-state row of `docs/spec/16-studio.md` (A2 §3 row 18) with the H16 text; this task only checks it still matches the shipped copy and changes nothing if it does.
- Parallel: none.

#### S5-T16 to S5-T20 Further provider adapters (research-gated)
One task per provider, each its own commit, in this order, each blocked until its fact file exists and lists source URLs:

| Task | Provider | Files | Source for facts |
|---|---|---|---|
| S5-T16 | Remaining Seedance and Seedream manifests (PLAN 9.01, 9.02) | `C/providers/byteplus/models/*` | spec 06 + BytePlus docs (research) |
| S5-T17 | Kling client + manifests (PLAN 9.05, 9.06; Kling is listed in the reference model menu) | `C/providers/kling/*` | research |
| S5-T18 | OpenAI image models (PLAN 9.03) | `C/providers/openai/*` | research |
| S5-T19 | Gemini image models (PLAN 9.04) | `C/providers/google/*` | research |
| S5-T20 | MiniMax video models (PLAN 9.08) | `C/providers/minimax/*` | research |

- IDs: H1, H3 (more models in the menu).
- Key test (Build amendment 6, review M4): each of S5-T17 to S5-T20 also adds `C/providers/<id>/key-test.ts` exporting `keyTest`, whose endpoint, success and failure codes come from the row's fact file with source URLs (spec 05 lists a free test call per provider, for example Kling `GET /account/costs`, `docs/spec/05-provider-layer.md:22`). S6-T04 discovers these files by glob. A fact file with no sourced key-test endpoint means the row adds no `key-test.ts`, says so in its commit body, and the provider is not listed in setup or on the Providers page (S6 rule 1).
- Data/IPC: manifests and adapters only; model IDs, limits and params live only in manifests (guard).
- Acceptance: contract tests against recorded fixtures; UNVERIFIED values each have a contract test; the model menu lists the new models only when a key is saved (H3 spec). Standard gates.
- Docs: `docs/spec/05-provider-layer.md`, `06-model-manifests.md` with source URLs.
- Parallel: with each other (disjoint provider folders), never with S5-T02.

#### S5-T21 Studio scenarios and performance budget (headless; owner rule: e2e skipped)
- Goal: the spec 16 §11 scenarios that are in the design (send, refine on/off, refine fallback, references and roles, filters and favorites, restart mid-generation resumes) and the 16 §10 history budget with a seeded library, as core tests (§3 e2e-skip rule 2: `e2e/studio.spec.ts` and `e2e/perf/studio.perf.spec.ts` are not written).
- Files: core scenario tests beside the studio engine code S5-T04 to S5-T09 add (`C/studio/*.test.ts`, `C/commands/studio/*.test.ts`), a core query benchmark for the history budget, `tooling/seed/*`.
- Depends on: S5-T15.
- IDs: H7, H8, H9, H12, H15, H17.
- Acceptance: every scenario passes as a core test through the engine with fake providers and a fake clock, including restart as a close and reopen of the library and project directories; the history budget is measured by a core query benchmark on the seeded library and meets the 16 §10 number. Standard gates.
- Docs: `docs/spec/14-testing.md`.
- Parallel: S5-T16 to S5-T20.

### S6 Setup, Providers and Skills (Build amendment 6, SETUP_VARIANT = A; revised per its review)

Scope (`H/PROMPT-2-canvas-and-home.md` goal 6; `H/design/docs/onboarding-setup.md` O1–O8; `H/design/docs/providers-and-skills.md` PV1–PV7, SK1–SK5; `H/design/docs/behavior-and-motion.md` §5b): the first-run setup wizard A1 to A5 (`REF/setup-a*.html`, `REF/setup-spec.html`), the Providers page (`REF/providers-list.html`, `providers-empty.html`, `providers-add-dialog.html`) and the Skills page (`REF/skills-list-editor.html`), with `REF/providers-skills-spec.html` for row states and the remove-key dialog. Setup variant B (`setup-b-checklist.html`, `setup-b-complete.html`) is not built, like Home B. Classes: `k-steps`, `k-step`, `k-setup` (`--sel`, `--bad`), `k-setup__*`, `k-fact`, `k-model` (new in `H/design/components/bundle.css:319-344`), plus existing `k-field`, `k-input`, `k-badge`, `k-banner`, `k-progress` (setup A4), `k-switch`, `k-dialog`, `k-inspector`, `k-detail`, `k-empty`, `k-seg`, `k-sel`. Icons: SCREEN-MAP keys only; `pause` (Pause), `wifioff` (WifiOff) and `skills` (BookOpen) already exist in `R/shell/icons.tsx:11-15`.

What exists today (read for this amendment):
- **Setup.** A six-step wizard, `R/onboarding/OnboardingScreen.tsx:12-37` (welcome, cli, providers, models, storage, done), in CSS modules and the old `R/ui` primitives (`ProvidersStep.tsx:7`, `Panel`, `Button`, `Badge`), with a Claude Code Skip that turns LLM steps off (`OnboardingScreen.tsx:16-21`, spec 13 §2 step 2) and a BytePlus asset-library section behind the `characters` dev flag (`BytePlusAssetLibrary.tsx:183-186`). It shows while `onboarding.completedAt` is null (`R/store/app-snapshot.ts:8-9`), and each app snapshot re-derives the screen from that setting (`:25`); `onboarding.complete` keeps the first time (`C/commands/app/onboarding-complete.ts:13-14`). `llm.detect` returns the binary `path` (`S/llm.ts:56`). `storage.freeSpace` returns free bytes only (`C/queries/storage-free-space.ts:9-30`); nothing checks that the folder is writable.
- **Keys.** Encryption happens only in the main process (`apps/desktop/src/main/secret-vault.ts:17-39`, Electron `safeStorage`); the engine stores ciphertext and metadata (`C/app/credentials.ts:22-31`), and the renderer sees `last4` and status only (`S/queries/app.ts:25-31`). `provider.saveKey` saves before any test (`C/commands/provider/save-key.ts:10-12`). `provider.testKey` knows BytePlus only (`C/commands/provider/test-key.ts:17`), maps the client's `forbidden`, `rate_limited` and `unreachable` to errors (`:28-33`) and emits `provider.status` `ok|paused` (`:46-56`; `S/events/provider.ts:5-9`). `provider.removeKey` deletes the row only (`C/commands/provider/remove-key.ts:9-12`). Only BytePlus has an adapter (`C/providers/byteplus/`); `MANIFEST_PROVIDERS` is BytePlus, Kling, MiniMax, OpenAI, Google (`S/manifest.ts:76`).
- **Provider pause.** Spec 09 §2 (`docs/spec/09-offline-errors.md:44`) pauses one provider's new submits with `pause_reason='provider_paused'`, which the `attempt` CHECK already allows (`migrations/project/0000_wide_violations.sql:46`). No code sets it: the tracker pauses globally only (`C/tracker/tracker.module.ts:661-671`). Spec 09 disagrees with itself on `permission_denied` (a pause trigger at `:44`, a failed attempt at `:84`): C-7.
- **Models.** `catalog.availability` marks a model usable when its provider has saved, valid keys (`S/queries/catalog.ts:6-11`, `C/queries/catalog-models.ts:13-15`). No per-model switch exists.
- **Skills.** Not implemented: no `C/skills/`; `skill_version` is left to the spec's B.00 (`C/app/schema.ts:3`); spec 11 defines a format (Agent Skills `SKILL.md` folders, app and project scope, `.history` versions, `applies-to`, list order), and `docs/spec/PLAN.md:364-375` plans it as slice 7. The sidebar already lists Home, Skills, Providers with an `onDestination` callback (`R/shell/Sidebar.tsx:12, :23-27`), which nothing routes yet (`R/store/types.ts:3`, `Screen` = onboarding, home, project).

Rules for this slice (on top of §3):
1. **No provider fact is invented.** Setup and the Providers page list every provider that has a key test: a file `C/providers/<id>/key-test.ts` exporting `keyTest`, found by glob (S6-T04; the BytePlus one wraps the existing `testKey`). Each of S5-T17 to S5-T20 adds its provider's `key-test.ts` from its fact file, or states that the fact file has none, in which case the provider is not listed (S5-T16 to S5-T20 "Key test" line). "The list shows every provider Kine supports" (`REF/providers-skills-spec.html`) therefore means providers with a sourced key test. Higgsfield has no adapter, spec row or research and is not listed (Q24). Live fixtures draw the reference rows from seed data, so the visual gates do not wait for adapters; behavior with real adapters does.
2. **Keys never reach the renderer** beyond the paste field: the key travels only in a command payload, as `provider.saveKey` does today (Q-1-28), is encrypted only through the main-process vault, and every result, event, query and log carries `last4` and status only. Each key row's unit tests assert this with a sentinel key string.
3. **Nothing generates automatically.** Setup, Providers and Skills submit no generation; Resume re-tests the key and releases jobs the user already submitted (PV4), nothing else.
4. **Data and IPC.** No SQL migration is needed in S6 unless the owner's Q20 answer asks for the `skill_version` index: new state is app `settings` rows (key-value, zod defaults, `C/app/settings.ts:21-35`), files under the skills folder, and the existing `provider_paused` reason. Each new setting key gets a schema test that an absent row parses to its default.
5. **Fixtures (amends §3 e2e-skip rule 1 for S6 only).** S6 screens get their own fixture modules so that S6 rows do not share `R/fixtures/live/seed.ts`, `seed.test.ts`, `LiveFixture.tsx` or the static registry entries with open S2–S5 rows: static views in `R/fixtures/s6/<screen>.tsx` registered in `R/fixtures/s6/index.ts`; live seeds in `R/fixtures/s6/seed.ts` (validated by `R/fixtures/s6/seed.test.ts` with the app-snapshot, `provider.list`, `skill.list`, `llm.detect` and `storage.freeSpace` result schemas); a live root `R/fixtures/s6/S6LiveFixture.tsx` and a stub `R/fixtures/s6/stub.ts` that wraps `createStubPort` (`R/fixtures/live/stub-client.ts`) and answers the S6 queries and commands from the seed. `S6LiveFixture` opens the setup at the reference's step: `OnboardingScreen` takes an optional `initialStep` and `initialValues` (key drafts), passed only by the fixture from the screen name (`setup-a1-welcome` → welcome, `-a2-` → Claude Code, `-a3-` → Providers, `-a4-` → Storage, `-a5-` → Ready); the app never passes them. S6-T01 adds the only shared lines: one spread of `S6_FIXTURES` in `R/fixtures/index.ts` and one branch in `R/fixtures/FixtureRoot.tsx` that sends `setup-*`, `providers-*`, `skills-*` live runs to `S6LiveFixture`. Seeds hold only what the reference draws (the sidebar projects are imported read-only from the `home-a-history` seed once S5-T11a has it).
6. **Placeholders and the status bar.** "Spend and counts in the mockups are placeholders" (`providers-and-skills.md`, Unspecified). The seed answers the stub's queries with the reference values (spend `$42.10`, "3 jobs are waiting", "1 generation", `412 GB free`, "2 generations running", `/Users/hassan/Kine`, `/usr/local/bin/claude`, the model summaries as each screen draws them, U47), so no mask is needed; real values come only from the engine. The status bar items are built by S5-T09b. On S6 screens they are gated by S5-T09b's DOM-text check of the `.k-statusbar` items, in the row that first renders each screen live, because a region diff cannot see them (`docs/redesign/verification/S2-T10.md:25, :49`).
7. **Tab strip.** `providers-list`, `providers-empty`, `providers-add-dialog` and `skills-list-editor` draw the first tab with the destination's name ("Providers", "Skills") and two project tabs. The live first tab shows the destination label (built in S6-T13); the project tabs use the measured tab-strip mask (§3, Q19). The setup screens have no tabs (O1).
8. **Questions.** Items the handoff marks Unspecified are owner questions even where the spec has an answer; the spec's answer is the proposed default and is not built until the owner confirms where it changes data. BLOCKED: S6-T07 (Q20, Q21), S6-T09 (Q20, Q21, Q28, Q29), S6-T15 and S6-T16 (through S6-T07), S6-T17 (Q23 and S6-T16). Nothing outside the skills rows waits on them.
9. **Spec documents.** Rows that may run early do not edit `docs/spec/*` files that open S2–S5 rows also edit. Each S6 row writes its spec changes into its verification file, and S6-T20 applies them all after S5 ends. S6-T02 edits only the decision-log rows of `docs/spec/README.md` and `docs/spec/11-skills.md`, which no open row edits.

Order. S6 follows S5 in the plan, and the slice verifier runs after S5's. File checks were made against every open row's Files (S2-T10f onward, including S5-T09b).
- **May run now**, beside any S2–S5 row: S6-T01, S6-T02 (merges after S3-T05, `docs/spec/README.md`), S6-T04 (barrel line after S4-T05, S5-T03 and S5-T09b where open, §3; it must land before S5-T09b, which depends on it), S6-T08.
- **May run early once a condition holds:** S6-T07 when Q20 and Q21 are answered (barrel lines after S4-T05, S4-T09, S4-T10, S5-T03, S5-T09b where open); S6-T10, then S6-T11, then S6-T12, once S2-T11b has merged (S6-T10 edits `R/store/index.ts`, which S2-T11a and S2-T11b edit).
- **Not early:** S6-T03 runs after S2-T10f merges and never beside S4-T22 (`apps/desktop/tests/visual/measure-regions.mjs`, `regions/*`, README). S6-T05 (S5-T09, S4-T10: `C/tracker/*`), S6-T06 (S5-T01 catalog files, S4-T04 sheet panel), S6-T09 (S4-T03, S4-T04, S5-T05), S6-T13 to S6-T18 (S5-T15: `R/home/HomeScreen.tsx`; S4: `R/canvas/ProjectScreen.tsx`), S6-T19 (S4-T22), S6-T20 (after S5).
- Real-provider behavior beyond BytePlus depends on S5-T17 to S5-T20 (research-gated) in every row that lists providers.

Exit: every S6 row verified (rows blocked on Q20, Q21, Q23, Q28 or Q29 reported blocked if still open); slice verifier runs every static and live-seeded diff of the eleven variant-A screens, the status-bar DOM-text checks, both lints, the headless replacements named in the S6 verification files, the S6 unit tests, and `pnpm visual` with the new screens (S6-T19). e2e and app-launching specs are not run (owner rule: e2e skipped); fixture behavior specs follow the session rules in force.

#### S6-T01 S6 fixture modules and routing
- Goal: give S6 screens their own static and live fixture modules (rule 5), so the setup rows can start before S5 ends.
- Files: `R/fixtures/s6/index.ts` (new), `R/fixtures/s6/seed.ts` (new), `R/fixtures/s6/seed.test.ts` (new), `R/fixtures/s6/stub.ts` (new) + `stub.test.ts` (new), `R/fixtures/s6/S6LiveFixture.tsx` (new), `R/fixtures/s6/imports.test.ts` (new), `R/fixtures/index.ts` (one spread line), `R/fixtures/FixtureRoot.tsx` (one branch).
- Depends on: none.
- Refs: §3 rule 1, `R/fixtures/live/stub-client.ts`, `R/fixtures/FixtureRoot.tsx:15-23`, `R/App.tsx:12`.
- IDs: none (harness).
- Data/IPC: none (dev and test builds only: `FixtureRoot` is loaded only under `__KINE_TEST_MODE__ || import.meta.env.DEV`, `R/App.tsx:12`).
- Acceptance: unit tests: the stub answers a seeded query, records commands, and answers an unseeded type with `undefined` as `answerQuery` does; `?fixture=<unknown s6 name>` lists the S6 names; an import-graph test (`imports.test.ts`) reads every file under `R/` and fails if any file outside `R/fixtures/` imports `fixtures/s6`, so the S6 modules are reachable only through `FixtureRoot`'s lazy branch; the existing fixtures and their diff numbers are unchanged. Standard gates.
- Docs: none (the visual README paragraph on S6 fixtures goes in S6-T19).
- Parallel: any S2–S5 row (no open row lists `R/fixtures/index.ts`, `FixtureRoot.tsx` or `R/fixtures/s6/*`); S6-T02, S6-T04, S6-T08.

#### S6-T02 Decision-log rows for setup, Providers and Skills
- Goal: before code depends on them, record the conflicts C-1 to C-7 (Build amendment 6) through `kine-spec-change` mechanics (owner instruction = PROMPT-2 goal 6, as S2-T01 did). Settled conflicts (C-1, C-4, C-5, C-6) get DL rows that supersede the spec text. Open ones (C-2, C-3, C-7) get DL rows marked "open, default <X>", with the owner's answer written in when it comes.
- Files: `docs/spec/README.md` (decision-log rows only), `docs/spec/11-skills.md` (an "Open: handoff 2026-11-30" note listing Q20 to Q23, Q28 and Q29 with their defaults, then the answers).
- Depends on: none; merges after S3-T05 (which edits `docs/spec/README.md` cross-links).
- Refs: Build amendment 6, conflict table and source-order list.
- IDs: O1–O8, PV1–PV7, SK1–SK5 (spec alignment).
- Data/IPC: none.
- Acceptance: one DL row per conflict; the open ones say "open, default <X>"; grep list in the commit body shows each superseded statement is marked. Standard gates (docs only).
- Docs: as listed. `docs/spec/09-offline-errors.md` and `13-ui.md` are not edited here (rule 9; S6-T20).
- Parallel: any S2–S5 row except S3-T05 (merge order above); S6-T01, S6-T04, S6-T08.

#### S6-T03 Region files for the eleven variant-A setup, Providers and Skills screens
- Goal: measured region and part boxes for the new references, so each UI row has a stable gate.
- Files: `apps/desktop/tests/visual/measure-regions.mjs` (`SCREENS` gains `setup-a1-welcome`, `setup-a2-claude-code`, `setup-a4-storage`, `setup-a5-ready`, `providers-list`, `providers-empty`, `providers-add-dialog`, `skills-list-editor` at 1440×900, `setup-a3-providers` at 1440×1080, `setup-spec` at 1480×1500, `providers-skills-spec` at 1480×1780, per `H/design/SCREEN-MAP.md`; region selectors gain `k-steps`, `k-fact`, `k-sidebar`, `k-banner`, `k-statusbar`, `k-empty`, `k-progress`; part selectors `setup-row` = `.k-setup`, `step` = `.k-step`, `model-row` = `.k-model`, `section` = `.k-inspector .k-section, .k-detail .k-section`), `apps/desktop/tests/visual/measure-regions.test.mjs`, `apps/desktop/tests/visual/regions/<11 screens>.txt`, `.icons.txt`, and `.masks.txt` for the four screens with a tab strip (rule 7), `apps/desktop/tests/visual/README.md`, `docs/redesign/baseline.md` (S6 section).
- Depends on: S2-T10f (same files; §3 rule 8 tooling). Never parallel with S4-T22 (same files).
- Refs: the eleven reference HTML files (`REF/ds/kine/*` routing, hotfix `e222dc8`).
- IDs: none.
- Data/IPC: none.
- Acceptance: the script writes the files from the reference DOM (never typed); test: the `setup-a3-providers` `.k-setup` part count equals the number of `.k-setup` elements in its HTML, and the four tab-strip masks are the union of the project tabs after the first, as S2-T10b defines. Existing region files are byte-identical after a full re-run. Static region percents of the new screens are recorded in `docs/redesign/baseline.md` (S6 section). Standard gates.
- Docs: README (new screens, parts).
- Parallel: S6-T01, S6-T02, S6-T04, S6-T08, and any S2–S5 row that does not edit `apps/desktop/tests/visual/*`.

#### S6-T04 Provider list query, key-test discovery, Test and save
- Goal: the engine side of PV1, PV3, PV7, O5: one query that lists every provider with a key test (rule 1) and its state, and one command that tests a pasted key **before** saving it ("Kine tests it before saving", `REF/providers-add-dialog.html`; "tested only when the user presses Test key", O5).
- Files: `S/queries/provider.ts` (new; `provider.list` → per provider `{id, name, modelSummary, state: 'connected'|'paused'|'rejected'|'not_connected', reason, last4, testedAt, waitingJobs, running, spend}`), `S/queries/index.ts` (one `export *` line), `S/commands/provider.ts` (`provider.testAndSave {provider, value}` → `{status, last4, testedAt}`), `C/providers/key-tests.ts` (new; glob `./*/key-test.ts`, as `C/commands/registry.ts:20` globs commands) + test, `C/providers/byteplus/key-test.ts` (new; wraps `client.testKey`, `C/providers/byteplus/client.ts:16`), `C/providers/names.ts` (new; display names, one table in core), `C/providers/state.ts` (new; pure PV1 mapping) + tests, `C/queries/provider-list.ts` (new; top level, §3), `C/commands/provider/test-and-save.ts` (new), `C/commands/provider/test-key.ts` (uses the discovered key test instead of the BytePlus check at `:17`), tests.
- Depends on: none (the DL rows of S6-T02 are recorded before this row's verification, `kine-spec-change` order).
- Refs: `REF/providers-list.html`, `REF/providers-skills-spec.html` row states, `REF/setup-a3-providers.html`.
- IDs: PV1, PV3, PV7, O5, G9.
- Data/IPC: new query and command (above). `modelSummary` is the provider's manifest `displayName`s joined by ", " (U47); `waitingJobs` counts that provider's attempts with `pause_reason='provider_paused'` (0 until S6-T05); `running` counts its attempts in `submitting`, `generating` or `downloading` (the U40 definition); `spend` is `null` unless an adapter reports it (none does; PV5, U39). PV1 mapping (A-19): `valid` → connected; `quota` → paused; `invalid` → rejected (its jobs pause too, A-26); no key or `untested` → not connected. `provider.testAndSave` tests the candidate key in memory through the provider's key test and saves it through the vault only when the result is `valid` or `quota`. Every other outcome saves nothing, keeps any existing key, and refuses with the existing messages: `invalid` → the reference's G9 copy "Key rejected by <Provider>. Paste it again."; `forbidden` → `permission_denied` (`test-key.ts:29`); `rate_limited` → `rate_limited`, retryable (`:31`); `unreachable` → `network_unreachable`, retryable (`:33`; offline becomes a pause in S6-T05). `saveKey`, `testKey`, `removeKey` keep their contracts.
- Acceptance: TDD unit tests: the mapping for every credential status; each `testAndSave` outcome above (stored or not, existing key kept, error code); a valid key replaces the old key and resets nothing else; no result, event or thrown error contains the key (sentinel string); an unknown provider is refused; contract test with a temp provider folder: a provider folder without `key-test.ts` is not in `provider.list`, and BytePlus is, with its manifests' names. Standard gates.
- Docs: for S6-T20: `03-api-contract.md` provider rows, `05-provider-layer.md` (key tests).
- Parallel: any S2–S5 row (no open row lists these files; S5-T16 edits `C/providers/byteplus/models/*` and S4-T11 `C/providers/byteplus/seedance.ts`, not `key-test.ts`); barrel line merge order above; S6-T01, S6-T02, S6-T03, S6-T07, S6-T08, S6-T10.

#### S6-T05 One provider pauses; Resume re-tests; offline pauses key tests
- Goal: PV4, PV6, O6 in the engine. Default for C-7 (PV4 with spec 09 `:82-84`; the owner may override): `quota_exhausted` or `auth_invalid` (and BytePlus `SetLimitExceeded`, spec 09 `:44`) on a submit or poll pauses that provider's new submits only (`pause_reason='provider_paused'`); unsent jobs stay waiting, polls and downloads of running jobs continue, and `provider.status` names the provider. `permission_denied` fails that attempt (spec 09 `:84`) and pauses nothing. `provider.resume {provider}` re-tests the saved key and, when valid, releases that provider's waiting attempts to the scheduler (submitted by the user before; nothing new is queued). While offline (S5-T09), key tests do not run: `testKey`, `testAndSave` and `resume` return `{paused: 'offline'}` and change no stored status (PV6, O6: "Never a failure").
- Files: `C/tracker/tracker.module.ts`, `C/tracker/submitter.ts`, `C/providers/pause.ts` (new; per-provider pause set, derived from and persisted through the credential status) + test, `C/commands/provider/resume.ts` (new), `C/commands/provider/test-key.ts`, `C/commands/provider/test-and-save.ts`, `S/commands/provider.ts` (`provider.resume`; `paused` result variant), tests.
- Depends on: S6-T04, S5-T09 (connectivity state; `C/tracker/*`), S4-T10 (`C/tracker/submitter.ts`).
- Refs: `REF/providers-list.html` (Kling paused row and banner), `docs/spec/09-offline-errors.md:44, :82-84`.
- IDs: PV4, PV6, O6, G4.
- Data/IPC: one command, one result variant; `provider.status` keeps its shape (`S/events/provider.ts:5-9`); no migration (`provider_paused` exists in the CHECK).
- Acceptance: TDD core tests with a fake provider and clock: a quota error pauses only that provider (another provider's attempt still submits); an auth error does the same; a `permission_denied` error fails the attempt and pauses nothing; paused attempts carry `provider_paused` and are not failed; Resume with a valid key releases them in script order and creates no new attempt; Resume with an invalid key keeps the pause; offline makes every key test return `paused: 'offline'` with the stored status unchanged; restart (close and reopen) keeps the pause. Standard gates.
- Docs: for S6-T20: `07-generation-tracker.md` (per-provider pause), `09-offline-errors.md` (C-7 and the implemented note).
- Parallel: none (tracker files).

#### S6-T06 Model switches
- Goal: PV2: "Only models from connected providers appear in model menus. Turning a model off hides it from the menus" (S, A). The filter lives in core, so every menu that reads `available` follows it.
- Files: `S/settings.ts` (`models.disabled: string[]`, default `[]`), `C/catalog.ts` (`availability`, `:65`, marks a disabled model not available), `C/queries/catalog-models.ts` (passes the setting), `R/sheets/GenerateSheetPanel.tsx` (its model list reads `available`, if it does not already), tests.
- Depends on: S5-T01 (catalog files), S4-T04 (`GenerateSheetPanel.tsx`), S6-T07 (`S/settings.ts`, file order) or, if S6-T07 is blocked, S6-T04.
- Refs: `REF/providers-list.html` Models section, `REF/providers-skills-spec.html`.
- IDs: PV2, H3.
- Data/IPC: one settings key (no migration, rule 4); `catalog.models` shape unchanged. The Providers page reads the switch state from the app snapshot's settings.
- Acceptance: unit tests: `catalog.models` marks a disabled model not available, re-enabling restores it, a model of a provider without a valid key stays not available, an absent settings row parses to `[]`; the Home model menu (S5-T01 logic) and the sheet panel model list each omit a disabled model; H3 menu tests still pass. Standard gates.
- Docs: for S6-T20: `16-studio.md` §3.2 model menu line, `06-model-manifests.md` (the switch is a setting, not a manifest field).
- Parallel: none.

#### S6-T07 Skill store (BLOCKED on Q20, Q21)
- Goal: the engine side of SK2, SK3, SK4: list, read, create, save, duplicate, delete and enable skills, in the format the owner confirms. Proposed defaults (Q20, Q21; spec 11's answers): spec 11 §1 `SKILL.md` folders in app scope (`<userData>/skills/<name>/`), validated by the spec 11 §4 rules; "Used for" stored as `metadata.kine-used-for` with `prompt-rewrite` and `sheet-prompts`; enable state in the app setting `skills.disabled: string[]`; each save copies the previous file to `.history/v{nnnn}-{sha8}.md` (spec 11 §3, file part); no `skill_version` table and no `skill_use` provenance (spec PLAN B.00 and 7.04). If the owner picks something else, this row is rewritten before it starts. Built-in skills (Q22) are read from `apps/desktop/resources/skills/` (read-only) and can be duplicated into app scope; with no owner text, none ship.
- Files: `C/skills/store.ts`, `C/skills/validate.ts`, `C/skills/builtin.ts` (all new) + tests, `C/commands/skill/{save,duplicate,delete,set-enabled}.ts` (new, found by glob), `C/queries/skill-list.ts` (new; top level), `S/commands/skill.ts`, `S/queries/skill.ts` (new), `S/commands/index.ts`, `S/queries/index.ts` (one `export *` line each), `S/settings.ts` (`skills.disabled`), tests.
- Depends on: Q20 and Q21 answered (recorded by S6-T02).
- Refs: `REF/skills-list-editor.html`, `REF/providers-skills-spec.html`, `docs/spec/11-skills.md` §1–§4.
- IDs: SK2, SK3, SK4 (engine part).
- Data/IPC: four commands, one query (`skill.list` → `{name, description, usedFor[], builtIn, enabled, instructions}`, in the order Q28 decides), one settings key; files under `<userData>/skills/`. Delete moves the folder to the OS trash through the existing host (`shell.trashItem`, spec 11 §3) after the renderer's confirmation; a built-in cannot be saved or deleted (refused).
- Acceptance: TDD unit tests on temp dirs: validation codes of spec 11 §4; save writes `SKILL.md` and a `.history` copy; duplicate of a built-in creates an editable copy with a free name; delete and save of a built-in are refused; set-enabled applies at once and `skill.list` reflects it; absent `skills.disabled` parses to `[]`. Standard gates.
- Docs: `docs/spec/11-skills.md` (as answered; no open row edits it); for S6-T20: `03-api-contract.md` skill rows.
- Parallel: any S2–S5 row; barrel lines merge after S4-T05, S4-T09, S4-T10, S5-T03, S5-T09b where open (§3). Not with S6-T06 (`S/settings.ts`).

#### S6-T08 Folder check for setup storage
- Goal: O2 "a writable project folder", and the A4 drive bar: the storage check reports free space, total size and whether Kine can write there.
- Files: `S/queries/storage.ts` (`storage.freeSpace` result gains `totalBytes` and `writable`), `C/queries/storage-free-space.ts` (`totalBytes` = `statfs` `blocks × bsize`, beside the existing `bavail × bsize`, `:21-22`; probe: create and remove a temp file in the folder, or its nearest existing parent, `:18-30`), tests.
- Depends on: none.
- Refs: `REF/setup-a4-storage.html` (path, `k-progress`, "412 GB free on this drive"), `REF/setup-a5-ready.html`.
- IDs: O2 (storage), O4.
- Data/IPC: two result fields (additive). What the A4 bar shows is U45.
- Acceptance: unit tests: writable temp folder → true; read-only folder → false; missing folder under a writable parent → true, nothing left behind; `totalBytes` ≥ `freeBytes`. Standard gates.
- Docs: for S6-T20: `10-storage-media.md` disk check line.
- Parallel: any S2–S5 row (no open row lists these files); S6-T01, S6-T02, S6-T04, S6-T07.

#### S6-T09 Skills in Rewrite with Claude and Sheet prompts (BLOCKED on Q20, Q21, Q28, Q29)
- Goal: SK1, SK3: enabled skills whose Used for includes Prompt rewrite go to the step that "Rewrite with Claude" names (Q29; proposed default `studio.refinePrompt`, Home's Refine with Claude, because spec 11 §5's `prompt.rewriteWithSkills` belongs to a generation form the design does not draw, U4); those with Sheet prompts go to `sheet.writePrompt`. A disabled skill is in neither and disappears from the sheet panel's read-only Skills row (the only skill list a picker would show; pickers are U16). Several skills apply in the order the owner decides (Q28; proposed default spec 11 §5 "list order", which with no reorder UI is the order `skill.list` returns).
- Files: `C/skills/resolve.ts` (new) + test, `C/llm/steps/studio-refine-prompt.ts` (or the Q29 step), `C/llm/steps/sheet-write-prompt.ts`, `R/sheets/GenerateSheetPanel.tsx` (Skills row), tests, fake-claude fixtures.
- Depends on: S6-T07, S6-T06 (`GenerateSheetPanel.tsx`, file order), S4-T04, S5-T05; Q28, Q29 answered.
- Refs: `REF/canvas-node-spec.html` Skills row, `docs/spec/11-skills.md` §5 (system-prompt append, `## Skill: <name>`).
- IDs: SK1, SK3, W12, H8.
- Data/IPC: step inputs gain the resolved skill bodies.
- Acceptance: unit tests with fake claude: the step input carries exactly the enabled skills of its scope, in the order the owner's Q28 answer gives; disabling one removes it; no skill → step input unchanged from today. Static and live canvas-node-spec sheet-panel regions stay ≤ 2 %. Standard and UI gates.
- Docs: for S6-T20: `08-llm-backends.md` step table (skills input).
- Parallel: none.

#### S6-T10 Setup frame, Welcome, stepper, Skip for now
- Goal: O1, O3, O7, O8: the setup renders in a full window with the title bar and no tabs (`REF/setup-a1-welcome.html`): Welcome with the three `k-fact` cards (what stays on this computer, what goes to providers, what goes to Anthropic; copy exactly as drawn, Q30), Get started, Skip for now, "Setup takes about two minutes."; from step 1 on, the left panel "Set up Kine" with the `k-steps` stepper (Claude Code, Providers, Storage, Ready; done, current, upcoming) and "You can leave and finish later in Settings, under Setup checklist." Steps are not clickable ahead of the current one; completed steps can be reopened (`REF/setup-spec.html` stepper note). Back keeps entered values (state lifted into the screen); step changes are instant (O7, M rules). Skip for now is shown on Welcome only, as drawn (U46). It sets a session flag `ui.setupSkipped` and goes Home without completing setup; `screenFor` honours the flag, so the next app snapshot (`R/store/app-snapshot.ts:25`) does not send the user back to setup in the same session; `reopenSetup()` clears it and shows setup (used by S6-T14's banner link). The Models and Done steps are removed (C-1): `ModelsStep.tsx` and its tests go, replaced in the same commit by tests that the flow is Welcome → Claude Code → Providers → Storage → Ready; stored `settings.defaults` are kept untouched (U32).
- Files: `R/onboarding/OnboardingScreen.tsx` (`initialStep`, `initialValues` props for the fixture, rule 5), `R/onboarding/SetupFrame.tsx` (new; view with data props), `R/onboarding/WelcomeStep.tsx`, `R/onboarding/ModelsStep.tsx` (delete), `R/onboarding/steps.test.tsx`, `R/onboarding/OnboardingScreen.module.css` and `WizardSteps.module.css` (removed if unused), `R/shell/TitleBar.tsx` (a no-tabs mode, if it has none), `R/store/types.ts`, `R/store/index.ts` (`skipSetup`, `reopenSetup`), `R/store/app-snapshot.ts` and `app-snapshot.test.ts` (`screenFor` and the flag), `R/fixtures/s6/setup-a1-welcome.tsx`, `R/fixtures/s6/setup-spec.tsx` (new; the stepper specimens now, the row and key-field specimens added by S6-T11 and S6-T12), `R/fixtures/s6/{index,seed,seed.test}.ts`, `R/fixtures/s6/S6LiveFixture.tsx`, tests; behavior specs `O1-setup-full-window.spec.ts`, `O3-skip-for-now.spec.ts`, `O7-back-keeps-values.spec.ts`, `O8-welcome-data-statement.spec.ts` (fixture specs, §3 e2e-skip rule 1).
- Depends on: S6-T01, S6-T02; S2-T11b merged (`R/store/index.ts`).
- Refs: `REF/setup-a1-welcome.html`, `REF/setup-spec.html` stepper, `REF/setup-a2-claude-code.html` left panel.
- IDs: O1, O3, O7, O8, M8.
- Data/IPC: none (session-only UI flag).
- Acceptance: static and live `setup-a1-welcome` full screen ≤ 2 %; `setup-spec` stepper region ≤ 2 %; unit tests: first launch shows setup (`screenFor`); Skip for now leaves `onboarding.completedAt` null, shows Home, and a later app snapshot keeps Home in the session; `reopenSetup` shows setup; Skip for now is rendered on Welcome and on no other step; an upcoming step is not clickable and a done step reopens; Back after typing a key draft keeps it; no transition class on step change. Standard and UI gates.
- Docs: for S6-T20: `13-ui.md` §1 flowchart and §2 table (wizard per handoff, C-1).
- Parallel: any S2–S5 row after S2-T11b (no other open row lists these files); S6-T04, S6-T07, S6-T08.

#### S6-T11 Setup step: Claude Code
- Goal: O2 (Claude Code part), O4: `REF/setup-a2-claude-code.html`: "Connect Claude Code", two `k-setup` rows (installed: "Found at <path>" with the Found badge; signed in or not: "Open a terminal, run claude and sign in. Kine does not see your login." with Check again), the warning banner "Claude Code is required. Kine uses it to draft ideas, scripts, scenes and shots.", Back, the reason "Sign in to continue" beside a disabled Continue. `llm.detect` runs when the step opens and on Check again only (no polling, no auto-advance, A-21). Not installed and outdated use today's `CliStep` strings in a Fail row (U36), and the reason beside Continue follows U43.
- Files: `R/onboarding/CliStep.tsx`, `R/onboarding/CliStep.test.tsx`, `R/onboarding/SetupRow.tsx` (new; shared `k-setup` row view: Checking, Pass, Fail, Needed, Paused, always a word plus an icon), `R/fixtures/s6/setup-a2-claude-code.tsx` (new), `R/fixtures/s6/setup-spec.tsx` (row-state specimens), `R/fixtures/s6/{index,seed,seed.test}.ts`, tests; behavior specs `O2-continue-needs-checks.spec.ts`, `O4-checks-on-open-only.spec.ts`.
- Depends on: S6-T10.
- Refs: `REF/setup-a2-claude-code.html`, `REF/setup-spec.html` row states.
- IDs: O2, O4, G9.
- Data/IPC: none (`llm.detect`, `S/llm.ts:52-68`).
- Acceptance: static and live `setup-a2-claude-code` full screen ≤ 2 %; `setup-spec` row-state regions ≤ 2 %; unit tests: one `llm.detect` on open, one per Check again, none on a timer (fake clock), Continue disabled with the reason until installed and signed in. Standard and UI gates.
- Docs: none beyond S6-T10.
- Parallel: S6-T04, S6-T07, S6-T08, any S2–S5 row after S2-T11b.

#### S6-T12 Setup steps: Providers, Storage, Ready
- Goal: O2, O4, O5 and the A3 to A5 screens. Providers (`REF/setup-a3-providers.html`): one `k-setup` row per provider from `provider.list` (rule 1) with its model summary (U47), key field masked to the last four ("••••••••••••a91f"), Test key / Replace, "Ends in a91f. Tested just now." or the provider-named failure, `k-setup--bad` for a rejected key, "Add at least one provider to generate. …" and "1 of 3 connected" beside Continue; Test key calls `provider.testAndSave`, so a key is tested only on press (O5, A-24). Storage (`REF/setup-a4-storage.html`): folder path, Change folder (existing `app.pickDirectory`), the `k-progress` drive bar (U45), "<n> GB free on this drive", writable check (S6-T08) on open and after Change folder; an unwritable folder shows a Fail row (U42). Ready (`REF/setup-a5-ready.html`): the three summary rows with sentences built per U44, Back, Add a provider (goes to the Providers step, A-22), Open Kine (`onboarding.complete`, then Home), disabled with its reason (U43) until O2 holds. The BytePlus asset-library section stays under the BytePlus row behind its dev flag, as today (U35).
- Files: `R/onboarding/ProvidersStep.tsx`, `R/onboarding/StorageStep.tsx`, `R/onboarding/DoneStep.tsx` (becomes Ready; the create-project action goes, C-1), `R/onboarding/OnboardingScreen.tsx`, `R/onboarding/steps.test.tsx`, `R/fixtures/s6/setup-a3-providers.tsx`, `setup-a4-storage.tsx`, `setup-a5-ready.tsx` (new), `R/fixtures/s6/setup-spec.tsx` (key-field specimens), `R/fixtures/s6/{index,seed,seed.test}.ts`, tests; behavior spec `O5-key-masked-tested-on-press.spec.ts`.
- Depends on: S6-T11, S6-T04, S6-T08.
- Refs: `REF/setup-a3-providers.html`, `REF/setup-a4-storage.html`, `REF/setup-a5-ready.html`, `REF/setup-spec.html` key-field states.
- IDs: O2, O4, O5, G9.
- Data/IPC: none beyond S6-T04 and S6-T08.
- Acceptance: static and live full screens of the three references ≤ 2 %; `setup-spec` key-field regions ≤ 2 %; unit tests: no key test until Test key is pressed; the field never holds more than the last four of a saved key; Continue on Providers needs one `connected` provider; an unwritable folder blocks Continue with its reason; the Ready sentences for connected, no-key and rejected providers; Open Kine calls `onboarding.complete` once and is disabled with its reason while a check fails. The offline Paused row is S6-T14. Standard and UI gates.
- Docs: for S6-T20: `13-ui.md` §2 (steps 3 to 5 per handoff).
- Parallel: S6-T07, any S2–S5 row after S2-T11b.

#### S6-T13 Providers and Skills routes; Providers list and empty state
- Goal: PV1: the Providers page opens from the sidebar in the app shell (`REF/providers-list.html`, `REF/providers-empty.html`): heading, "Bring your own keys. Kine lists only the models from providers you connect.", Add provider, one `k-setup` row per provider with Connected ("Key works"), Paused (reason and Resume), Rejected (provider-named reason) or Not connected ("No key", Add key), always a word and an icon; the selected row `k-setup--sel`; the empty state ("No providers yet", copy as drawn, "Available: <names from provider.list>"). The first tab shows the destination label (rule 7). Skills gets its route here and its page in S6-T15.
- Files: `R/store/types.ts` (`Screen` adds `providers`, `skills`), `R/store/index.ts` (`openDestination`), `R/App.tsx`, `R/home/HomeScreen.tsx` (sidebar `onDestination`), `R/providers/ProvidersScreen.tsx`, `R/providers/ProviderList.tsx` (new), `R/fixtures/s6/providers-list.tsx`, `providers-empty.tsx`, `providers-skills-spec.tsx` (new; the provider-row specimens now, the remove-key dialog added by S6-T14 and the skill rows by S6-T15), `R/fixtures/s6/{index,seed,seed.test}.ts`, tests; behavior spec `PV1-provider-row-states.spec.ts`.
- Depends on: S6-T04, S5-T15 (`HomeScreen.tsx`), S5-T09b (status bar items), S6-T12 (fixture files order).
- Refs: `REF/providers-list.html`, `REF/providers-empty.html`, `REF/providers-skills-spec.html` row states.
- IDs: PV1, G6 (first tab label), G9.
- Data/IPC: none beyond S6-T04.
- Acceptance: live `providers-empty` full screen ≤ 2 % (tab-strip mask); the S5-T09b status-bar DOM-text check on `providers-empty` ("Kling: paused", "412 GB free", "2 generations running"); `providers-list` list region and `providers-skills-spec` provider-row regions ≤ 2 % (static and live); unit tests: each PV1 state renders its word and icon; Home's first tab is labelled Home, Providers' is labelled Providers, neither closable. Standard and UI gates.
- Docs: for S6-T20: `13-ui.md` §3 (Providers and Skills pages from the sidebar, C-4).
- Parallel: none.

#### S6-T14 Provider detail panel, remove-key dialog, pause banner, offline rows, Skip banner
- Goal: PV2 (UI), PV3, PV4 (UI), PV5, PV6, O3 (banner), O6 (UI). Detail panel (`REF/providers-list.html`): provider name and state, Key (masked), Last tested (U38), Test key, Replace (paste, then `provider.testAndSave`, A-24), Remove key (danger) with the dialog of `REF/providers-skills-spec.html` ("Remove <Provider> key?", the models that will disappear, "History stays. You can add the key again any time.", Cancel, Remove key); Models with one `k-model` row and `k-switch` per model (`models.disabled`, S6-T06) and "Turned-off models are hidden from the model menus."; Usage: Running now, This month only when `spend` is not null, and "Spend is shown only when the provider reports it." App-wide banner (one at a time, `pickBanner`, `R/shell/Banner.tsx:15-19`) "<Provider> is paused: <reason>. <n> jobs are waiting." with Resume (`provider.resume`) on Home, project and Providers screens (a rejected key's banner per A-26); offline key tests show "Paused" on the provider row and the setup row, never a failure. After Skip for now, the warning banner "Setup is not finished. Finish setup" (`REF/setup-spec.html`) shows on Home and its link calls `reopenSetup()` (S6-T10).
- Files: `R/providers/ProviderDetail.tsx`, `R/providers/RemoveKeyDialog.tsx` (new), `R/providers/ProvidersScreen.tsx`, `R/shell/live-status.ts` (banner builders), `R/home/HomeScreen.tsx`, `R/canvas/ProjectScreen.tsx` (banner list), `R/onboarding/ProvidersStep.tsx` (Paused row), `R/fixtures/s6/providers-skills-spec.tsx` (remove-key dialog), `R/fixtures/s6/*`, tests; behavior specs `PV2-model-switch.spec.ts`, `PV3-remove-key-confirms.spec.ts`, `PV4-pause-banner-resume.spec.ts`, `PV5-spend-only-reported.spec.ts`, `PV6-offline-paused-row.spec.ts`, `O3-skip-banner.spec.ts`, `O6-offline-key-test-paused.spec.ts`.
- Depends on: S6-T13, S6-T05, S6-T06.
- Refs: `REF/providers-list.html`, `REF/providers-skills-spec.html` (remove-key dialog), `REF/setup-spec.html` (Skip banner copy).
- IDs: PV2, PV3, PV4, PV5, PV6, O3, O6, G4, G9, M8.
- Data/IPC: none beyond S6-T04 to S6-T06.
- Acceptance: live `providers-list` full screen ≤ 2 % (tab-strip mask); the S5-T09b status-bar DOM-text check on `providers-list`; remove-key dialog region ≤ 2 % (static and live); unit tests: Remove key sends nothing before confirm; Resume calls `provider.resume` once; This month hidden when `spend` is null; offline shows Paused and no failure copy; one banner at a time with the provider banner below offline (spec 13 §3 priorities, `Banner.tsx:6`); the Skip banner only after Skip, its link reopens setup, and it is gone after Open Kine. Standard and UI gates.
- Docs: for S6-T20: `09-offline-errors.md:66` banner copy per reference (C-5), `13-ui.md` banners.
- Parallel: none.

#### S6-T15 Skills page: list, filter, enable switch (BLOCKED through S6-T07)
- Goal: SK2 (list part), SK3: `REF/skills-list-editor.html` list: heading and "Reusable instructions Claude follows when it rewrites prompts and writes sheet prompts.", Import and New skill, the `k-seg` filter All / Built-in / Yours, one `k-setup` row per skill (name, description, Used for badge, Built-in or Yours badge, `k-switch`), selected row `k-setup--sel`. The switch applies at once (`skill.setEnabled`).
- Files: `R/skills/SkillsScreen.tsx`, `R/skills/SkillList.tsx` (new), `R/App.tsx`, `R/fixtures/s6/skills-list-editor.tsx` (new), `R/fixtures/s6/providers-skills-spec.tsx` (skill-row specimens), `R/fixtures/s6/{index,seed,seed.test}.ts`, tests; behavior specs `SK2-builtin-read-only.spec.ts` (list part), `SK3-enable-applies-at-once.spec.ts`.
- Depends on: S6-T07, S6-T13.
- Refs: `REF/skills-list-editor.html`, `REF/providers-skills-spec.html` skill row states.
- IDs: SK2, SK3, SK1 (page copy).
- Data/IPC: none beyond S6-T07.
- Acceptance: live `skills-list-editor` list region and the skill-row regions of `providers-skills-spec` ≤ 2 %; the S5-T09b status-bar DOM-text check on `skills-list-editor`; unit tests: filters, switch sends one command and the row updates without Save. Standard and UI gates.
- Docs: for S6-T20: `13-ui.md` §3 Skills page; `11-skills.md` §4 (manager is a sidebar page) in this row, as answered.
- Parallel: none.

#### S6-T16 Skill editor: edit, Save skill, Cancel, Delete, Duplicate, New skill (BLOCKED through S6-T07)
- Goal: SK2, SK4: the editor panel ("Edit skill", Yours badge, Name, Description, Used for, Instructions, Delete, Cancel, Save skill). Save skill is explicit; Cancel discards; Delete asks for confirmation (dialog copy is not drawn: built from the reference's words, A-23); built-ins open read-only with Duplicate.
- Files: `R/skills/SkillEditor.tsx` (new), `R/skills/SkillsScreen.tsx`, `R/fixtures/s6/*`, tests; behavior spec `SK4-explicit-save.spec.ts`, SK2 extended (edit part).
- Depends on: S6-T15.
- Refs: `REF/skills-list-editor.html` editor.
- IDs: SK2, SK4, G1.
- Data/IPC: none beyond S6-T07.
- Acceptance: live `skills-list-editor` full screen ≤ 2 % (tab-strip mask); unit tests: no command before Save skill; Cancel restores the saved values; Delete sends nothing before confirm; a built-in shows no Save or Delete and Duplicate creates a Yours copy. Standard and UI gates.
- Docs: none beyond S6-T15.
- Parallel: none.

#### S6-T17 Import a skill (BLOCKED on Q23 and S6-T16)
- Goal: SK5: Import adds skills from a file the user picks, in the format the owner confirms (Q23; proposed default spec 11 §4: a `.zip` with its zip-slip, size, count, symlink and text-only checks; no folder import, because SK5 says "a file"; the zip library chosen through `kine-external-facts` before the row starts). The file comes from the host file picker `dialog.openFile` (`S/host-rpc.ts:52`), is validated by spec 11 §4 and copied into app scope; a name clash is refused with `name_taken`.
- Files: `C/skills/import.ts` (new) + test, `C/commands/skill/import.ts` (new), `S/commands/skill.ts`, `R/skills/SkillsScreen.tsx`, tests; behavior spec `SK5-import-from-file.spec.ts`.
- Depends on: S6-T16; Q23 answered.
- Refs: `REF/skills-list-editor.html` Import button.
- IDs: SK5, G9.
- Data/IPC: one command.
- Acceptance: unit tests: a valid file imports; invalid frontmatter, a reserved name, a clash, an entry outside the target and a non-text file are refused with the spec 11 messages; nothing is written on refusal. Standard and UI gates.
- Docs: `docs/spec/11-skills.md` §4 Import (as answered).
- Parallel: none.

#### S6-T18 Add provider dialog
- Goal: PV7: `REF/providers-add-dialog.html`: "Add provider", "Choose a provider and paste its key. Kine tests it before saving.", Provider `k-sel` (providers from `provider.list` without a key, with their model summary), "<Provider> key", "Only the last 4 characters are ever shown.", Cancel, Test and save (`provider.testAndSave`); any refusal keeps the dialog open with the provider-named reason (S6-T04 outcomes). Opened by Add provider (page header and empty state) and Add key (row).
- Files: `R/providers/AddProviderDialog.tsx` (new), `R/providers/ProvidersScreen.tsx`, `R/fixtures/s6/providers-add-dialog.tsx` (new), `R/fixtures/s6/*`, tests; behavior spec `PV7-add-provider-dialog.spec.ts`.
- Depends on: S6-T14 (`ProvidersScreen.tsx`, file order).
- Refs: `REF/providers-add-dialog.html`.
- IDs: PV7, PV3, G1, M8.
- Data/IPC: none beyond S6-T04.
- Acceptance: live `providers-add-dialog` full screen ≤ 2 % (tab-strip mask); the S5-T09b status-bar DOM-text check on `providers-add-dialog`; unit tests: Test and save sends one command, a refused key is not saved and the dialog stays, Cancel sends nothing, focus moves into the dialog and back (G1). Standard and UI gates.
- Docs: none beyond S6-T04.
- Parallel: S6-T15, S6-T16, S6-T17 only while they are blocked (no shared file); otherwise none (they share `R/fixtures/s6/*`).

#### S6-T19 S6 screens in the visual regression run
- Goal: `pnpm --filter @kine/desktop visual` covers the eleven new screens, static and live, with their tab-strip masks and the status-bar DOM-text checks.
- Files: `apps/desktop/tests/visual/all.sh`, `apps/desktop/tests/visual/README.md` (S6 fixtures, screens and checks).
- Depends on: S4-T22, S6-T18 (and S6-T15 to S6-T17 unless blocked; their screens then print as "blocked (Q20, Q21, Q23)").
- Refs: the eleven screens.
- IDs: none new.
- Data/IPC: none.
- Acceptance: the run exits 0 with every S6 screen ≤ 2 % and every S6 status-bar DOM-text check passing, except the skills screens it prints as blocked. Standard gates.
- Docs: README.
- Parallel: none.

#### S6-T20 S6 spec documents
- Goal: apply, in one docs commit after S5, every `docs/spec/*` change the S6 rows (and S5-T09b) recorded in their verification files (rule 9), so no early S6 row edits a spec file that open rows edit.
- Files: `docs/spec/03-api-contract.md`, `05-provider-layer.md`, `06-model-manifests.md`, `07-generation-tracker.md`, `08-llm-backends.md`, `09-offline-errors.md` (the `:66` banner row and C-7; the only S6 edit of this file), `10-storage-media.md`, `13-ui.md` (§1–§3 setup, Providers, Skills, banners, status bar), `16-studio.md`.
- Depends on: S5 done, S6-T18 (and S6-T09, S6-T15 to S6-T17 unless blocked; their lines then wait for the row).
- Refs: the S6 verification files.
- IDs: O1–O8, PV1–PV7, SK1–SK5 (docs).
- Data/IPC: none.
- Acceptance: every recorded doc line applied; a grep list in the commit body shows each old statement is gone (for example the Models step in `13-ui.md` §2, "Open key settings" in `09-offline-errors.md`). Standard gates (docs only).
- Docs: as listed.
- Parallel: none.

S6 exit: as stated at the top of S6.

### S7 Polish

Runs after S6 (Build amendment 6: polish was S6; its rows are renumbered S7-T01 to S7-T05 and now cover the eleven S6 screens too).

#### S7-T01 Light theme
- Depends on: S6 done (all S7 rows).
- Goal: G7 and accessibility contrast in the light theme. No light reference PNGs exist, so this is a token-level and screenshot-review check.
- Files: `apps/desktop/tests/visual/contrast.mjs` (new; reads `H/design/tokens/tokens.json` light values for the text/surface pairs named in `accessibility.md`), fixes in renderer files that hard-code a theme assumption.
- IDs: G7.
- Acceptance: every screen shot with `shot.mjs … light`, reviewed and listed in the verification file; contrast script passes (4.5:1 text, 3:1 marks); G7 spec. Build amendment 6: "every screen" includes the eleven S6 screens (setup A1 to A5, Providers list, empty and add dialog, Skills, both spec sheets), and the contrast pairs include the `k-setup__status--*`, `k-step--current` and `k-step--done` colour pairs from `bundle.css:319-344`. Standard gates.

#### S7-T02 Accessibility and copy audit
- Goal: G5 focus ring on every focusable element of every live screen; icon-only buttons have `aria-label`; G9 failure copy names provider, reason, next step; G10 tooltips carry nothing unique.
- Files: affected components; behavior specs `G9-failure-copy.spec.ts`, `G10-tooltips-redundant.spec.ts`, G5 extended to live canvas and Home, and (Build amendment 6) to the setup, Providers and Skills screens: the stepper marks the current step for assistive tech, every `k-setup` state reads as a word (O row states, PV1), the key field and switches have labels, the remove-key, add-provider and delete-skill dialogs follow G1, and the provider-named failure copy (O5, PV3, PV7) is in the G9 audit.
- IDs: G5, G9, G10, G1.
- Acceptance: specs pass; audit list in the verification file. Standard and UI gates (no diff may rise above 2 %).

#### S7-T03 Motion audit
- Goal: M1–M8 hold on the live app: M2/M4/M6/M7 specs re-run live; new `M3-allowed-animations.spec.ts` (only `k-slide`, `k-spin`, color/background, switch thumb; menu and tooltip fade are allowed, not required, and are not added); new `M5-reduced-motion.spec.ts`; M8 live. M1 chip case stays `test.fail` until the owner rules on R7 (§8).
- IDs: M1, M2, M3, M4, M5, M6, M7, M8.
- Acceptance: specs pass; "live" here means fixture specs on the live-seeded screens (§3 e2e-skip rule 1); `lint-motion.mjs` clean. Build amendment 6: `behavior-and-motion.md` §5b applies M1 to M8 to the S6 screens; the audit adds setup step changes (instant, no slide or fade, O7), the Providers and Skills switches (thumb only), and the S6 dialogs and detail panels (instant, M8). Standard gates.

#### S7-T04 Performance
- Goal: C1 at 10 % zoom without the slowdown (MIGRATION.md:182-189), C7 shadows below 40 % (only with a solution inside the token/class rules; otherwise reported, R7), root-canvas budget with every Shots strip (ANALYSIS R10): `onlyRenderVisibleElements` on the root canvas, 13 §10 budgets moved to the root canvas in `apps/desktop/e2e/perf/canvas.perf.spec.ts`.
- IDs: C1, C7, W9, M4, H9.
- Acceptance: e2e skipped (§3): `e2e/perf/canvas.perf.spec.ts` is not moved, edited or run. Instead: a renderer unit test that the root canvas passes `onlyRenderVisibleElements`; C1 and C7 fixture specs pass (`C7-live-lod-script-scenes.fixture.spec.ts` included). The 13 §10 frame-time budgets on the seeded 64-scene project (`apps/desktop/e2e/perf/seed.ts`) are not covered (§9). Standard gates.

#### S7-T05 Full regression
- Goal: prove nothing regressed against S1.
- Acceptance: `pnpm verify`; `pnpm --filter @kine/desktop visual` (all ≤ 2 %); every fixture behavior spec (count ≥ the S2-T10d fixture-only baseline + new); every headless replacement named in the verification files; G6 in the run, and G8 by `apps/desktop/src/main/window-state.test.ts` (`G8-window-min-and-bounds.spec.ts` launches Electron). e2e and app-launching specs are not run (owner rule: e2e skipped): the verifier lists them as "not run (owner rule: e2e skipped)" and copies §9 "Not covered (owner rule: e2e skipped)" into the report for the owner; results recorded in `docs/redesign/verification/S7.md` by the verifier. No code change unless a regression is found, then a new task.
- IDs: G6, G8, and every ID as regression, including O1–O8, PV1–PV7 and SK1–SK5 (Build amendment 6; the S6 screens are in `pnpm visual` from S6-T19).

## 5. Test strategy

- **Fixtures.** Static fixtures (`R/fixtures/*`) stay the visual target. S1-T03 adds the live-seeded mode so the same reference PNGs check the live components. New fixture entries: `ui-toast` (S1-T02); new live seeds (review 2 of Build amendment 3, MAJOR 2): the `scene-review` seed opens the panel through the existing `LiveSeed.selection` (S2-T11a, review 3 MINOR 1), `scene-approve-confirm` and `scene-approved` (S2-T11b), `canvas-node-spec` with the six sheet-section nodes (S2-T17); seeds gain an idea node (S4-T14), Film/Editor (S4-T13), studio history (S5-T11a), empty studio (S5-T15). Region boxes are measured from the reference HTML (S1-T04), and live node boxes from the live DOM (S2-T10c), never typed. Each canvas screen's live opening view and its reference pane and over-pane boxes come from `regions/<screen>.view.txt`, measured from the reference DOM (S2-T10e, §3 rule 7). Part regions and the live-only `count` and `u29` masks are measured from the reference DOM too (`regions/<screen>.txt`, `regions/<screen>.livemasks.txt`, S2-T10f, §3 rule 8). On live runs the reference's placeholder thumbnails and posters are served as the seeded media (`LiveSeed.media`, S2-T11a, S2-T15; Build amendment 5).
- **Behavior tests per ID.** One spec file per ID (existing 54 kept), plus `<ID>-<slug>.fixture.spec.ts` live-seeded ports where the ID's file launches Electron or runs on a static fixture (§3 e2e-skip rule 1): C7 live, G6 live and M8 live (S2-T10d, which also splits the mixed G6 and M8 files), C3 selection edge (S2-T18), C1 and C4 (S2-T19), and the R1/M8/R3/R4/R6/G1 live checks below. The default run leaves the eight app-launching files out (S2-T10d). New specs, by task: G3 (S1-T02); G6 active tab (S2-T10b); R1, M8 live (S2-T11a); R3/R4/R6/G1 live (S2-T11b); R5, C5, W20 (S2-T14); W24, C13 (S2-T15; H14 on canvas is a unit test plus `shot-card.spec.ts`, because `H14-unknown-card.spec.ts` is Home's file, moved to live in S5-T12); W13, G2 menu (S2-T17); C1/C4 live (S2-T19); R7 (S4-T02, S4-T04); R2 live (S4-T06); C11 waits (S4-T08); W24 approved (S4-T09); W21 (S4-T10); W7, W27 (S4-T13); W5 (S4-T14); C8 live (S4-T15); C9 live (S4-T16); C2, G10 (S4-T17); C10 (S4-T18); C6 (S4-T19); C12, G1 overlay (S4-T20); W6 (S4-T21, blocked); H12 live (S5-T11a); H1/H3 live, H7 (S5-T11b); H5/H6 live, H4 (S5-T11c); H8, H11/H13/H14/H15 live (S5-T12); H10 Home (S5-T13); H2 (S5-T14); H16 live (S5-T15); H9 (S5-T10); G4 live (S5-T09); G9, G10, G5 live (S7-T02); M3, M5 (S7-T03).
- **Unit tests.** Core logic test-first (TDD rule for `packages/core` and `packages/schema`): every new command, query, LLM step (with `tooling/fake-claude` scenarios `ok`, `invalid`, plus `crash`/`hang` where the runner is involved), the migration runner change (S2-T05a) and each migration (S2-T05, S5-T02), whose tests seed every child table of a rebuilt table and end with `PRAGMA foreign_key_check`.
- **e2e.** Reworked in the task that changes the flow: `style-node` → `style-data` (S2-T02); `shots`, `shot-card`, `thin-path` (S2-T04b, approval step in S2-T12, the split's card and fake-claude `scene.splitShots` `.ndjson` fixtures in S2-T13, button name in S2-T14, card restyle with test ids kept in S2-T15); `sheet-node` also in S2-T15 (run unchanged) and S2-T17 (new node). `pnpm verify` does not run e2e (`package.json:6`). Under the owner rule (§3 e2e-skip) none of these reworks is done: no e2e spec is run, written or extended for the rest of the run, a spec is edited only where typecheck or a task's grep needs it, its assertions are carried by the headless checks the task names, and what no check can carry is in §9 "Not covered". The planned reworks were: `scenes` (S2-T11a, S2-T11b); `thin-path` extended (S4-T10); `sheet-node` (S2-T06, S4-T01); `studio` new (S5-T21).
- **Baseline protection.** S1-T01 records e2e and every static diff; each task's verifier re-runs the standard gates and its named diffs; slice verifiers run all diffs, every fixture behavior spec and the named headless replacements (e2e and app-launching specs not run, §3 e2e-skip rule); from S4-T22 on, `pnpm visual` runs in every UI task's verification. The baseline lint warning is the only allowed warning. Unit counts may only grow, except where a task replaces a removed feature's tests in the same commit and lists them.
- **S6 (Build amendment 6).** S6 fixtures live in their own modules (`R/fixtures/s6/*`, S6 rule 5): static views of the eleven variant-A screens, one seed file validated by its own test, and a stub that answers the S6 queries and commands. Regions and parts of the new screens are measured from the reference DOM (S6-T03), with tab-strip masks on the four screens that draw project tabs. New behavior specs, one per ID, as fixture specs on `&source=live`: O1, O3, O7, O8 (S6-T10); O2, O4 (S6-T11); O5 (S6-T12); PV1 (S6-T13); PV2, PV3, PV4, PV5, PV6, O6, and the O3 banner (S6-T14); SK2, SK3 (S6-T15); SK4 (S6-T16); SK5 (S6-T17); PV7 (S6-T18). SK1 is a core test with fake claude (S6-T09). Status-bar items are checked as DOM text on the live screens (S5-T09b, review M2). Under the session's owner rules each spec is written so it typechecks and is reported as its rule says; every assertion also has the unit test named in its row. Core tests (TDD): key test registry and Test and save (no key in any output), per-provider pause and Resume with a fake provider and clock, model switches, skill store and import on temp dirs, the writable-folder probe.

## 6. Migration

- **Required** (ANALYSIS §2): real data exists (one project, schema v2, a locked script, no scenes, shots or cards; app.db with one project row).
- **Rebuild mechanism (S2-T05a, before any rebuild).** `openSqlite` sets `foreign_keys = ON` (`C/db/sqlite.ts:11`) and drizzle runs all pending migrations in one transaction (`dialect.js:657`), where `PRAGMA foreign_keys` is a no-op. A rebuild's `DROP TABLE` would then fail on `no action` children or silently cascade-delete `cascade` children. `runMigrations` therefore turns foreign keys off outside the transaction, runs `migrate()`, runs `PRAGMA foreign_key_check` and restores the pragma. Because drizzle has already committed when the check runs, any violation makes the runner restore the file itself before throwing: it closes the handle, copies `<file>.bak-v<from>` back and removes `-wal`/`-shm` (`from > 0`), or removes the new empty file (`from = 0`, no user data). So a damaged file is never left at the new version for the next open to accept (review 2 M1). Only two tables are ever rebuilt: `node` (0002) and `card` (0003); `scene` is never rebuilt.
- **`0002` (S2-T05)**, project.db v2 → v3: rebuild `node` (new type CHECK including `studio`), re-point cards, drop sub-canvas and Style node rows, move default positions to W8; `ADD COLUMN` for `scene.script_version_id` (nullable FK, set by code on every new scene, backfilled from the locked or approved version, else `NULL`), `scene.text`, `scene_subject.look_id`; backfill `scene.approved_at` for scenes that have a Shots node and freeze their `scene_subject.look_id` by rule A-6 (list-approved scenes without one stay not approved, Q14); those scenes become fully locked once S2-T09's guards land. `autopilot_json` and node `paused` kept.
- **`0003` (S5-T02)**, project.db v3 → v4: `studio_submission`, `take.favorite` (`ADD COLUMN`), `card.kind` adds `studio` (`card` rebuild, every project). **app `0001`** (app.db v1 → v2; `0000` is already applied): `projects.kind` (`ADD COLUMN`), backup `app.db.bak-v1`.
- **`0004` (S4-T21, only if Q3 = new script version)**: current-version rule replacing the one-approved index.
- Each migration: generated with the repo's drizzle-kit script, data steps added by hand, a test from the previous version through the production open path (`openProjectDb` / `openAppDb`, which pass `backup` to the real `runMigrations` and write `schema_version`) with one seeded row in every table that references a rebuilt or altered table (row counts and ids preserved, `PRAGMA foreign_key_check` empty), a test on a temp copy of the owner's real database when it exists (never committed), and the migrator's automatic `project.db.bak-v<N>` backup (`C/db/migrate.ts`).
- **Owner gates**: the orchestrator asks the owner before S2-T05 and S5-T02 land, because opening the app afterwards rewrites the real files (with backups). Builders and verifiers only ever use throwaway `KINE_USER_DATA` directories and temp copies.
- **S6 (Build amendment 6): no migration.** New state is app `settings` rows (`models.disabled`, `skills.disabled`; key-value with zod defaults, `C/app/settings.ts:21-35`, each with a test that an absent row parses to its default), skill files under `<userData>/skills/`, and attempts paused with `pause_reason='provider_paused'`, which the `attempt` CHECK already allows (`migrations/project/0000_wide_violations.sql:46`). The `skill_version` table (spec 11 §3) is not created (Q20 default).

## 7. Risks and rollback

| Slice | Risks | Mitigation | Rollback |
|---|---|---|---|
| S1 | Live-seeded mode drifts from the real store shape | Seeds validated by the snapshot zod schema (S1-T03 test) | `git revert` the task commit; nothing else depends on S1 except diffs |
| S2 | Migration corrupts the one real project (ANALYSIS R1), or a table rebuild cascades or fails on foreign keys (review 1 B1), or a failed check leaves a damaged file that the next open accepts (review 2 M1) | S2-T05a runner (foreign keys off around `migrate()`, `foreign_key_check` after, automatic restore from `bak-v<from>` on any violation); only `node` rebuilt; every child table seeded in the test; tested on seeded v2 db and a temp copy; owner gate | A failed check restores the file automatically (no user step). For a migration that passed but is later found wrong: revert the code commit and restore `project.db.bak-v2` by hand (no UI exists for it; the orchestrator does it for the owner); a database already at v3 opens read-only in an older build, so restore before running a reverted build |
| S2 | `look.lock` from parked 2.08 built for the old workflow (R2) | Cherry-pick lock files only; usage rule covers scene looks | Revert S2-T06; UI goes back to today's failing call (known baseline) |
| S2 | Removing the sub-canvas breaks e2e and unit tests at once (R5) | Split in S2-T04a/b/c/d/e so each commit is green; tests replaced in the same commit with the replaced assertions listed | Revert S2-T04e, S2-T04d, S2-T04c, S2-T04b, S2-T04a in that order (before S2-T05 only; after `0002` the sub-canvas rows no longer exist, so revert S2-T05 first and restore the backup) |
| S2 | Users lose controls that had no design: scene inline edit/delete/reorder, Style editor, shot editor, sheet fields form (U24, U25) | Listed in §8 for the owner; engine commands kept so restoring a UI later needs no data change | Revert the UI task only |
| S2 | New Claude steps (split) have no prior schema (R8); the split changes what the e2e flows see (review 2 M2) | Closed schemas, fake-claude fixtures (`scene.splitShots/ok` with one shot, `aliases.json` for `extract-5`), failure → node failed + Retry; S2-T13 updates and runs the three e2e specs | Revert S2-T13: `scene.generateVideos` goes back to creating the node `ready` with no work (S2-T12). A Shots node left in `preparing` does not stay Preparing: on the next open the `interrupt-stale-nodes` hook turns it `interrupted` (`C/project/hooks/interrupt-stale-nodes.ts:9-16`), and `node.retry` then refuses it, because the reverted build has no `shots` starter ("a shots node has no work to retry", `C/commands/node/retry.ts:28-29`). Cards the split already wrote are kept. It matters only for test projects: the owner's one real project has no scenes (LEDGER baseline), so no real Shots node exists. For any such node the orchestrator resets it by hand (`UPDATE node SET state = 'ready', state_reason_json = NULL WHERE type = 'shots' AND state = 'interrupted'` on that project's `project.db`, app closed), which matches what S2-T12 creates |
| S3 | Docs drift from code shipped in S2 | Docs tasks quote the merged code; S3-T10 grep table | Revert per doc commit |
| S4 | Root canvas performance with every strip (R10) | LOD, `onlyRenderVisibleElements`, perf spec in S7-T04 (moved earlier if S4 verifier measures a regression) | Revert the offending UI task |
| S4 | Chaining/approval semantics are assumptions (A-7, A-8, A-16) | Tagged A, listed for the owner; isolated commands; a waiting card cannot be queued, so no approval ever submits (W21) | Revert S4-T08/S4-T11 |
| S5 | External provider facts (R9) | Research-gated tasks, UNVERIFIED + contract tests, BytePlus first | Each adapter is its own commit; revert it |
| S5 | app.db and studio library migrations touch real files; `card` rebuild runs on every project | Same as S2 migration (S2-T05a runner, child tables seeded); owner gate | Restore `app.db.bak-v1` / `project.db.bak-v3` / library backups |
| S7 | Light theme has no reference PNG | Contrast script plus reviewed screenshots; no invented values | Revert fixes |
| All | Owner rule (LEDGER 2026-11-29, "skip e2e and build the product faster"): e2e and app-launching behavior specs are not run, written or extended for the rest of the run, with no deferred batch. A regression only a running app shows can land unseen, and the e2e suite drifts from the new UI (for example the "Create videos" button name) | Headless replacements per assertion (§3 e2e-skip rule): renderer and main-process unit tests, core tests through the engine (restart as reopen), fixture specs on `&source=live`; code review and per-task and slice verification kept; §9 "Not covered" lists the rest for the final report | Revert the task whose change a later finding traces to; the unrun specs stay in the repo for the owner to re-enable |
| S6 | A provider key leaks through a result, event or log; a provider fact is invented for a provider without research; skills built on a format the owner later changes | Rule 2 tests with a sentinel key on every key path; providers listed only with a registered, sourced key test (rule 1); skills rows blocked until Q20, Q21, Q23, Q28 and Q29 are answered (S6 rule 8) | Each row is its own commit; revert it. Settings rows left by a reverted row are ignored by the older schema's defaults; skill files stay on disk |
| All | Parallel tasks colliding (R11) | Parallel only where marked and file sets are disjoint; schema tasks always alone | Orchestrator merges in dependency order; revert the later merge |

## 8. Unspecified and assumptions

Safe default everywhere: leave today's behavior unchanged and build nothing new. "Limits" names the task whose acceptance is reduced.

### 8.1 Unspecified (owner decision needed)

| # | Item | Safe default in this plan | Limits |
|---|---|---|---|
| U1 | Scene autopilot | Not built; docs say "nothing generates automatically" (W21 is stated, so docs are not Unspecified) | none |
| U2/Q1 | Keyframe cards; "Start and end frame are optional before generating" (node-spec note) | `CARD_KINDS` unchanged, no UI | S2-T15 |
| U3 | Last frame as next start; stale-chain warning | Not built; chain created by the split (A-7) | S4-T08 |
| U4 | Generation form on canvas cards | Not built; inspector shows values read-only except Approve take and Finalize | S4-T12 |
| U5 | Reject with reasons, Compare, Re-roll, un-approve take | Rendered as drawn, inert | S4-T12 |
| U6 | Several takes per generation | Not built | — |
| U7 | Draft expiry warning | Not built | S4-T11 |
| U8 | Claude draft review, pre-flight Check | Not built | — |
| U9 | Rule pre-flight messages on cards | Not built | — |
| U10/Q7 | Panel crop editor (`task/02/2.09`) | Branch not merged; column kept | — |
| U11 | Derived look, re-render | Not built (2.08 derived part not taken) | S2-T06 |
| U12 | Real-actor verification states | Existing identity flow restyled only | S2-T17 |
| U13 | Voice upload/record, compare, dialogue lines | "Voice reference · m:ss" line shown when data exists; no upload | S2-T17 |
| U14 | Import media as take or reference | Not built | — |
| U15 | Export dialog, export engine, storage tool | Film footer buttons inert | S4-T13 |
| U16 | Skill pickers | Skills shown read-only in the sheet panel | S4-T04 |
| U17 | film.md update, lessons | Not built | — |
| U18 | Spend log | Not built | — |
| U19 | Resume buttons | Engine resume unchanged; no button | — |
| U20 | Idea input form | No Idea creation; Idea renders only if present; Edit/Regenerate inert | S4-T14 |
| U21 | Deprecated-model flag | Not built | — |
| U22 | Kling elements form | Not built | S5-T17 |
| U23 | Add, edit, delete sheet nodes by hand; toolbar "Add node" / N | Inert, N unbound | S2-T19, S4-T17 |
| U24 | Manual scene edit, delete, reorder; manual shot editor | UI removed from the nodes (the design rows replace it); engine commands kept | S2-T04b, S2-T11a |
| U25/Q2 | Style data editing | Data and commands kept; film look shown read-only in the panel; no editor | S2-T02 |
| U26 | Assets tab, List view, Share | Rendered as drawn, inert | S2-T10, S4-T15 |
| U27/Q3 | Duplicate as new version: new script version or new project | S4-T21 BLOCKED; button not rendered | S2-T16, S4-T22 |
| U28 | Script node "Open": what it opens. `REF/canvas-full-pipeline.html:19` draws an inert Open and `canvas-nodes.md:23` only names it. No source defines a read-only script view, and the only existing one is the node's own whole-text preview (Build amendment 3, S2-T16 verifier ruling 1) | Open is rendered as drawn and does nothing (no command, no toggle) | S2-T16 |
| U29 | Scene name (Build amendment 5; LEDGER 2026-11-29, S2-T08). W16 (`workflow-requirements.md:34`) and `canvas-nodes.md:27, :65` say a Scenes row shows the slugline. Every reference with a Scenes node draws a name as the row title ("Night crossing"). The scene panel heads the scene "S05 · Night crossing", with the slugline "EXT. OPEN WATER - NIGHT" separately in its Scene section (`REF/scene-review.html`), and the approve dialog asks "Approve S05 · Night crossing?" (`REF/scene-approve-confirm.html`). The `scene` table has no name column, and no source says where a name comes from (extraction, Claude, or the user) or whether it can be edited | The slugline stands in for the name, as built: `scene.detail` returns `name` = slugline (S2-T08). The row title, the panel heading and the dialog title show the slugline. No column, no migration, no name editing. Gates (§3 rule 8): the selected row's title box carries a live-only `u29` mask. `detail-head.0` and `dialog-part.0`, which wrap under this default, are recorded, and their strings are unit-tested. S4-T22 prints them as exceptions. While this is open, S4-T22 gates the scene screens' full screens with the `k-detail.0` (and `k-dialog.0`) box masked (review of Build amendment 5, M1). The task that builds the owner's answer removes the mask and gates those parts and the full screens | S2-T08, S2-T11a, S2-T11b, S2-T14, S4-T06, S4-T22 |
| U30 | Edits that reach an approved scene (LEDGER 2026-11-29, S2-T09 attempt 1; moved here by the review of Build amendment 5, MINOR 7). Should `subject.delete`, `subject.update` and `scene.styleOverride` be refused when the subject or scene belongs to an approved scene? No source says so | Not guarded, as built by S2-T09: only the scene's own edits are refused after approval | S2-T09 |
| U31 | Scenes node with many scenes (Build amendment 5). Every reference with a Scenes node draws six rows, then a muted row "58 more scenes" and the footer "64 scenes · 1 of 64 all approved" (`REF/canvas-full-pipeline.html`, `canvas-app-view.html`, `scene-*.html`). All five also draw the ghost row "S04 to S64 · 61 more scenes. Shots nodes appear when you press Generate videos." (`.k-ghost`). W16 and `canvas-nodes.md:27` say "a row per scene". No source says how many rows show before the "N more" row, whether that row can be pressed or expands, or whether the list scrolls | One row per scene (W16), as built. No row cap and no "N more" row. The footer count is computed from the project's scenes, and the ghost row is not built (its measured box is a live-only `u31` mask). Gates (§3 rule 8): `scenes-row.6` is `not rendered` and not gated, and the footer count carries a live-only `count` mask (the live string is unit-tested). Size checks subtract the missing row, so `canvas-app-view`'s hidden Scenes line is not a `framing mismatch`. S4-T22 prints the row while this is open, and the task that builds the owner's answer gates it | S2-T11a, S2-T11b, S2-T14, S2-T18, S4-T22 |
| Q4 | Draft for models without native draft | Draft only where the manifest declares it; others show Final (DL-56) | S4-T10 |
| Q5 | Node `paused` state | Kept in engine and schema; rendered as today | S2-T05 |
| Q6 | Refine default and memory | DL-42 (on, remembered) until amended | S5-T05 |
| Q8 | OPEN-1 four prop angles; OPEN-2 no unapprove | Four angles; no unapprove | S4-T03, S2-T09 |
| Q9 | ⌘Enter send; Home card menu; Home card click / studio overlay | Send by button only; no menu; click does nothing new | S5-T11b |
| Q10 (R7) | `.k-chip` hover transition and the low-detail no-shadow class are missing from the read-only `bundle.css` | M1 chip case stays `test.fail`; C7 shadow stays; nothing overrides a `k-*` class | S7-T03, S7-T04 |
| Q11 | Click on a video card: overlay (C12) or select + inspector (`canvas-app-view.html` shows a selected card with the inspector) | Click opens the overlay (C12, as today); the inspector follows selection made by marquee or keyboard focus | S4-T12, S4-T20 |
| Q12 | Approved node badge: "Approved" (pipeline artboard, Script and Scenes headers) vs "Locked" (node-spec state table, W4) | Each node shows the badge its reference artboard draws (Script and Scenes "Approved"); no other change | S2-T16, S2-T11a |
| Q13 | Toast duration: Toast.md 6 s vs B&M §6 Unspecified | 6 s | S1-T02 |
| Q14 | Scenes approved only by the old list approval and without a Shots node: approve them per scene in `0002`, or leave them "Not approved" | Left "Not approved" and editable (as today until a Shots node exists); scenes with a Shots node are backfilled approved, their looks frozen (A-6), and they become fully locked from S2-T09 on (today only their duration is locked). The owner's real project has no scenes | S2-T05 |
| Q15 | W23/C11 "with a lock" vs the references (clock "Waiting" badge and a link glyph, no lock; `H/MIGRATION.md:199`) | Reference wins (DL-49 order): no lock glyph (A-16) | S4-T08 |
| Q16 | Glyphs with no SCREEN-MAP key. In the references (`H/MIGRATION.md:131, 165, 175-176, 221`): mouse-pointer, hand, square-plus, corners (fit), minus (toolbar and zoom, S2-T19); map-pin, package, shield-check (sheet nodes, S2-T17); paperclip, scissors (Film and Video editor nodes and outline rows, S4-T13, S4-T15); arrow-down, pencil, lock-open (old Scenes and Sheet controls). In the code (`H/MIGRATION.md:48`): `Clapperboard`, `Pencil`, `Palette`, `Users`, `Terminal`, `ShieldCheck`, `Save`, `RotateCcw`, `Network`, `LockOpen`, `Inbox`, `House`, `ArrowLeft`, `ArrowDown`, `FolderOpen`, `Loader` (map says `Loader2`) | Not rendered (no icon, no substitute), as today (`H/MIGRATION.md:221`); icon-only buttons keep their `aria-label`; the region gate masks only these glyph boxes (§3). If the owner adds keys, a later task renders them and removes the masks | S2-T17, S2-T19, S2-T20, S4-T13, S4-T15 |
| Q18 | Unknown canvas card: H14 "Retry first checks status; never resubmit blindly" (`states-and-feedback.md:11`, `canvas-nodes.md:36`). `REF/canvas-node-spec.html` draws one retry glyph on the unknown card (the failed card's refresh glyph) and its caption says "Check status before retrying", but no status check exists for a canvas attempt (an unknown submit has no confirmed provider job id; `C/tracker/recover.ts:4`; `attempt.confirmUnknown` offers only `match`, `resubmit`, `abandon`) | The drawn glyph renders as a `k-iconbtn` labelled "Resubmit" (existing string), the card's only control; it opens today's DL-29 inline confirm ("This may charge twice", Confirm, Abandon, Cancel); only Confirm resubmits; `match` stays engine-only; no status check on canvas cards and no control labelled "Retry" on the unknown card; no region mask. If the owner wants check-first on canvas, a later task reuses whatever status mechanism S5-T07 builds for Home and relabels the glyph | S2-T15 |
| Q19 | Several open projects at once. `H/design/docs/app-shell.md:5` ("Each open project is a tab"), G6 ("every project is a closable tab") and every reference title bar (two project tabs, "Card Film" and "The Last Ferry") show more than one open project; the app opens one project at a time (store `ui.projectId`; ANALYSIS §1.1 row 3; A3 G6 partial; Q-1-89). Nothing designs how two open projects share the engine, the canvas state or the scene panel | One project at a time, as today; the live title bar shows Home and the open project; live-seeded diffs mask each screen's measured tab-strip box (`regions/<screen>.masks.txt`, S2-T10b; expected `410,0,340,44` on the canvas and scene screens, `450,0,340,44` on Home) (§3) | S2-T10, S2-T10b, S2-T11a, S2-T11b, S4-T06, S4-T22, S5-T11c, S5-T15, S7-T05 |
| Q17 | Toast.md: "also fires as an OS notification when the window is in the background" | Not built (needs a main-process notification and a rule for which results notify; neither is designed) | S1-T02 |
| — | C12 overlay layout | Today's structure, `k-takes` strip only | S4-T20 |
| — | C10 Delete with confirmation (deletable nodes, dialog copy) | Not bound | S4-T18 |
| — | ⌘K command palette | Not bound | S4-T17 |
| — | Toolbar undo/redo (no engine undo exists) | Inert | S2-T19 |
| — | Sheet fields form placement | Not mounted on the node | S2-T17 |
| — | Manage providers destination | Today's behavior | S5-T11b |
| — | Home: per-filter empty states, More options menu, Use as input, provider status passthrough, Cancelled/Lost cards, reference wheel scroll and reorder, pagination thresholds, model search, undo for favorite/remove | Not built | S5-T11a–c, S5-T12, S5-T15 |
| — | UIs for `look.rerender`, `shot.setLook`, `shot.preflight` | Declared commands stay unregistered | — |
| — | Editor keys (J K L, I O, S) | Not built (W7) | — |
| Q20 | Skill format and storage (Build amendment 6; review M1). `providers-and-skills.md` and `REF/providers-skills-spec.html` list "whether Kine skills are Claude Code skills or a Kine-only format" as Unspecified ("Do not invent them"). Spec 11 §1–§3 answers it with Agent Skills `SKILL.md` folders read by Kine (not loaded as Claude Code skills), app and project scope, `.history` versions with an app.db `skill_version` index, and `skill_use` provenance; no reference draws a scope choice or history | Proposed (spec 11): `SKILL.md` folders in app scope only; `.history` copies on save; no `skill_version` table (no migration) and no `skill_use` (spec PLAN B.00, 7.04). S6-T07 and everything after it in the skills chain is BLOCKED until answered | S6-T07, S6-T09, S6-T15, S6-T16, S6-T17 |
| Q21 | "Used for" (Prompt rewrite, Sheet prompts, `REF/skills-list-editor.html`) against spec 11 `metadata.applies-to` (script, scenes, shots, image, video); enable switch (SK3) has no field in spec 11 | Proposed: new metadata key `kine-used-for` with `prompt-rewrite` and `sheet-prompts`; `applies-to` kept when present and not shown; enable state in the app setting `skills.disabled` | S6-T07, S6-T09, S6-T15 |
| Q22 | Built-in skills: the reference shows three built-ins ("Cinematic shot prompts", "Character sheet layout", "Prop sheet angles"), spec 11 §6 names five other starter skills (copied and editable), and no source has the text of any of them; SK2 makes built-ins read-only | None ship until the owner supplies names and text; the read-only and Duplicate rules are built and tested on test skills; the Built-in filter is empty in the app (the live fixture seeds the reference rows) | S6-T07, S6-T15 |
| Q23 | Skill import file format ("The file format is not defined yet", `REF/providers-skills-spec.html`; review M1) | Proposed (spec 11 §4): a `.zip` file with spec 11 §4's checks; no folder import, because SK5 says "a file". S6-T17 is BLOCKED until answered | S6-T17 |
| Q24 | Provider list. The handoff draws BytePlus, Kling, MiniMax, Higgsfield (`REF/providers-empty.html` "Available: …"); spec 05 and `MANIFEST_PROVIDERS` (`S/manifest.ts:76`) have BytePlus, Kling, MiniMax, OpenAI, Google and no Higgsfield; no research exists for Higgsfield | The list shows providers with a registered, sourced key test (S6 rule 1): BytePlus now, the S5-T17 to S5-T20 providers as they land; Higgsfield is not listed and gets no adapter | S6-T04, S6-T13, S6-T18 |
| Q25 | Settings tab and its Setup checklist. O1 and the setup copy say setup reopens from "Settings, under Setup checklist" and `app-shell.md:11` describes a Settings tab, but no reference draws Settings or a sidebar entry for it (the S6 references' sidebars end at the project list) | Not built. Setup reopens only from the "Finish setup" banner link after Skip for now (O3). The setup copy is kept as drawn | S6-T10, S6-T14 |
| Q26 | Setup after Skip for now on the next launch; what Skip does to features that need Claude Code (`onboarding-setup.md` Unspecified) | Today's rule: setup shows on every launch until Open Kine (`onboarding.completedAt`, `R/store/app-snapshot.ts:8-9`); features that need Claude Code behave as today when it is missing (nodes pause, spec 09) | S6-T10, S6-T14 |
| Q27 | What Remove key does to running generations (`providers-and-skills.md` Unspecified) | Engine unchanged: `provider.removeKey` deletes the credential row only (`C/commands/provider/remove-key.ts:9-12`) | S6-T14 |
| U32 | Default model per type, and the removed Models step. The handoff flow has no Models step and lists "a default model per type" as Unspecified; spec 13 §2 step 4 sets defaults in setup | Models step removed with the flow (C-1); stored `settings.defaults` kept and still used (A-15); no UI changes them | S6-T10 |
| U33 | Minimum free disk space (`onboarding-setup.md` Unspecified) | Spec 13 §2 step 5 answers it: warn under 50 GB, shown as a Needed (warning) row; a full disk stays the spec 09 rule | S6-T12 |
| U34 | Per-provider concurrency limits and account tier on the Providers page (spec 13 §3 Settings lists them; not drawn) | Not shown; tracker limits unchanged | S6-T14 |
| U35 | BytePlus asset-library keys (Access Key, Secret Key; DL-05) are drawn in neither setup nor the Providers page | Kept under the BytePlus setup row behind the `characters` dev flag, as today (`R/onboarding/BytePlusAssetLibrary.tsx:183-186`); not on the Providers page | S6-T12 |
| U36 | Claude Code not installed or outdated: row copy not drawn (A2 draws installed and signed out only) | Today's `CliStep` strings in a Fail row with Check again; the "Open terminal" button is not drawn and not rendered (`llm.openLogin` stays engine-side) | S6-T11 |
| U37 | Skill scopes beyond Prompt rewrite and Sheet prompts; per-project skills and sharing | Two scopes only; app scope only; no sharing (the order is Q28) | S6-T07, S6-T09 |
| U38 | Relative times beyond "Tested just now" / "Just now" | "Just now" under a minute; otherwise the time format the History cards use (S5-T12) | S6-T12, S6-T14 |
| U39 | Spend (PV5): no adapter reports spend, and no research says which providers can | This month is hidden when `spend` is null (always, today); no estimate | S6-T04, S6-T14 |
| U40 | "N generations running" in the status bar: which attempts count (states, open projects only or all, studio library), and what shows at zero; how often free disk space refreshes (Build amendment 6) | Attempts in `submitting`, `generating` or `downloading` across the open project and the studio library; "0 generations running" at zero; disk read on mount and when `projectsRoot` changes. Live runs seed the drawn values and check the text (S5-T09b; review M2: no mask) | S5-T09b, S6-T04 |
| Q28 | Order when several skills apply (Unspecified in `providers-and-skills.md`; review M1). Spec 11 §5 says skills apply "in list order (user can reorder)"; no reorder control is drawn | Proposed (spec 11 §5): the order `skill.list` returns; no reorder UI. S6-T09 is BLOCKED until answered | S6-T07, S6-T09 |
| Q29 | Which step "Rewrite with Claude" (SK1) means (review minor 3). Spec 11 §5 defines `prompt.rewriteWithSkills` for the image and video generation forms, which the design does not draw (U4); Home has "Refine with Claude" (`studio.refinePrompt`, S5-T05); the canvas has "Edit with Claude" (S4-T05) | Proposed: `studio.refinePrompt`. S6-T09 is BLOCKED until answered | S6-T09 |
| Q30 | `REF/setup-spec.html`: "Copy for keys and storage mechanism needs product confirmation" (review minor 7) | The Welcome and key copy is built exactly as drawn; the owner confirms or replaces it | S6-T10, S6-T12 |
| C-7 | Spec 09 lists `permission_denied` as a provider pause trigger (`docs/spec/09-offline-errors.md:44`) and as a failed attempt (`:84`); PV4 names only out of credits and an invalid key (review M8) | Default PV4 with `:82-84`: quota and auth errors pause the provider; `permission_denied` fails the attempt. The owner may override | S6-T05 |
| U41 | Status bar labels for a rejected or untested key (drawn: name alone, "<Provider>: no key", "<Provider>: paused"; review M3) | Rejected → "<Provider>: paused" (its jobs pause too, A-26); untested → "<Provider>: no key" | S5-T09b |
| U42 | Unwritable project folder: no row state or copy is drawn (O2 requires the check; review M5) | A Fail row (word and icon, `k-setup--bad`) with the sub-line "Kine cannot write to this folder." and the same sentence as the reason beside Continue. New copy, listed for the owner | S6-T12 |
| U43 | Reasons beside a disabled Continue or Open Kine other than the drawn "Sign in to continue" (review M5) | The failing row's own title: Claude Code missing or outdated → today's `CliStep` row string (U36); no working provider → the drawn A3 line "Add at least one provider to generate."; unwritable folder → U42. No other new copy | S6-T11, S6-T12 |
| U44 | Ready summary sentences for other provider combinations (drawn: "You can generate with BytePlus now. …", "BytePlus is connected. Kling has no key and MiniMax rejected its key."; review M5) | Built from the drawn fragments per provider ("<X> is connected", "<Y> has no key", "<Z> rejected its key"), joined as drawn | S6-T12 |
| U45 | What the A4 `k-progress` bar measures (review M5) | The used share of the drive: (total − free) ÷ total from `statfs` (S6-T08 `totalBytes`) | S6-T08, S6-T12 |
| U46 | O3 says Skip for now is "always available", but only Welcome draws it (review M6) | Welcome only, as drawn; the stepper note "You can leave and finish later in Settings, under Setup checklist." is kept as drawn | S6-T10 |
| U47 | Model summary per provider: setup A3 draws families and types ("Seedance video, Seedream image"), the Providers page draws model names ("Seedance 2.5, Seedream 4.0"); the shipped manifest is "Seedream 5.5" (`C/providers/byteplus/models/seedream-5-5.ts:10`), and no family name exists in a manifest (review minor 2) | Manifest `displayName`s joined by ", " on both screens; live seeds carry each screen's drawn string | S6-T04, S6-T12, S6-T13 |

### 8.2 Assumptions built as written (tag A, listed for the owner)

| # | Assumption | Task |
|---|---|---|
| A-1 | H1 rule (source-tagged A) | S5-T01 |
| A-2 | W27 Film stores nothing (source-tagged A) | S4-T13 |
| A-3 | M8 instant panels (source-tagged A) | S2-T11a |
| A-4 | `node.type` gains `studio` in `0002`. This goes against W1's "No other node types". Accepted because the `studio` node exists only on canvas `studio` inside the hidden `_studio` library (spec 16 §4, S5-T04) and never on a project's root canvas, so the project canvas still holds only W1's node set; adding it now avoids a second `node` rebuild in `0003`. The owner may veto: then S5-T02 adds it with its own `node` rebuild | S2-T05 |
| A-5 | Scene text is cut from the approved script between sluglines | S2-T07 |
| A-6 | "Look used" defaults to the subject's first locked look in look order (`ORDER BY look.id`, creation order; `look` has no order column); approval freezes it, and `0002` freezes it the same way for scenes it backfills approved | S2-T05, S2-T08, S2-T09 |
| A-7 | The split decides `chain_prev` per shot | S4-T08 |
| A-8 | Approving a take selects it; finalizing keeps the shot approved and selects the final take | S4-T09, S4-T11 |
| A-9 | The written sheet prompt shows in the panel's description field type | S4-T04 |
| A-10 | Film and Video editor nodes exist whenever the project has a Shots node: ensured idempotently on every `scene.generateVideos` call and on every project open | S4-T13 |
| A-11 | H2 toast sentence built from option labels | S5-T14 |
| A-12 | Marquee styled on React Flow's element with tokens only | S2-T19 |
| A-13 | Migration moves only nodes at old default positions | S2-T05 |
| A-14 | `H/MIGRATION.md` is a status file and is edited in S3-T08 | S3-T08 |
| A-15 | The shot split's duration limit comes from the project default video model, else the app default, else the smallest max duration over all video manifests | S2-T13 |
| A-16 | A chained card that waits shows the reference's clock "Waiting" badge and no lock glyph, and Generate is unavailable until the previous shot is approved; nothing is queued; Generate drafts skips waiting cards | S4-T08, S4-T10 |
| A-17 | Region gates mask only Q16 glyph boxes, the Script "Duplicate" button while Q3 is open, and the measured tab-strip box (`regions/<screen>.masks.txt`) on live-seeded runs of the six screens with a title bar while Q19 is open (Build amendment 2). The unknown video card is not masked: its single control is the drawn refresh glyph (review 4). On live-seeded runs a node region's content masks move with the live node box, and the tab-strip box stays in page coordinates (Build amendment 3). On a screen with a view file, a partly shown node is cut at its visible part, and every over-pane box that crosses it (`overmask`) is masked in both crops (Build amendment 4). On live runs only, two measured kinds of text box are masked (Build amendment 5, §3 rule 8). `count` masks cover counts over items the reference does not draw, whose live strings are unit-tested instead. `u29` masks cover the selected Scenes row's title while U29 is open. `u31` masks cover the scenes ghost row while U31 is open. While U29 is open, S4-T22's scene-screen full screens mask the measured `k-detail.0` and `k-dialog.0` boxes. Placeholder media are not masked: the live fixture serves the reference placeholder through one media resolver that `imageUrl` and the poster `mediaUrl` consult. Regions are cut into measured parts so that an excepted part, named with the task that gates it later, does not hide the rest | §3, S1-T04, S2-T10b, S2-T10c, S2-T10e, S2-T10f, S2-T11a, S2-T15 |
| A-18 | The Script preview bolds upper-case lines (sluglines and cues) as `<b>` runs, as the reference `k-doc` draws them, over the whole text in today's 240 px scroll box, before and after approval | S2-T16 |
| A-19 | PV1 states from the stored key status: `valid` Connected, `quota` Paused, `invalid` Rejected, no key or `untested` Not connected; offline shows Paused without changing the stored status | S6-T04, S6-T14 |
| A-20 | Withdrawn by the review of Build amendment 6 (M1): the skill order is owner question Q28 | — |
| A-21 | Setup checks run on step open and on Check again or Test key only; the old auto-advance on signed-in is removed (every step draws Continue) | S6-T11 |
| A-22 | Ready's "Add a provider" opens the Providers step | S6-T12 |
| A-23 | Delete skill confirmation copy built from the reference's words (no dialog drawn) | S6-T16 |
| A-24 | Test key in setup and Replace on the Providers page test a pasted key before saving it, like the add dialog (`provider.testAndSave`); a rejected key is not stored | S6-T04, S6-T12, S6-T14 |
| A-25 | Handoff A rows built as written (`behavior-and-motion.md` §5b): O3 (Skip for now on Welcome only, U46), O4, O7, PV2 (turning a model off), SK2, SK3, SK4, SK5 (SK5 in the owner's Q23 format) | S6-T06, S6-T07, S6-T10 to S6-T17 |
| A-26 | A rejected key (stored `invalid`) pauses its provider's new submits like Paused (PV4: "an invalid key pauses that provider only"); its row shows Rejected with the provider-named reason and Replace, not Resume, as drawn for MiniMax; its banner reads "<Provider> is paused: key rejected. <n> jobs are waiting." with Resume, which re-tests and keeps the pause until the key is replaced | S5-T09b, S6-T04, S6-T05, S6-T14 |

## 9. Coverage

Every ID and screen appears in at least one task's acceptance.

| ID | Tasks |
|---|---|
| W1 | S2-T02, S2-T05, S4-T13, S4-T14 |
| W2 | S2-T18, S4-T01, S4-T07 |
| W3 | S2-T12, S2-T13, S2-T14, S4-T01 |
| W4 | S2-T16, S2-T17, S4-T19 |
| W5 | S4-T14 |
| W6 | S2-T16 (read-only; Open inert, U28), S4-T21 (blocked on Q3) |
| W7 | S4-T13 |
| W8 | S2-T03, S2-T05, S2-T18, S4-T01, S4-T13 |
| W9 | S2-T15, S2-T16, S2-T17, S7-T04 |
| W10 | S2-T17, S4-T01 |
| W11 | S4-T03 |
| W12 | S4-T02, S4-T03, S4-T04 |
| W13 | S2-T17 |
| W14 | S2-T06, S2-T17, S4-T02 |
| W15 | S2-T17 |
| W16 | S2-T09, S2-T11a |
| W17 | S2-T07, S2-T08, S2-T11a |
| W18 | S4-T05, S4-T06 |
| W19 | S2-T05 (backfill), S2-T09, S2-T11b |
| W20 | S2-T12, S2-T13, S2-T14 |
| W21 | S2-T13, S4-T08, S4-T09, S4-T10 |
| W22 | S2-T04a, S2-T04b, S2-T04c, S2-T04d, S2-T04e, S2-T05, S4-T08, S4-T09, S4-T10 |
| W23 | S4-T08, S4-T09 (lock glyph per reference, Q15) |
| W24 | S2-T15, S4-T07, S4-T09, S4-T11, S4-T12 |
| W25 | S4-T10, S4-T11, S4-T12 |
| W26 | S4-T13 |
| W27 | S4-T09, S4-T12, S4-T13 |
| H1 | S5-T01, S5-T11b, S5-T16–20 |
| H2 | S5-T01, S5-T14 |
| H3 | S5-T01, S5-T11b, S5-T16–20 |
| H4 | S5-T06, S5-T11c |
| H5 | S5-T06, S5-T11c |
| H6 | S5-T11c |
| H7 | S5-T07, S5-T11b, S5-T21 |
| H8 | S5-T05, S5-T07, S5-T12, S5-T21 |
| H9 | S5-T03, S5-T10, S5-T21, S7-T04 |
| H10 | S2-T15 (canvas), S5-T13 |
| H11 | S5-T02, S5-T08, S5-T12 |
| H12 | S5-T03, S5-T08, S5-T11a, S5-T21 |
| H13 | S5-T07, S5-T12 |
| H14 | S2-T15 (canvas: no blind resubmit; the check-first part is Q18), S5-T07, S5-T12 |
| H15 | S5-T09, S5-T12, S5-T21 |
| H16 | S5-T15 |
| H17 | S5-T02, S5-T04, S5-T08, S5-T21 |
| C1 | S2-T19, S7-T04 |
| C2 | S4-T17 |
| C3 | S2-T18, S4-T12 |
| C4 | S2-T19 |
| C5 | S2-T12, S2-T14 |
| C6 | S4-T19 |
| C7 | S2-T15, S2-T16, S2-T17, S4-T13, S7-T04 (shadow part limited by Q10) |
| C8 | S4-T15 |
| C9 | S4-T16 |
| C10 | S4-T18 (Delete not bound, §8) |
| C11 | S4-T08 (lock glyph per reference, Q15) |
| C12 | S4-T20 (layout Unspecified) |
| C13 | S2-T09, S2-T12, S2-T13, S2-T14, S2-T15, S4-T08, S4-T09, S4-T10, S4-T11, S5-T07 |
| R1 | S2-T11a |
| R2 | S4-T05, S4-T06 |
| R3 | S2-T11b |
| R4 | S2-T11b, S4-T06 |
| R5 | S2-T13, S2-T14 |
| R6 | S2-T11b, S2-T12 |
| R7 | S4-T02, S4-T03, S4-T04 |
| G1 | S2-T11b, S4-T02, S4-T04, S4-T20, S7-T02 |
| G2 | S2-T17, S5-T11b |
| G3 | S1-T02, S5-T14 |
| G4 | S5-T09 |
| G5 | S4-T18, S7-T02 |
| G6 | S2-T10, S2-T10b, S5-T11a, S7-T05 (one project at a time, Q19) |
| G7 | S7-T01 |
| G8 | S7-T05 |
| G9 | S2-T06, S2-T13, S2-T15, S4-T02, S4-T19, S5-T12, S7-T02 |
| G10 | S4-T17, S7-T02 |
| M1 | S7-T03 (chip case limited by Q10) |
| M2 | S7-T03 |
| M3 | S7-T03 |
| M4 | S2-T04b, S2-T19, S7-T03, S7-T04 |
| M5 | S7-T03 |
| M6 | S7-T03 |
| M7 | S7-T03 |
| M8 | S2-T10, S2-T11a, S4-T04, S7-T03 |
| O1 | S6-T10 (Settings entry not built, Q25) |
| O2 | S6-T08, S6-T11, S6-T12 (undrawn states U42–U44) |
| O3 | S6-T10 (Skip on Welcome only, U46), S6-T14 (banner) |
| O4 | S6-T08, S6-T11, S6-T12 |
| O5 | S6-T04, S6-T12 |
| O6 | S6-T05, S6-T14 |
| O7 | S6-T10, S7-T03 |
| O8 | S6-T10 |
| PV1 | S6-T04, S6-T13 |
| PV2 | S6-T06, S6-T14 |
| PV3 | S6-T04, S6-T14, S6-T18 |
| PV4 | S6-T05, S6-T14 |
| PV5 | S6-T04, S6-T14 (no adapter reports spend, U39) |
| PV6 | S6-T05, S6-T14 |
| PV7 | S6-T04, S6-T18 |
| SK1 | S6-T09 (blocked on Q20, Q21, Q28, Q29) |
| SK2 | S6-T07, S6-T15, S6-T16 (blocked on Q20, Q21) |
| SK3 | S6-T07, S6-T09, S6-T15 (blocked on Q20, Q21) |
| SK4 | S6-T07, S6-T16 (blocked on Q20, Q21) |
| SK5 | S6-T17 (blocked on Q23 and through S6-T16) |

| Screen | Tasks |
|---|---|
| canvas-app-view | S2-T10, S2-T19, S4-T12, S4-T15, S4-T16, S4-T22 |
| canvas-full-pipeline | S2-T03 (layout constants), S2-T04b, S2-T11a, S2-T14, S2-T16, S2-T17, S2-T18, S4-T08, S4-T13, S4-T14, S4-T22 |
| canvas-node-spec | S1-T04 (known-box check), S2-T15, S2-T17, S4-T02, S4-T04, S4-T07, S4-T08, S4-T09, S4-T19 |
| scene-review | S2-T11a (without Edit section), S4-T06 |
| scene-approve-confirm | S2-T11b |
| scene-approved | S2-T11b, S2-T14 |
| home-a-history | S5-T11a, S5-T11b, S5-T11c |
| home-a-empty | S5-T15 |
| home-spec | S5-T11b, S5-T11c, S5-T12 |
| home-b-history, home-b-empty | Excluded: HOME_VARIANT = A |
| setup-a1-welcome | S6-T03, S6-T10 |
| setup-a2-claude-code | S6-T03, S6-T11 |
| setup-a3-providers, setup-a4-storage, setup-a5-ready | S6-T03, S6-T12 |
| setup-spec | S6-T10 (stepper), S6-T11 (row states), S6-T12 (key-field states) |
| providers-list | S6-T13 (list), S6-T14 (detail, banner, full screen) |
| providers-empty | S6-T13 |
| providers-add-dialog | S6-T18 |
| skills-list-editor | S6-T15, S6-T16 (blocked on Q20, Q21) |
| providers-skills-spec | S6-T13 (provider rows), S6-T14 (remove-key dialog), S6-T15 (skill rows) |
| setup-b-checklist, setup-b-complete | Excluded: SETUP_VARIANT = A |

IDs with no full task: none. Partly limited IDs: W6 (Q3; Script Open inert, U28), W23/C11 lock glyph (Q15), C10 Delete, C12 layout, M1 chip and C7 shadow (Q10), every region that contains a Q16 glyph (masked), and G6 multi-project tabs (Q19; the tab-strip box is masked on live-seeded runs). W16 and W17 are limited by the scene name (U29: the slugline stands in; the selected row title is masked, and the panel heading and dialog title are recorded on live runs) and by the long Scenes list (U31: no "N more" row) (Build amendment 5); see §8. Under the e2e-skip owner rule, G8's real-window part and the other items in "Not covered (owner rule: e2e skipped)" below have no headless check.

Build amendment 6: every O, PV and SK ID has a row. Limited: O1's Settings entry (Q25), O2's undrawn states (U42–U45), O3's Skip on Welcome only (U46), PV5's spend (U39), every SK ID while Q20, Q21, Q23, Q28 or Q29 is open (rows blocked), and the running-generations definition (U40; the drawn values are seeded and checked as text, S5-T09b).

### Not covered (owner rule: e2e skipped)

Under the owner rule (LEDGER 2026-11-29, "skip e2e and build the product faster"; §3 e2e-skip rule 3) no e2e or app-launching spec runs for the rest of the run, and nothing is deferred. These assertions have no headless check. Each task's verification file repeats the ones it touches; S7-T05 copies this list into the final report for the owner.

1. **The real Electron window (G8).** The 1100 × 700 minimum enforced by `BrowserWindow` (`src/main/index.ts:113`), and size and position restored on a real relaunch (`G8-window-min-and-bounds.spec.ts`). `src/main/window-state.test.ts` covers only the stored-bounds logic and `MIN_WINDOW_SIZE` (`window-state.ts:5`).
2. **Main ↔ engine wiring.** Commands, queries and events crossing preload, main and the engine utilityProcess, and the real `claude-cli` spawn from the app. Every e2e flow covered this (`apps/desktop/e2e/*.spec.ts`, for example `engine`, `scenes`, `thin-path`, `shots`, `shot-card`, `sheet-node`, `script`, `overlay`, `media`, `vault`, `recovery`, `onboarding-cli`; the planned `studio` spec is not written, S5-T21). Core tests run the engine in-process, and fixture specs use the stub port (`R/fixtures/live/stub-client.ts`).
3. **Media in the running app.** `app-media://` posters and proxies loaded by real `<img>` and `<video>` elements, including H10 playback (S2-T15 tests the four-player cap, not playback; `src/main/media-protocol.test.ts` tests the handler).
4. **Canvas frame-time budgets.** The 13 §10 budgets on the seeded 64-scene project (`e2e/perf/canvas.perf.spec.ts`, S7-T04). The studio history budget is covered by a core query benchmark (S5-T21); its render time in the app is not.
5. **Packaged build.** `e2e/packaged.spec.ts` (the release bundle launches; fuses). `bash scripts/guard.sh` still checks that the release build holds no fixture chunk.
6. **e2e suite drift.** The e2e and app-launching specs stay in the repo unrun and are edited only for typecheck or a task's grep (§3 rule 2). They are not updated to the new UI and flows (for example the S2-T11a scene edit flows, the S2-T12/S2-T13 approval and split steps, the S2-T14 "Generate videos" button, the S2-T15 unknown-card confirm, the S2-T17 sheet node). Re-enabling e2e later needs those rewrites first. The rows keep the planned rewrites as the record.

## 10. Review log

### Cycle 1 review (`docs/redesign/reviews/plan-review-1.md`, CHANGES REQUIRED): all 18 findings accepted

| Finding | Decision | Change in this plan |
|---|---|---|
| B1 Table rebuilds inside drizzle's transaction fail or cascade-delete | Accepted | New S2-T05a: `runMigrations` sets `foreign_keys = OFF` outside the transaction, runs `migrate()`, runs `PRAGMA foreign_key_check` (named error, backup is the restore point), restores the pragma; tests cover `no action` and `cascade` children. (a) `scene` is no longer rebuilt: `scene.script_version_id` is a nullable FK `ADD COLUMN`, set on every new scene by `scene.create` and the extraction write, with unit tests; same for `scene_subject.look_id`. (b) `node` (S2-T05) and `card` (S5-T02) rebuilds name the S2-T05a mechanism; a `grep -c "DROP TABLE"` check pins which tables are rebuilt. (c) Both migration tests seed one row in every referencing table (`card`, `take`, `attempt`, `job`, `shot`, `shot_look`, `scene_subject`, `dialogue_line`) and assert counts, ids, recreated indexes and an empty `foreign_key_check`. §6 and §7 updated. |
| M1 Data step drops approval and lock state | Accepted | S2-T05 backfills `scene.approved_at` for scenes with a Shots node (keeps the invariant and today's lock); list-approved scenes without a Shots node stay "Not approved" (owner question Q14, safe default); `script_version_id` backfill falls back to the approved version, else `NULL`, and never aborts. All cases are seeded in the test (scenes A, B, C and three version variants). |
| M2 Build and e2e broken between S2-T12 and S2-T14 | Accepted | S2-T12 now updates the renderer caller `R/nodes/ScenesNode.tsx:446` (no alias) and adds the approval step to `thin-path`, `shots` and `shot-card` e2e with the replaced assertions named. S2-T11a keeps today's "Create videos" row button so the flows run until S2-T14, which swaps in the drawn "Generate videos" button and updates the e2e button names. |
| M3 Approving a shot submits the chained shot (W21/C13) | Accepted | S4-T08 rewritten: Generate is unavailable on a waiting chained card (`chain_waiting` refusal), nothing is queued, `blocked_chain` is not used; after approval Generate becomes pressable and submits only on press. S4-T09 and S4-T10 acceptance updated; ruling A-16. |
| M4 Dependency and parallel marks contradict; file sets overlap | Accepted | §3 defines "parallel" (no dependency chain, disjoint files including mount files). S4-T12 mounts in `ProjectScreen.tsx` and runs beside S4-T13 only; S4-T15 lists `ProjectScreen.tsx` and depends on S4-T12; S4-T16 lists `RootCanvas.tsx`; S4-T14 depends on S4-T13 for file order; S4-T14, T15, T16 are mutually parallel; S4-T17 waits for all three. S2-T18 lists `ScenesNode.tsx`, `ScenesNodeView.tsx`, `nodeTypes.ts`, `RootCanvas.tsx`, depends on S2-T19 and is no longer parallel; S2-T16, T17, T19 are parallel only with each other. |
| M5 Regions measured on unstyled pages | Accepted | S1-T04 routes `ds/kine/*` to `REF/ds/*` (since the 2026-11-30 handoff, `REF/ds/kine/*`; Build amendment 6), fails on a missing stylesheet or an unstyled body, checks one known box (`k-node--sheet` in canvas-node-spec) against the static fixture, and records any static region above 2 % in `baseline.md` without blocking. The "already match per MIGRATION §8" claim is removed. S2-T03 no longer reads heights from regions at run time (see m1). |
| M6 Glyph list incomplete; affected tasks have no ruling | Accepted | Full list is owner question Q16 (reference and code glyphs, with `H/MIGRATION.md` lines). §3 states the default (not rendered, as today) and the gate (mask only Q16 glyph boxes recorded by S1-T04; region still ≤ 2 %). S2-T17, S2-T19, S2-T20, S4-T13 and S4-T15 name their glyphs. |
| M7 Three oversized tasks | Accepted | S2-T04 → S2-T04a (additive snapshot grouping), S2-T04b (renderer and e2e), S2-T04c (`shot.create`, drop `scene.snapshot`); three commits so each stays green. S2-T11 → S2-T11a (rows, panel open, R1) and S2-T11b (dialog, `scenes.approve` removal, R3/R4/R6). S5-T11 → S5-T11a (sidebar, grid), S5-T11b (composer, model menu, options), S5-T11c (references). Coverage table updated. |
| m1 S2-T03 wrong files; constants source | Accepted | Sheet placement is `C/domain/subjects.ts:121-126`. Height constants `SHEET_NODE_H`, `SHOTS_NODE_H` live in `C/domain/layout.ts`, copied once from the S1-T04 regions file, guarded by a desktop test that compares them to the measured boxes. |
| m2 Wrong or missing paths | Accepted | S5-T04 uses `C/queries/projects-list.ts`; S2-T04c uses `C/queries/scene-snapshot.ts`; S4-T10 uses the existing `C/tracker/submitter.ts` and `limiter.ts`; `R/cards/badge.ts` and other new files are marked "(new)". |
| m3 Wrong backup name and start version | Accepted | S5-T02 tests app `0001` from v1 and expects `app.db.bak-v1` (`C/db/migrate.ts:44-45`); §6 and §7 corrected. |
| m4 Lock glyph conflicts with the reference | Accepted | Ruling A-16: the reference wins under DL-49, no lock glyph is drawn; the card shows the reference's clock badge and link glyph. Owner question Q15. |
| m5 Toast reference and OS notification | Accepted | S1-T02 cites Q13 in §8.1; OS notification listed as not built (Q17). |
| m6 "Docs: none" on behavior changes | Accepted | Doc sections named for S2-T18, S4-T14, S4-T15, S4-T16, S4-T19, S5-T12, S5-T13, S5-T14; S5-T15 states that S3-T05 already covers it and what to check. |
| m7 S3 omissions | Accepted | S3-T10 reports A2 §1.12 read-only rows (`H/AGENT-GUIDE.md:41`, `H/PROMPT.md:37,90`). S3-T08 gives the replacement comment for `S/entities.ts:102`. |
| m8 `studio` node type vs W1 | Accepted | A-4 states the conflict, why it is acceptable (only on the hidden library's `studio` canvas) and the veto path. |
| m9 S2-T01 vs S2-T02 merge order | Accepted | S2-T01 merges first; S2-T02 may be built beside it but merges after. |
| m10 Duration limit has no model source | Accepted | S2-T13 names the source: project default video model, else app default, else the smallest max over video manifests (A-15), with a test per source. |

### Cycle 2 review (`docs/redesign/reviews/plan-review-2.md`, CHANGES REQUIRED): all 8 findings accepted

| Finding | Decision | Change in this plan |
|---|---|---|
| M1 Post-commit foreign-key check does not stop the next open | Accepted | S2-T05a: on any violation `runMigrations` restores the file itself before throwing. With `from > 0` it closes the handle, copies `<file>.bak-v<from>` back and deletes `-wal`/`-shm`. With `from = 0` there is no backup and no user data, so it deletes the new file. Without `backup` (unit tests only) it throws "not restored". `C/project/db.ts` and `C/app/db.ts` close only if `sqlite.open`. New tests: reopening after the failure shows one migration row and the original rows, and a second open fails the same way. Also tested: the `from = 0` removal and the callers' rethrow. §6 and §7 updated; rollback no longer relies on a manual restore for a failed check. |
| M2 The split breaks the e2e flows; S2-T12 interim state undefined | Accepted | S2-T12 now only gates on approval and renames. The Shots node is still created `ready` with no starter, as today (`create-videos.ts:25`, Q-1-93), so no commit has a `preparing` node with nothing to move it on. S2-T13 makes the node `preparing`, adds the `shots` starter (`C/node-work/shots.ts`, new, found by convention) and starts it. It also adds `tooling/fake-claude/fixtures/slice-1/scene.splitShots/{ok,invalid}.json` and an `aliases.json` mapping `extract-5` to `ok` (`claude.mjs:5, :35-43`). `ok` returns one shot with the prompt and duration the specs already assert. S2-T13 updates `thin-path`, `shots` and `shot-card` to use the split's card: cards addressed by label, counts include the split's card, replaced assertions listed. It runs the three specs in its acceptance. Coverage: R5 moves to S2-T13/T14, R6 is added to S2-T12, W3 is added to S2-T13. |
| m1 "(new)" marking inconsistent; barrels missing | Accepted | Every file absent at `9cee78e` is marked "(new)". §3 says unmarked files exist and adds a "Discovery and barrels" rule. Queries are discovered only as top-level `C/queries/*.ts` (`C/queries/registry.ts`), so the query files are now `C/queries/scene-detail.ts` (S2-T08), `C/queries/sheet-probe-upload.ts` (S4-T02) and `C/queries/studio-history.ts` (S5-T08); under the cycle 2 paths they would never have been registered. Barrel lines are listed in S2-T13, S4-T03, S4-T05, S4-T09, S4-T10, S5-T03 and S5-T05. S5-T11b no longer names a `ModelMenu.tsx`, which does not exist. |
| m2 Backfilled approved scenes get no frozen look | Accepted | The `0002` data step freezes `scene_subject.look_id` for backfilled scenes by rule A-6. Because `look` has no order column (`0001:33-46`), look order is defined as `ORDER BY look.id`, and S2-T08, S2-T09 and A-6 use the same order. The test seeds locked, unlocked and no-locked-look subjects. |
| m3 Lock statement misdescribes today's code | Accepted | S2-T05 now states that today only `estDurationSec` is refused (`update.ts:18-22`). From S2-T09 on, backfilled scenes are fully locked, a W19 behavior change. S2-T09 tests the refusal on a backfilled scene and replaces any slugline or summary edit case. Q14 notes it. |
| m4 `schema_version` and backup cannot come from `runMigrations` alone | Accepted | S2-T05 builds the v2 database in a temp folder with a cut journal, then migrates through `openProjectDb` and asserts the migration count, `schema_version = 3` and `bak-v2`. S5-T02 does the same through `openProjectDb` (v3 → v4) and `openAppDb` (`bak-v1`). §6 says so. |
| m5 Parallel tasks share schema barrels | Accepted | §3 treats a barrel line as a shared file. Parallel tasks with one state a merge order, and the second merge keeps both lines. S4-T03 ∥ S4-T05 both add an `S/index.ts` line, so S4-T03 merges first. S4-T02 adds no barrel line, because it edits existing exported files, so S4-T02 ∥ S4-T05 stays disjoint. The reviewer's `S/index.ts:9` is `./llm` (`S/llm.ts`); step contracts are exported one line each, as `S/index.ts:14` does. |
| m6 Film/Editor nodes missing for projects with earlier Shots nodes | Accepted | S4-T13 adds `ensurePipelineEndNodes` (idem keys `film:root`, `editor:root`, a no-op without a Shots node). It runs on every `scene.generateVideos` call and from a new open hook, `C/project/hooks/pipeline-end-nodes.ts` (hooks are globbed, `C/project/service.ts:30-31`, and skipped on read-only opens, `:205`). Tests cover the earlier-Shots-node project, idempotent repeats, no Shots node and read-only. A-10 is revised. |

### Cycle 3 review (`docs/redesign/reviews/plan-review-3.md`, CHANGES REQUIRED): all 6 findings accepted

| Finding | Decision | Change in this plan |
|---|---|---|
| M1 Unknown card's Retry has no safe action (H14, DL-29) | Accepted (premise corrected in cycle 4, M1 below) | S2-T15 now states the ruling. The reference draws no action on the unknown card, and no status check exists for a canvas attempt before S5 (`C/tracker/recover.ts:4`; `match` needs a job id the user types; `resubmit` may bill twice). So today's behavior is kept: Resubmit opens the inline DL-29 confirm and only Confirm calls `attempt.confirmUnknown {action: 'resubmit'}`; Abandon calls `abandon` and leads to failed + Retry; `match` stays engine-only; no Retry button is added. H14 is added to S2-T15's IDs for its "never resubmit blindly" part, with unit tests that no unknown-card control submits before Confirm and none calls `attempt.retry` or `match`. The check-first part is new owner question Q18; the kept action row is masked (§3, A-17). §9 H14 row and §5 updated. |
| M2 S2-T15 breaks `shot-card.spec.ts`; parallel mark with S2-T13 invalid | Accepted | S2-T15 lists `apps/desktop/e2e/shot-card.spec.ts` in Files and runs it, with `thin-path`, `overlay` and `sheet-node`. `VideoCard` keeps `generation-card`, `card-badge`, `card-note`, `confirm-resubmit`, `data-state` and `data-card-id`, so the locators at `thin-path.spec.ts:249, :264`, `overlay.spec.ts:118` and `shot-card.spec.ts:290-318` resolve; with the M1 ruling the unknown-flow assertions at `:298-318` stay valid. Any badge copy changed to the reference is listed in the commit body. The S2-T13 ∥ S2-T15 mark is dropped both ways; S2-T15 depends on S2-T13 for file order and is built on S2-T13's version of the spec. |
| m1 Fixture names `.json` | Accepted | S2-T13 fixtures are `scene.splitShots/ok.ndjson` and `invalid.ndjson`, copied in shape from `script.extract/ok.ndjson` (`init` event, then `result` with the structured output), with the reason (`args.ts:21-22`, `claude.mjs:68-87`). `invalid.ndjson` carries a schema-failing output. §5 updated. |
| m2 S2-T13 rollback describes the leftover node wrongly | Accepted | §7 now says the node turns `interrupted` on the next open (`interrupt-stale-nodes.ts:9-16`) and `node.retry` refuses it without a `shots` starter (`retry.ts:28-29`); it affects only test projects (the real project has no scenes), and the orchestrator resets such a node to `ready` by hand. |
| m3 "Persists across relaunch" has no target | Accepted | S2-T13 names the check: after `app.close()`, read `project.db` read-only with `better-sqlite3` (as `recovery.spec.ts:20, :128`) and assert one `shot` row with the prompt and `duration_sec = 4`; after relaunch, the Shots node shows one `SH01` card. S2-T13 also states the split writes `shot.prompt_override` and `duration_sec` as `shot.create` does (`create.ts:2, :89`). `project.snapshot` was not used because it carries no shot rows once S2-T04c drops `scene.snapshot`. |
| m4 Whether sheet cards change in S2-T15 | Accepted | S2-T15 changes only `shot_video` cards; the sheet branch and its CSS rules stay, and `sheet-node.spec.ts` runs unchanged. While checking this, the planner found that S2-T17 removes the fields form and the dev flag that `sheet-node.spec.ts:105-132` relies on, without listing the spec: S2-T17 now lists and runs it, removes the sheet branch and CSS module if its redraw stops mounting the card, and depends on S2-T15 for file order. |

### Cycle 4 review (`docs/redesign/reviews/plan-review-4.md`, CHANGES REQUIRED): both findings accepted

| Finding | Decision | Change in this plan |
|---|---|---|
| M1 The reference draws a retry glyph on the unknown card; the plan said "no action" | Accepted | Premise corrected in S2-T15, Q18 and here: the reference draws the failed card's refresh glyph on the unknown card too (checked: two occurrences in `REF/canvas-node-spec.html`, failed and unknown), and `VideoCard.tsx:145, :166-168` renders it for both. Ruling (the reviewer's first option): the glyph is the unknown card's single entry point, a `k-iconbtn` with `aria-label="Resubmit"` (existing string, `GenerationCard.tsx:466`; not "Retry", since nothing checks status first), which opens today's DL-29 inline confirm with Confirm, Abandon and Cancel. Only Confirm resubmits; the glyph is hidden while the confirm is open, so one "Resubmit" control exists at a time. Unit tests now assert the glyph never sends `attempt.retry`, `match` or `resubmit`, and nothing resubmits before Confirm. `shot-card.spec.ts:298-318` checked under the ruling: `:300` still resolves to one control; `:301` and the Abandon step at `:316` change to go through the confirm, listed in the commit body; the rest is kept. Q18 and the `13-ui.md` doc line updated. |
| m1 Masked action row has no source box and changes the card's height | Accepted | Removed by the M1 ruling: the closed unknown card has no extra row, so its rows and height match the reference and no mask is needed. The unknown-card mask is dropped from §3, A-17 and S2-T15's acceptance; the opened confirm is not a reference state and is not diffed. |

### Build amendment 1 (S2-T04c builder pre-flight, during S2; S2-T01 to S2-T04a done, S2-T04b built as `f125eca`)

| Finding | Decision | Change in this plan |
|---|---|---|
| S2-T04c drops `scene.snapshot`, but the built Shots node still calls it for shots, shot cards, takes and attempts (`R/nodes/ShotsNode.tsx:181` at `f125eca`), the project snapshot carries sheet cards only (`C/queries/project-snapshot/cards.ts:4`), and S2-T04c says "no schema change" | Accepted (builder's proposal) | S2-T04c now only changes `shot.create`; `scene.snapshot` keeps working because it finds cards through `shot_id` (`C/queries/scene-snapshot.ts:30`). New S2-T04d: the project snapshot gains a `shots` section and its `cards`/`takes`/`attempts` sections carry the shot cards' rows (query-result schema, additive; no database change); `ShotsNode` reads them and sends no query. New S2-T04e: drop `scene.snapshot`. S2-T05a depends on S2-T04e. S2-T04b's Data/IPC line records what was built; S2-T13's reason for its database read no longer claims no query returns shot rows (the check is unchanged). Intro to S2-T04, §7 S2 rollback row and §9 W22 updated. The cycle 1 (M7, m2) and cycle 3 (m3) rows above are kept as written. |
| Review of Build amendment 1 (`docs/redesign/reviews/plan-amendment-1-review.md`): MAJOR 1 S2-T04d misses `S/entities.test.ts`; MINOR 1 the soft-deleted shot card filter is stated two ways; MINOR 2 `13-ui.md:136` is a feature-branch line and the `loaded.scenes` field would be left undocumented as dead; MINOR 3 S2-T04e lists `C/queries/registry.ts` and its grep reaches build output | Accepted (all four) | MAJOR 1: `S/entities.test.ts` added to S2-T04d's Files (section list `:151`, snapshot object `:158`) and its acceptance. MINOR 1: parity with `scene.snapshot`, stated per section (cards `c.deleted_at IS NULL`; takes and attempts `t.deleted_at IS NULL` only), and the acceptance spells out that the soft-deleted card's takes and attempts are present. MINOR 2: the doc line cites the §7 `loaded` row by content and says the `loaded.scenes` slice is unused; the field stays. MINOR 3: `C/queries/registry.ts` replaced by "none (glob)"; the grep is scoped to `src` and `e2e` folders. |

### Build amendment 2 (S2-T10 verifier FAIL, during S2; S2-T10 built as `615f9ee`)

| Finding | Decision | Change in this plan |
|---|---|---|
| S2-T10 verifier (`docs/redesign/verification/S2-T10.md`, Ruling 1): the live-seeded `canvas-app-view` title bar is 2.58 % against 2 %. All of the excess is the reference's second project tab ("Card Film") and the active tab one slot to the right; with `410,0,340,44` masked the region is 0.61 %. The app opens one project at a time (G6, Q-1-89, ANALYSIS §1.1 row 3), and §3 allowed no mask for it, so the row asked for a number the plan rules out. The verifier also cited a §8 row on several open projects that the plan did not have | Accepted | §3 gains the tab-strip mask: on live-seeded runs of the six screens with a title bar, every diff touching `410,0,340,44` masks it; static runs stay unmasked; the live tab strip is covered by the G6 live spec and the visual review. The box's source (brand cell 240 px, `.k-tab` min-width 170 px, two project tabs) and reason are stated in §3. New §8.1 Q19 (multi-project tabs, which `app-shell.md:5`, G6 and the references draw but nothing else designs) with the safe default of one project at a time. S2-T10's acceptance names the title-bar box and its mask; S4-T06, S5-T11c and S5-T15 full-screen rows and S4-T22 (script and README) cite the mask; A-17 and §9 (G6 row, partly limited IDs) updated. No code change and no rebuild: S2-T10 is re-judged on the verifier's measured 0.61 %. The orchestrator records the ruling in the LEDGER and `docs/redesign/baseline.md` (verifier fix list item 1). |

### Review of Build amendment 2 (`docs/redesign/reviews/plan-amendment-2-review.md`)

| Finding | Decision | Change in this plan |
|---|---|---|
| MAJOR 1: the fixed box `410,0,340,44` is wrong on `home-a-history` and `home-a-empty`, whose brand cell is `width:280px` (tabs at 280-450, 450-620, 620-790): it would mask 40 px of the active Home tab and its accent underline and leave 750-790 unmasked. §3 states the 240 px source for all six screens; §5 says region boxes are measured, never typed | Accepted (the reviewer's preferred fix) | §3 now defines the box per screen as the union of every `.k-tab` after Home, measured by `measure-regions.mjs` into `regions/<screen>.masks.txt` and applied with `regions.sh -m`; it names both brand-cell widths (240 and 280, `R/shell/TitleBar.tsx:32,40`) and keeps `410,0,340,44` and `450,0,340,44` only as the expected values. New S2-T10b (measure script, masks files, `-m`, test asserting both boxes, README). S2-T11a depends on it. S2-T10's acceptance records that it was judged on the verifier's box, which S2-T10b's test proves equals the measured one (no rebuild). S4-T22, Q19, A-17 and §9 (G6 row, partly limited line) read the measured box. |
| MINOR 1: the S2-T11a scene-review regions row, the S2-T11b full-screen row and the S2 exit line are on title-bar screens but do not cite the mask | Accepted (both fixes) | Those three rows now cite "(tab-strip mask, §3, Q19)", and §3 says the per-row notes are reminders only and a row without one is not an exception. |
| MINOR 2 (optional): the live active tab inside the box is checked only by visual review; add a `k-tab--active` assertion to the G6 live spec | Accepted | S2-T10b's acceptance adds it (project tab active and Home not on the project screen, the inverse on Home; stop if the class is absent). §3 and §5 name it. The visual review still checks the label, close glyph and underline on canvas and scene screens. |

### Build amendment 3 (S2-T16 verifier FAIL, during S2; S2-T16 built as `16cc87b`)

| Finding | Decision | Change in this plan |
|---|---|---|
| S2-T16 verifier (`docs/redesign/verification/S2-T16.md`, ruling 2): the live-seeded Script region is 6.34 % masked at the reference box `440,80,340,334` and 0.84 % at the live node's own box `840,349`. The excess is the live viewport's offset (app chrome plus the React Flow transform `matrix(1,0,0,1,220,305)`), not node content. S1-T04, `regions.sh` and `tests/visual/README.md` define one box for both images, no source defines an own-box crop, and no S2 task aligns the live viewport with the artboard. The S2-T04b verifier hit the same offset on the Shots regions | Accepted | §3 gains "Live node regions": on live-seeded runs, a region whose live element is inside `.react-flow__viewport` is cut from the live shot at the live box of the same selector and index. New task S2-T10c measures that box from the live DOM (`measure-regions.mjs --live`, `out/visual/<screen>.live.txt`, generated per run) and `regions.sh -l` reads it. Tests cover the measured box, the shifted crop, the moved content masks, the screen-fixed tab-strip mask, `size mismatch`, viewport scale, element counts, and that runs without `-l` are unchanged. Width and height still come from the reference. Content masks (Q16 glyphs, Duplicate) move with the node, and the tab-strip box stays in page coordinates. Each node's offset is recorded as a W8 check. S2-T14, S2-T15, S2-T16 and S2-T17 depend on S2-T10c. S2-T11a, S2-T18, S4-T13, S4-T14, the S2 exit line and S4-T22 cite the rule, and §5 and A-17 name it. In S4-T22 the live-seeded `canvas-full-pipeline` full-screen percent is now recorded only, because the reference has no app chrome; its live node regions carry the gate |
| S2-T16 verifier ruling 1: Open was built as an excerpt/full toggle with `aria-expanded`. The only definition of Open was this plan's "opens the existing read-only script view", and no such view exists apart from the node's own preview | Accepted | S2-T16: Open is drawn and inert (no handler, no `aria-expanded`, no `open` prop). New §8.1 row U28 asks the owner what Open does. §9 W6 and the partly-limited line note it |
| S2-T16 verifier ruling 1 (pre-approval excerpt) and fix 2: the pre-approval preview became a 7-line excerpt, which changed today's behavior. The row's "CSS module removed" conflicts with the 240 px cap in `ScriptNode.module.css` `.preview` | Accepted | Ruling: today's preview is kept before and after approval: the whole text in the bounded scroll box with `nodrag nowheel`. `ScriptNode.module.css` stays with only its `.preview { max-height: 240px; overflow: auto; }` rule, because `.k-doc` has `overflow:hidden` and no cap (`bundle.css:237`) and no bundle class gives a capped scroll box. `ScriptNodeView` takes an optional wrapper class, so the static fixture is unchanged. The bold upper-case runs are kept over the whole text (A-18). S2-T20 no longer removes this module. Unit tests cover a 30-line text in both states and the wrapper classes |
| S2-T16 verifier fix 4: `docs/spec/13-ui.md:80` describes the toggle and the excerpt | Accepted | S2-T16's Docs line names what the row must say: the whole text in a 240 px scroll box in both states, read-only with the lock note, Open drawn and inert (U28), Duplicate not rendered until Q3. It must mention no excerpt and no toggle. The stale "Generate" action is dropped |
| S2-T16 verifier ruling 3: the edit to `R/canvas/design/ScriptNodeView.tsx` outside the file list | Accepted in part (as the verifier ruled) | The file is now in S2-T16's Files, with `duplicate` (default true) and the preview wrapper class. The `open` prop and `aria-expanded` are removed with the toggle |

### Review of Build amendment 3 (`docs/redesign/reviews/plan-amendment-3-review.md`) and the no-app-launch owner rule

| Finding | Decision | Change in this plan |
|---|---|---|
| MAJOR 1: rule 4's count check makes `--live canvas-full-pipeline` exit 1 until S4, because the live seed (`fixtures/live/seed.ts:56-69`) has no Idea, Film, Editor or planned node while `regions/canvas-full-pipeline.txt` lists one of each | Accepted (the reviewer's fix) | §3 rule 4: a selector with no live element writes no line and is reported `not rendered`; its region is not gated until the task that renders it (S4-T14 Idea, S4-T13 Film and Editor). `--live` exits 1 only when the live count is non-zero and differs. S2-T10c adds a zero-count test and records `not rendered` regions in its verification file |
| MAJOR 2: no rule for a live box outside the screenshot or under the chrome; with `fitView: true` (`R/canvas/live/flow.ts:15`) the offset depends on the node set and pane size, and by arithmetic `k-node--sheet.3` could fall below the 1560 px screenshot | Accepted, option (a) | New §3 rule 6 (off screen): a live box must lie fully inside the screenshot and the `.react-flow` pane and must not intersect `.k-statusbar` (`R/shell/StatusBar.tsx:16`) or another element over the pane; otherwise the `.live.txt` line carries the flag `off`, the region is never cropped and fails with `off screen`, and the builder reports a plan gap. S2-T10c tests it and lists every such region on `canvas-full-pipeline` so the planner rules before S2-T17 is verified. Option (b) was not taken: it would change `flow.ts`, which S2-T19 owns, and invent a fixture viewport no source gives |
| MAJOR 3: PLAN.md is not byte-identical to PLAN.final.md | Accepted | PLAN.final.md copied over PLAN.md and checked with `cmp` (no difference) |
| MINOR 1: S2-T10c's Parallel line names S2-T16 and S2-T17, which depend on it | Accepted | §3 task format defines a "verification only" dependency (built in parallel on disjoint files, gates judged after the dependency merges, not parallel under the rule). S2-T14, S2-T15, S2-T16 and S2-T17 now depend on "S2-T10c (verification only: live node gates)". S2-T10c's Parallel line keeps only S2-T19 and names the four as verification-only dependants |
| MINOR 2: rule 5's W8 offset check does not fit `canvas-node-spec`, a spec sheet with its own grid | Accepted | §3 rule 5 reports W8 findings only on `canvas-full-pipeline` and `canvas-app-view`; on `canvas-node-spec` the offsets are recorded with no finding |
| MINOR 3 (optional): live edges and the space between nodes lose their only live visual gate | Accepted | S4-T22 gates a canvas body diff ≤ 2 % on live-seeded `canvas-full-pipeline`: reference artboard against the live shot moved by the common `(dx, dy)`, clipped to the part visible in both (rule 6), with content masks moved; `offset mismatch` when nodes do not share one offset; anything drawn that no task builds is a plan gap, never masked. S4-T22 Files gain `measure-regions.mjs`, `regions.sh` and the test. §3 and S2-T18 state that edges between nodes are gated by unit and C3 tests only until then |
| MINOR 4: S2-T19 may change the live viewport that rule 4 needs at scale 1 | Accepted | S2-T19's acceptance: a fixture spec asserts scale 1 on the live-seeded `canvas-full-pipeline` and `canvas-app-view`, and once S2-T10c is merged `--live` does not exit 1 for scale |
| Owner rule (LEDGER 2026-11-29): no agent launches Electron; e2e and live-app behavior specs are "not run (owner rule)" until a background-only test Electron is proven | Applied (superseded by the skip-e2e owner rule, next section: no deferred list) | New §3 paragraph: which runs are stopped (e2e, `e2e:perf`, `e2e:packaged`, specs using `launchApp()` from `tests/behavior/live-app.ts`) and which keep running (`pnpm verify`, fixture behavior specs, headless visual scripts including `measure-regions.mjs --live`). Every Electron acceptance line is conditional on the proof; until then the spec is still edited and typechecks, each assertion is carried by a named headless check (renderer unit test, core test, or a `<ID>-<slug>.fixture.spec.ts` on `&source=live`), and app-only assertions are listed as deferred. The orchestrator keeps the deferred list in the LEDGER and runs it once when Electron is proven. S2-T11a, S2-T11b, S2-T12, S2-T13, S2-T14, S2-T15, S2-T16, S2-T17, S2-T18, S2-T19, the S2 and S4 exits, S5-T21 and S7-T05 name their replacements; §5 and §7 updated. Rows after S2 not named here follow the §3 rule |

### Review 2 of Build amendment 3 (`docs/redesign/reviews/plan-amendment-3-review-2.md`) and the skip-e2e owner rule

| Finding | Decision | Change in this plan |
|---|---|---|
| MAJOR 1: the §3 behavior command still launches Electron. `playwright.behavior.config.ts:8` has no `testIgnore`, live spec titles start with the same IDs, so `--grep "C1"`, `"C3"`, `"M4"` or a bare `behavior` run a `launchApp()` spec | Accepted (the reviewer's first fix) | New task S2-T10d owns the mechanism: the behavior config puts every spec file that imports `./live-app` or `_electron` in `testIgnore` unless `KINE_LIVE_APP=1`, found from the sources, not from a list. Checking the sources found more app-launching tests than §3 named. `C7-live-lod-script-scenes`, `G8-window-min-and-bounds` and `H10-hover-proxy-cap` call `_electron` directly. Since the S2-T10 merge, `G6-home-tab-not-closable` and `M8-panel-dialog-instant` mix a `launchApp()` test with fixture tests. A per-file ignore would drop those fixture tests, so S2-T10d first moves the app-launching tests into `.app.spec.ts` files, unchanged. §3 now names all eight files. The §3 command drops the test-mode Electron build. Until S2-T10d merges, agents use the LEDGER's mandatory `grep -LE` command. S2-T10d tests the default `--list`, the ID greps and the flag. It also ports the C7, G6 and M8 live checks to live-seeded fixtures, and S2-T11a extends the M8 port to the scene panel. H10 moves to a `GenerationCard` unit test (S2-T15), and G8 to `window-state.test.ts` plus §9 "Not covered" |
| MAJOR 2: the headless replacements name live seeds that do not exist (`scene-approve-confirm`, `scene-approved`, `canvas-node-spec`), and no task owns them (`seed.ts:126-133`, `seed.test.ts:10`) | Accepted (the reviewer's second fix: each seed goes to the first task that needs it) | S2-T11a: the `scene-review` seed selects S05 through the existing `LiveSeed.selection` (corrected by review 3 MINOR 1). Its live gate needs the open panel, which no task had seeded before. S2-T11b: `ui.approveSceneId` through a `LiveSeed.ui` partial that `LiveFixture` merges without overwriting `selection` or `rightPanel`, plus the `scene-approve-confirm` and `scene-approved` seeds. S2-T17: the `canvas-node-spec` seed with the six sheet-section nodes. Each task's Files list `seed.ts` and `seed.test.ts`, and each extends the key list and parses the new seed with the schema. §3 rule 1 makes a missing seed a plan gap. S5-T11a and S5-T15, which had the same gap for Home, gain the seed files too. Two rulings follow from the seed data. (a) `canvas-node-spec` node-state specimens cannot be seeded (there is no `planned` state, `events/node.ts:5`), so §3 rule 4 gets a spec-sheet exception: lines are written for the first N reference indices, and the rest are `not-rendered`. (b) The live-seeded "video card states" region is dropped, because live cards render only inside a Shots strip and the drawn states repeat shot ids. The static region stays gated. Per-state `GenerationCard` tests then assert that the live card passes `VideoCard` the same props as `CARD_STATES`. W24 runs on the static fixture, and C13 on the live-seeded `canvas-full-pipeline`. The open add-variant menu is diffed static only. S2-T15 no longer depends on S2-T10c |
| MINOR 1: `regions.sh -l` cannot tell outside the viewport from `not rendered` | Accepted (the reviewer's fix) | `.live.txt` gets one `<name> not-rendered` line per missing region, and `regions.sh -l` prints `<name> not rendered` with no crop and no percent. S2-T10c tests both |
| MINOR 2: the canvas body box may not be a rectangle | Accepted (masking, not the largest rectangle, so no body area is lost) | S4-T22: the box is the artboard intersected with the moved pane, which is one rectangle. Overlays over the pane are `bodymask` lines, masked in both crops as in rule 3. A synthetic test covers an overlay in the middle |
| Owner rule (LEDGER 2026-11-29): "skip e2e and build the product faster (code review and verification will be kept)" | Applied; replaces the "deferred until proven" wording of the previous review | §3 rule: e2e and app-launching specs are not run, written or extended for the rest of the run, and there is no deferred list or later batch. `pnpm verify`, both design lints, fixture behavior specs, the visual diffs, code review and per-task and slice verification stay. Each assertion keeps its headless replacement (rule 1). A spec is edited only for typecheck or a task's grep (rule 2). What no check covers is written "not covered (owner rule: e2e skipped)" and listed once in §9 (rule 3). Updated: S2-T11a to S2-T19 (relaunch steps become close-and-reopen core tests in S2-T11a and S2-T13; the S2-T13 e2e scenarios are marked not built), the S2 and S4 exits, S5-T09, S5-T21 (now core scenarios and a benchmark), S7-T03, S7-T04, S7-T05, §5 and §7 |

### Review 3 of Build amendment 3 (`docs/redesign/reviews/plan-amendment-3-review-3.md`, VERDICT: APPROVED)

| Finding | Decision | Change in this plan |
|---|---|---|
| MINOR 1: S2-T11a adds a `ui` seed part that duplicates the existing `LiveSeed.selection` (`seed.ts:13-14`); merged after `LiveFixture.tsx:20` it leaves `rightPanel: null`, so the panel stays closed | Accepted (the reviewer's fix) | S2-T11a sets the existing `selection: { kind: 'scene', id: <S05> }` on the `scene-review` seed, adds no `ui` part and does not change `LiveFixture.tsx`. S2-T11b adds a `LiveSeed.ui` partial for `approveSceneId` only, merged by `LiveFixture` after `selection` and `rightPanel` without overwriting either; its seeds select through `LiveSeed.selection`. §5 and the review-2 row in this section say the same |
| MINOR 2: per-state `GenerationCard` prop equality with `CARD_STATES` cannot hold for `poster` and `avatars` (fixture placeholders, `canvas-data.ts:188, :166`) | Accepted (the reviewer's fix) | S2-T15 asserts equality on every prop except `poster` (asserted present on the states that draw one) and `avatars` (asserted absent until S4-T07). S4-T07's acceptance flips the `avatars` assertion to present |
| MINOR 3: the static "video card states" region has no measured box (`regions/canvas-node-spec.txt` has only `k-node--*` lines; `REGION_CLASSES`, `measure-regions.mjs:33-43`, has no card selector) | Accepted (the reviewer's first fix, scoped to one screen) | S2-T15 Files add `measure-regions.mjs` (a per-screen extra selector list, `canvas-node-spec: ['k-vcard--*']`, expanded as `k-node--*` is, so no other screen's regions file gains card lines), `measure-regions.test.mjs` and the regenerated `regions/canvas-node-spec.txt`. The region gate is the per-card `k-vcard--<state>` boxes (the `k-vcard--selected` modifier line is not gated). S2-T15 now depends on S2-T10c in file order only, since both edit `measure-regions.mjs` |
| MINOR 4: `--list --grep` with no matching fixture test exits 1 with `No tests found` (`runner/index.js:6761-6769, :7239`) for `G8`, `H10` and, before S2-T19, `C1`; `_electron` is also exported by `@playwright/test` | Accepted (the reviewer's first fix: accept zero tests) | S2-T10d acceptance treats `No tests found` with exit 1 as the pass for those greps, recorded in the verification file with proof that no app-launching test is listed. The mechanism matches the `_electron` import from `playwright` or `@playwright/test` |
| MINOR 5: stale line cites | Accepted | §3 and S2-T19 now cite `C1-zoom-range.spec.ts:22` (C1 test) and `:47` (M4 test) |
| Note: the `R/store/index.ts` "`ui.selection` kind `scene`" item in S2-T11a Files is already done by S2-T10 (`store/index.ts:55-58`) | Not changed (the reviewer calls it harmless) | None |

### Build amendment 4 (S2-T10c verifier, off-screen finding, during S2; S2-T10c built as `1b0cbd7`, S2-T19 as `5a5bcaf`, `8092b9c`, `d229da9`)

| Finding | Decision | Change in this plan |
|---|---|---|
| S2-T10c verifier (`docs/redesign/verification/S2-T10c.md`, off-screen finding; LEDGER 2026-11-29): the live zoom-1 view `60,80` (`R/fixtures/live/LiveFixture.tsx:15`, S2-T19) is the same on every canvas screen, so on `canvas-app-view` and `scene-review` the Scenes and Shots nodes fall right of the pane and are flagged `off screen` (rule 6). The references pan their canvas per screen (`left:-1604px;top:-150px` on `canvas-app-view`, `left:-1100px;top:60px` on the three scene screens), and `.k-canvas` clips at the pane (`bundle.css:198`). So the reference shows some nodes only in part, while the committed boxes are clipped to the artboard only. No rule covered a per-screen opening view or a partly shown node | Accepted. Ruling: (1) the opening view is data. The static measure script writes `regions/<screen>.view.txt` from the reference DOM (`view`, `pane`, `over`), and the live fixture opens at that `view` at zoom 1, with no typed value. (2) A partly shown node is gated on its visible part: the reference box cut to the reference pane against the live box cut to the live pane, with every over-pane box masked in both crops. "Record, do not gate" was not taken, because the Shots strip is most of what `canvas-app-view` and the scene screens draw, and at matched framing the visible parts are pixel-comparable (`dx dy` = `0 0`). A node the reference does not show at all is `hidden` and not gated on that screen (it is gated on `canvas-full-pipeline`). If the live node shows on such a screen, it fails with `framing mismatch` | New §3 rule 7, with the planner's measurements of the reference panes (headless Chromium on the reference HTML) and the expected classes. New task S2-T10e owns the view files, the classes in `--live` and `regions.sh -l`, the fixture's opening view (`R/fixtures/live/view.ts`, with a stated `LiveSeed.viewport` fallback), and the check of the C1 (with its M4 assertions), C4, G6 and M8 fixture-spec coordinates. Under this session's owner rules, nothing is run in Playwright or Electron and no build runs in verification. S2-T11a, S2-T11b, S2-T14, S2-T17 and S2-T18 depend on S2-T10e for verification (S2-T11b also for file order) and say how their node regions on those screens are judged. S2-T13 states that it has no live node gate, so this amendment does not block it. S4-T06, S4-T22, the S2 exit, §5 and A-17 cite rule 7. `canvas-full-pipeline` is unchanged (its view equals today's `60,80`, and every region is full) |

### Review of Build amendment 4 (`docs/redesign/reviews/plan-amendment-4-review.md`, CHANGES REQUIRED): all 8 findings accepted

| Finding | Decision | Change in this plan |
|---|---|---|
| MAJOR 1: `dx dy` is the raw live origin minus the artboard-clipped reference origin (`measure-regions.mjs:13, :111, :228, :242`), so `k-node--shots.0` on `canvas-app-view` (R `276 0 828 214`, live `276 -106 828 320`) gets `dy` −106, and S2-T10e's "`0 0` on every node line" cannot be met | Accepted (the reviewer's fix) | §3 rule 7 defines a *framed screen* (view file `pane` not the whole artboard: `canvas-app-view` and the three scene screens; `canvas-full-pipeline` is not framed and is unchanged). On a framed screen `--live` clips the live box to the screenshot with the same `clip()` before subtracting `R`, and writes the clipped box. S2-T10e's test names `k-node--shots.0` as the proving case, with its expected line |
| MINOR 1: `.k-zoom` is not in the §3 over-pane list, yet S2-T10e expects `k-zoom` `over` lines | Accepted | `k-zoom` added to the §3 outside-viewport list, citing `OVER_PANE` (`measure-regions.mjs:189`) and the S2-T10c verification |
| MINOR 2: an offset along an unclipped axis is "reported" in rule 7 but a failure in S2-T11a/T11b and unstated elsewhere; `hidden` lines drop the box | Accepted (the reviewer's fix) | §3 rule 7: on a framed screen, \|dx\| or \|dy\| > 1 px on any full, partial or hidden line sets `framing` and fails with `framing mismatch`; this replaces rule 5's W8 finding on `canvas-app-view` (rule 5 says so). `hidden` lines keep `x y w h dx dy`. S2-T11a, S2-T11b, S2-T14 and S2-T18 state it; S2-T17 and S4-T22 already fail on `framing mismatch`. S2-T10e tests a 2 px pan on full, partial and hidden lines |
| MINOR 3: `regions.sh -l` with a missing file silently falls back to reference-box crops (`regions.sh:53`) | Accepted | S2-T10e: `-l` with a file that does not exist exits 2 and names the path; a test asserts it |
| MINOR 4: file order between S2-T10e and S2-T15 (`measure-regions.mjs` and its test) and S2-T17 (`seed.ts`/`seed.test.ts` on the fallback path) is not stated | Accepted | S2-T15 Depends on adds S2-T10e (file order). S2-T17 adds the fallback file order, as S2-T11a has. S2-T10e Parallel lists both as not parallel |
| MINOR 5: "intersects" must mean positive area, or `k-detail` and `k-inspector`, which share the pane's edge, would give `over` lines | Accepted | §3 rule 7 states that intersect and touch mean an overlap of positive area; the Full class says "intersects no `over` box". S2-T10e tests that an edge-sharing box gives no `over` and no `overmask` |
| MINOR 6: S2-T14 leaves `scene-approved` ungated by citing S2-T11b, which is verified earlier | Accepted (the reviewer's first fix) | S2-T14 gates the full Scenes region on `scene-approved` at ≤ 2 %; the Shots and Sheet regions stay recorded, and the full screen is gated again by S4-T22 |
| MINOR 7: there is no M4 fixture spec on `canvas-app-view`; the M4 assertions sit in `C1-zoom-range.fixture.spec.ts` | Accepted | S2-T10e and the Build amendment 4 log row now say "C1 (with its M4 assertions), C4, G6 and M8" |

Under this session's owner rules (LEDGER 2026-11-29), this revision adds no Playwright run, no Electron launch and no verification build. S2-T10e's verification gate is unchanged.

### Build amendment 5 (S2-T11a verifier FAIL, during S2; S2-T11a built as `c8fb34c`)

Source: `docs/redesign/verification/S2-T11a.attempt1.md`, fixes 4 to 9 (plan gaps). Fixes 1 to 3 are builder defects (the selected row, the row-press unit test that kills both surviving mutants, and bold sluglines and cues in the panel's scene text) and are handled in the S2-T11a fix commit, not here. Rules for this amendment: no design, copy or data that the sources do not draw is invented (no row cap, no "N more" row, no undrawn shots). Every region excepted now names the task that gates it later, and the 2 % threshold is unchanged.

| Finding | Decision | Change in this plan |
|---|---|---|
| Fix 4: the live Scenes node on `scene-review` is 410 px tall against 446 px (`size mismatch`). The reference draws six rows, a muted "58 more scenes" row (36 px) and the footer "64 scenes · 1 of 64 all approved", and no source defines a row cap or an "N more" row. S2-T11a also keeps "Create videos" on S04 while gating Scenes ≤ 2 % on a screen that draws "Generate videos", and its own canvas-full-pipeline clause says Scenes reaches ≤ 2 % only in S2-T14. The same 36 px gives the `framing mismatch` on `canvas-app-view`'s hidden Scenes line (304 against 340) | Accepted. The long-list presentation is owner question U31 (new §8.1 row), with the safe default of one row per scene as built. The Scenes region is cut into measured parts (head, each row, foot), so the missing row and S04's button are excepted by name and do not hide the other rows. The footer count is a total over 58 scenes the reference does not draw, so it carries a live-only `count` mask and its live string is unit-tested. Size checks subtract `not-rendered` parts, which clears the `canvas-app-view` hidden-line mismatch without loosening the framing check | §3 rule 8 (parts, count rule, size checks, `count` masks). New task S2-T10f builds the tooling. S2-T11a gates `scenes-head.0`, rows 0, 1, 2, 4 and 5 and `scenes-foot.0`, and excepts row 3 (S2-T14) and row 6 (U31). S2-T11b does the same on its two screens. S2-T14 gates canvas-full-pipeline Scenes by parts and `scenes-row.3` on the three scene screens. S2-T18 keeps the parts ≤ 2 %. S4-T22 prints row 6 while U31 is open. §8.1 U31, §9 |
| Fix 5: the Shots partial regions on `scene-review` are 114 px against 320 px, because no task seeds shot cards. S2-T15 has no `seed.ts` and no live node gate, and S2-T18 assumes ≤ 2 %. The same holds for the canvas-full-pipeline Shots gates in S2-T04b (target "met in S2-T15"), S2-T14 (S03 preparing), the S2 exit and S4-T08 (S02) | Accepted. S2-T15 owns the shot-card seed: exactly the cards `SHOTS` draws (5, 5 and 3), with S03 `preparing`. The S01 and S02 head and footer counts get `count` masks, because the undrawn shots are not invented. What can be gated, and when: S03 in S2-T15 (preparing cards; it depends on S2-T14 for the Preparing node). S01 and S02 in S4-T09, because they draw approved cards (S4-T09), avatars (S4-T07) and a waiting card with its link (S4-T08). Until then they are recorded. S4-T08's "live-seeded canvas-node-spec Waiting card" contradicted review 2 of Build amendment 3 (MAJOR 2: no live card specimens), so it becomes static. Its S02 gate moves to S4-T09 | S2-T15 Files (seed), Depends on (S2-T10f, S2-T14, S2-T11b) and Acceptance (S03 gated, S01 and S02 recorded, count unit tests). S2-T14 records S03. S2-T18 depends on S2-T15 and gates only S03 among the Shots. S2-T04b target pointer, S2 exit, S4-T08, S4-T09 (S01 and S02 gated; the elapsed clock and SH02's drawn selection are stop-and-report, not masks). S2-T11a and S2-T11b record the Shots regions |
| Fix 6: "Edit with Claude" is exempt in S2-T11a, but no box exists for it, so the exemption cannot be applied to `k-detail.0` | Accepted (split, not mask). `k-detail` is cut into parts: `detail-head`, `detail-section.0` to `.5` and `detail-foot`. Their live boxes are measured too, because a wrapped heading moves everything below it. `detail-section.5` is "Edit with Claude": `not rendered` until S4-T06, under the first-N count rule | §3 rule 8, S2-T10f (selectors, a test that `detail-section.5` reads "Edit with Claude"). S2-T11a and S2-T11b except it, and S4-T06 gates it. S4-T06's full-screen gate moves to S4-T22, because Shots S01 and S02, the outline and the minimap land after S4-T06 |
| Fix 7: U29 (scene name) lives only in the LEDGER. The reference titles the row and the panel "S05 · Night crossing" and shows the slugline separately. The live heading is the slugline and wraps | Accepted. U29 is now a §8.1 row, and it is an owner question: a name needs a data-model change and a source for the name, and no source gives either. Safe default as built: the slugline stands in (`scene.detail.name` = slugline, S2-T08). Gates: the selected row's title is one `nowrap` line in a fixed 52 px row (`bundle.css:244, :247`), so a live-only `u29` mask on its measured box changes nothing else. The panel heading (`detail-head.0`) and the approve dialog title (`dialog-part.0`), which wrap, are recorded with their strings unit-tested, and their followers are compared at their live boxes. The whole panel, the whole dialog and the scene screens' full screens are recorded while U29 is open. S4-T22 prints these exceptions, and the task that builds the answer gates them | §8.1 U29 (Limits: S2-T08, S2-T11a, S2-T11b, S2-T14, S4-T06, S4-T22), §3 rule 8 `u29` masks, S2-T10f (`u29` lines), S2-T11a, S2-T11b, S2-T14, S4-T06, S4-T22, A-17, §9 |
| Fix 8: the reference panel draws placeholder silhouettes. The live panel loads `app-media://`, which the fixture server does not serve, so the thumbnail boxes, and every row below them, have no defined size. Card posters have the same problem (compare S2-T15's `poster` ruling, review 3 MINOR 2) | Accepted (fixture-served placeholder, not a mask). A mask would hide the image and still leave the layout below it undefined. Prop equality alone would drop the live panel gate. The live fixture therefore serves the reference's own placeholder as the media: `LiveSeed.media` maps the seeded asset ids, and `LiveFixture` installs an `imageUrl` override that returns a `data:` SVG of the placeholder at its drawn size, with token colours from computed styles. Without the override, `imageUrl` is unchanged. The override is dev and test only, as the stub port is. No placeholder pixel is invented: they come from `scene-data.ts` and `canvas-data.ts`, which copy the references | §3 rule 8, S2-T11a Files (`media.ts`, `LiveFixture.tsx`, `imageUrl` hook, seed `media`) and Acceptance (unit tests; thumbnails gated unmasked), S2-T11b (`media` for its seeds), S2-T15 (posters), §5, A-17 |
| Fix 9: `k-tree` and `k-minimap` on the scene screens are above 2 % even in the static baseline (`baseline.md`: `k-tree.0` 2.31 %, `k-minimap.0` 19.76 % and 12.52 %), and their content belongs to S4-T15 and S4-T16. S2-T11a, S2-T11b and the S2 exit do not except them | Accepted. Both are recorded on the three scene screens through S2. S4-T15 and S4-T16 gate them there (live ≤ 2 %, and the static baselines brought to ≤ 2 % under the S1-T04 rule) | S2-T11a, S2-T11b and S2 exit name the exceptions. S4-T15 and S4-T16 Acceptance add the scene screens |
| Consequence for the S2-T11b full-screen gate. With U29 open and the Shots cards, outline and minimap still to come, the `scene-approve-confirm` and `scene-approved` full screens cannot reach ≤ 2 % in S2 | Accepted. They are recorded in S2-T11b, and their parts carry the gate. S4-T22 gates the full screens, and while U29 is open it prints them as exceptions, as it already does for the Script footer while S4-T21 is blocked | S2-T11b, S2 exit, S4-T22 |
| The S2-T10e verifier's follow-up (LEDGER 2026-11-29: no test that a node in the pane overlapping an over-pane box is `partial`) | Accepted. The test goes to the tooling task | S2-T10f Acceptance |

**What S2-T11a must now do to pass (beyond its builder fixes 1 to 3).** (a) Add the placeholder media (revised by its review): `R/fixtures/live/media.ts`; one media resolver hook in `R/cards/GenerationCard.tsx` that `imageUrl` (`:254`) and `mediaUrl` (`:252`) both consult; its installation in `LiveFixture.tsx`, after decoding every seeded media URL; and `LiveSeed.media` for every asset id the `scene-review` panel shows (five). Add unit tests for both URL paths with and without the override, the grep check that only `R/fixtures/` calls the setter, and a `seed.test.ts` check that every shown asset has a `media` entry. (b) Add a unit test of the live Scenes footer string for the seed. (c) Be re-verified after S2-T10f merges, against the gate list in its Acceptance: parts, `-k` masks, and the named exceptions. It needs no new seed rows and no row cap, and the scene name stays the slugline (U29). The verifier's minor about the typed `height: 84` frame for an unlocked look in `ScenePanelLive.tsx` stays with the builder fix list. With the placeholder media every seeded look is locked, so the gate does not cover that branch.

Under this session's owner rules (LEDGER 2026-11-29), this amendment adds no Playwright run, no Electron launch and no verification build. The planner measured nothing new. Part counts (seven `.k-srow`, six `.k-section` in each scene panel, one `k-srow--selected` on each scene screen) were read from the reference HTML. Boxes come only from S2-T10f's measure run.

### Review of Build amendment 5 (`docs/redesign/reviews/plan-amendment-5-review.md`, CHANGES REQUIRED): all 15 findings accepted

The U29 and U31 rulings and the no-invention rule are unchanged.

| Finding | Decision | Change in this plan |
|---|---|---|
| M1: with U29 open, the scene screens' full-screen gate became "printed and not gated", so the title bar, the status bar, the sidebar and the canvas body (including the edges S2-T18 defers to S4-T22) lost their only gate | Accepted | §3 rule 8: full screens stay gated. While U29 is open, the measured `k-detail.0` box, and on `scene-approve-confirm` the `k-dialog.0` box, is masked as a screen-fixed box. Their parts carry the gate inside those boxes. Updated S4-T22, U29, A-17 and the S2 exit |
| M2: posters use the private `mediaUrl(…, 'poster')` (`GenerationCard.tsx:252, :393`), not `imageUrl`. `VideoCard`'s `poster` is `{color, shade}`, and `POSTER` holds fixture hexes | Accepted | One media resolver that both `imageUrl` and the poster `mediaUrl` consult (S2-T11a builds it, S2-T15 routes the posters through it, with unit tests for both paths). Poster colours come from the fixture data `POSTER` and `POSTER_SHADE`; only the silhouette fill reads a token. Updated §3 rule 8, S2-T11a, S2-T15, A-17 and the S2-T11a work list |
| M3: `ScenePanelFixture.tsx` draws an empty canvas, so the static scene-screen parts, `k-tree.0` and `k-minimap.0` cannot pass | Accepted (the reviewer's second option; no fixture content is invented) | Scene-screen parts are gated live-seeded only, and their static percents are recorded. S4-T15 and S4-T16 drop "static brought to ≤ 2 %" for the scene screens. Updated §3 rule 8, S2-T11a and the S2 exit |
| M4: S4-T06 gated `detail-section.5` only on `scene-review`, so the exception on the confirm screen had no gating task, and `stub-client.ts` was missing from S4-T06's Files | Accepted | S4-T06 gates `detail-section.5` on `scene-review` and `scene-approve-confirm`. The confirm seed inherits the exchange, and `stub-client.ts` is added to S4-T06's Files. Updated the S2 exit |
| M5: the live S01 and S02 gate needs avatars, approved takes, posters, a selected SH02 and a fixed clock, but S4-T07 and S4-T09 list no seed or fixture files | Accepted (the clock-override option) | S4-T07 Files: `seed.ts` and `seed.test.ts` (avatar rows; stop-and-report if the snapshot cannot carry them). S4-T09 Files: `seed.ts`, `seed.test.ts` and `LiveFixture.tsx` (approved takes with posters, SH02 selected through `LiveSeed.selection`, and a `now` override installed from a seed `clock`, unit-tested without it). Its stop-and-report now covers only a selection that sends a node `off screen` |
| MINOR 1: "six locked asset ids" | Accepted | Now "every asset id the panel shows (five)" in §3 rule 8, S2-T11a and the work list |
| MINOR 2: the guard does not keep fixture code out of the release build | Accepted | The citation is corrected: release exclusion is `App.tsx:11`, and `guard.sh` only excludes `/fixtures/` (`:9`). S2-T11a adds a grep check that only `R/fixtures/` calls the setter |
| MINOR 3: the `count` livemask test covered `canvas-full-pipeline` only | Accepted | The S2-T10f test also covers the three scene screens and `canvas-app-view` |
| MINOR 4: all five references draw the scenes ghost row, which is not built under U31 | Accepted | New live-only mask kind `u31` (the measured `.k-ghost` box), printed by S4-T22. Updated the U31 row, the S2-T10f Files and test, and A-17 |
| MINOR 5: S2 exit wording | Accepted | The whole Scenes region is "recorded", and only `scenes-row.6` is `not rendered` |
| MINOR 6: S2-T10f and the unmerged S2-T11a commit both edit `tests/visual/README.md` | Accepted | Merge order: S2-T10f first, then S2-T11a is rebased onto it, keeping both edits |
| MINOR 7: U30 is still LEDGER-only, and the table jumps from U29 to U31 | Accepted | U30 added to §8.1 (safe default: not guarded, as built by S2-T09) |
| MINOR 8: a `data:` image decodes asynchronously, and `shot.mjs` does not wait for it | Accepted | `LiveFixture` decodes every seeded media URL before it mounts. `measure-regions.mjs --live` exits 1 on an `img` that is not `complete` (S2-T10f test; S2-T11a acceptance) |
| MINOR 9: in S2-T11b, the `.4` selected-row wording holds only on `scene-approve-confirm` | Accepted | The gated list is split per screen. On `scene-approved`, `scenes-row.3` is the selected row (with its `u29` mask), gated by S2-T14 |
| MINOR 10: the row recipe for S03's preparing cards | Accepted | S2-T15's seed uses the same row recipe as its `preparing` unit test |

| Re-review N1: nothing owns drawing the live poster image; `VideoCard`'s `poster` prop is `{color, shade}` (`VideoCard.tsx:29`, drawn `:72-76`) | Accepted | S2-T15 Files add `R/canvas/design/VideoCard.tsx` (props only: an optional poster image source drawn inside `.k-poster`), and its unit test asserts that the live card passes the resolved URL |
| Re-review N2: S2-T11a's setter grep contradicts its unit tests, which call the setter outside `R/fixtures/` | Accepted (exclude test files) | The grep runs with `--exclude='*.test.*'`. Tests may install the override directly |

**Updated work lists.** *S2-T11a* (beyond builder fixes 1 to 3): `media.ts`; one resolver hook consulted by `imageUrl` and `mediaUrl`; `LiveFixture` decodes the media and then installs the hook; `LiveSeed.media` for the five panel assets; unit tests for both URL paths with and without the override; the setter grep check; the `seed.test.ts` media check; the Scenes footer string test; re-verification after S2-T10f, with the static scene-screen parts recorded. *S2-T10f*: parts, the first-N rule, live boxes for `k-detail` and `k-dialog` parts, size checks that subtract `not-rendered` parts, `livemasks.txt` with the `count`, `u29` and `u31` kinds, `regions.sh -k`, the `img`-complete check, the `classifyFramed` partial test and the README. It merges before S2-T11a.

### Build amendment 6 (handoff update 2026-11-30: setup, Providers, Skills)

Source: the owner's handoff update `fd0c6d4` (`H/CHANGELOG.md`): 13 new reference screens, `H/design/docs/onboarding-setup.md` (O1–O8), `providers-and-skills.md` (PV1–PV7, SK1–SK5), `behavior-and-motion.md` §5b, new `bundle.css` classes, SCREEN-MAP rows and icons, PROMPT-2 goal 6 with SETUP_VARIANT = A and slices S1–S7, and the move of the reference styles from `REF/ds/` to `REF/ds/kine/`. Rules: no design, copy, data or provider fact that the sources do not give is invented; anything missing is a §8 row; the 2 % threshold is unchanged; amendment 5's sections are not rewritten (appended only).

| Change | Where |
|---|---|
| New slice S6 Setup, Providers and Skills: rows S6-T01 to S6-T20, with slice rules 1–9 (provider facts and key-test discovery, key handling, no automatic generation, no migration, own fixture modules, placeholders and the status bar, tab strip, owner questions, spec documents) | §4 S6 |
| Old S6 Polish renumbered S7 (S7-T01 to S7-T05; verification file `S7.md`); every `S6-Txx` reference in this plan now reads `S7-Txx`. `S6-Txx` in `ANALYSIS.md` and the review files written before this amendment means `S7-Txx`. S7 depends on S6 and its light-theme, accessibility, motion and regression scope covers the S6 screens and IDs | §4 S7, §7, §9, S4-T22 goal |
| Goal 5 (setup, Providers, Skills) added; polish is goal 6; setup variant B out of scope | §1 |
| S6 fixtures and behavior specs | §5 (appended paragraph) |
| No migration in S6 | §6 (appended bullet) |
| S6 risk row | §7 |
| Owner questions Q20–Q30 and C-7, Unspecified U32–U47 (U30 is amendment 5's) | §8.1 (appended) |
| A-19 to A-26 (A-20 withdrawn) | §8.2 (appended) |
| O, PV, SK and the new screens | §9 (appended rows and paragraph) |
| New row S5-T09b (status bar: provider labels, free disk space, running generations; U40, U41; seeded values and a DOM-text check, no mask); S5-T11a depends on it; S5-T11c and S5-T15 run its check on Home; the S5-T16 to S5-T20 rows gain a "Key test" line | §4 S5, §8.1 |
| Reference styles moved to `REF/ds/kine/` (hotfix HF-ds-path, `e222dc8`, already merged; `measure-regions.mjs` uses `DS_DIR = REF/ds/kine`) | S1-T04 "Styles routed in" bullet and the cycle 1 M5 row, prose only |

**Conflicts with the spec and decision log** (the handoff wins for UI and behavior, DL-49; S6-T02 records them through `kine-spec-change` mechanics before code depends on them):

| # | Spec or DL | Handoff | Ruling in this plan |
|---|---|---|---|
| C-1 | `docs/spec/13-ui.md:35-46`: six steps including Default models and Done with "Create a project"; Claude Code Skip turns LLM steps off; auto-advance | Welcome, Claude Code, Providers, Storage, Ready (O flow); Claude Code required (O2); Skip for now skips the whole setup (O3, A) | Handoff flow; Models and create-project removed (U32); no per-step Claude skip; S6-T02 DL row, S6-T10/T12 rewrite §2 |
| C-2 | `13-ui.md:40` and spec 05: BytePlus, Kling, MiniMax, Google, OpenAI | BytePlus, Kling, MiniMax, Higgsfield | Owner question Q24; supported = registered adapters (S6 rule 1) |
| C-3 | `docs/spec/11-skills.md`: `applies-to`, starter skills copied and editable, defaults per step, folder or zip import, version history UI | Used for (two scopes), built-ins read-only with Duplicate, an enable switch, import from "a file", no history UI; format Unspecified | UI rules settled; format, "Used for" field, built-in text, import format and order are owner questions Q20–Q23, Q28 (review M1) |
| C-4 | `13-ui.md:55`: Providers and Skills are sections of the Settings tab | Both pages open from the sidebar (`providers-and-skills.md`); `app-shell.md:11` still lists a Settings tab, which no reference draws | Pages from the sidebar (S6-T13, S6-T15); Settings tab not built (Q25) |
| C-5 | `docs/spec/09-offline-errors.md:66` banner "BytePlus: out of credits. N cards waiting. [Open key settings] [Resume]" | `REF/providers-list.html`: "Kling is paused: out of credits. 3 jobs are waiting." with Resume only | Reference copy (S6-T14); spec row updated |
| C-6 | `docs/spec/13-ui.md:44` / O tests: `onboarding.complete` at Done | Open Kine on Ready; Skip for now leaves setup incomplete | Same command at Open Kine; Skip does not call it (Q26) |
| C-7 | `docs/spec/09-offline-errors.md:44` (`permission_denied` pauses the provider) against `:84` (it fails the attempt) | PV4: "Out of credits or an invalid key pauses that provider only" | Default PV4 with `:82-84` (pause on quota and auth; `permission_denied` fails the attempt); the owner may override (review M8) |

Not a conflict: the handoff leaves the minimum free disk space Unspecified, and spec 13 §2 answers it (warn under 50 GB, U33), so the spec value is kept.

**Which conflicts the source order settles** (`AGENTS.md` item 0: the handoff's reference HTML and design docs outrank the decision log and the spec; S6-T02 applies these through `kine-spec-change` mechanics with PROMPT-2 as the owner instruction, as S2-T01 did, and asks the owner nothing):
- **C-1 settled.** The flow is stated (`onboarding-setup.md` "Flow", O2 D-tagged, the A1 to A5 references): Models and create-project steps go, Claude Code is required, no auto-advance. The stored defaults that only the Models step set are U32 (kept, no UI), which needs no decision to proceed.
- **C-4 settled.** `providers-and-skills.md` says both pages open from the sidebar. Whether a Settings tab is built at all (Q25) is a separate gap that blocks nothing: with no reference it is not built.
- **C-5 settled.** The reference banner copy wins.
- **C-6 settled.** Open Kine completes setup; Skip for now does not (O3, A-tagged, built as written per `behavior-and-motion.md` §5b). Q26 (the next launch) keeps today's rule and blocks nothing.
- **C-3 partly settled.** Settled: the Skills page UI and its drawn rules (Used for shown with two scopes, built-ins read-only with Duplicate, the enable switch, explicit Save, an Import button that takes a file). **Owner needed** (review M1: an item the handoff marks Unspecified is an owner question even where the spec answers it; the spec's answer is the proposed default): Q20 the storage format and versioning, Q21 the "Used for" field, Q22 the built-in skills' text (blocks nothing; none ship), Q23 the import format, Q28 the order when several skills apply, and Q29 which step "Rewrite with Claude" means.
- **C-2 owner needed.** The handoff draws BytePlus, Kling, MiniMax and Higgsfield and calls providers "beyond" those Unspecified, so it neither adds Higgsfield with any fact nor clearly drops OpenAI and Google, which spec 05 lists and S5-T18 and S5-T19 build. Q24: does the owner keep OpenAI and Google, and does Higgsfield get research and an adapter? Until answered, the list is "providers with a registered adapter" (S6 rule 1), so S5-T18 and S5-T19 are not affected.
- **C-7 owner may override.** Spec 09 contradicts itself; the plan follows PV4 and spec 09 `:82-84` as the default (S6-T05), and S6-T02 records it as "open, default PV4".

**Order and early runs.** See the S6 "Order" paragraph (revised per review M7): may run now S6-T01, S6-T02, S6-T04, S6-T08; early once a condition holds S6-T07 (Q20, Q21 answered) and S6-T10 to S6-T12 (after S2-T11b merges); S6-T03 only after S2-T10f and never beside S4-T22; the rest after S4 or S5. Early rows edit no `docs/spec/*` file that an open row edits (rule 9, S6-T20). S6 adds no provider fact.

**Status bar items (plan gap, resolved here; revised per review M2, M3).** No row built the status bar as the references draw it: left, one item per provider with "<Provider>: no key" (`home-a-history.html`) or "<Provider>: paused" (the S6 screens); right, after `k-statusbar__spacer`, "412 GB free" and "2 generations running" (Home and S6 screens) or "1 generation running" (`canvas-app-view` and the three scene screens). Today `R/shell/live-status.ts:14-17` lists keyed providers by bare name, and `R/home/HomeScreen.tsx:88` and `R/canvas/ProjectScreen.tsx:156` pass `right: []`. New row S5-T09b builds all of it: provider labels from `provider.list` (S6-T04; U41 for undrawn states), the disk item from the existing `storage.freeSpace` query and decimal-GB formatter, the running item from a new `tracker.activity` query (definition U40). Its live gate seeds the drawn values in the stub (`R/fixtures/live/stub-client.ts`, `seed.ts`) and checks the items as DOM text, because a region diff cannot see them (`docs/redesign/verification/S2-T10.md:25, :49`); no mask. S5-T11a depends on S5-T09b; S5-T11c and S5-T15 run the check on Home, and S6-T13 to S6-T18 on the S6 screens.

**Touch points with Build amendment 5** (revised and merged as `76e86be`, `201aefa`, `7be3753`; this amendment was rebased onto `b61ddb0`): §5, §8.1 and §9 were appended to, not rewritten (new paragraph after "Baseline protection", rows after the last §8.1 row, rows after M8 and after the home-b screen row, a paragraph after "IDs with no full task"). The S1-T04 "Styles routed in" bullet (near amendment 5's S1 hunk) changed only its `REF/ds/` paths, at the coordinator's request. §3, rule 8, A-17, S2 and S4 rows are unchanged; the S4-T22 goal line changed only "S5 and S6" to "S5, S6 and S7". The S6 rule 5 fixture exception is stated inside S6, not in §3.

Under this session's owner rules, the planner ran no Playwright, no Electron and no measurement; class and text facts were read from the reference HTML, and code facts from the files cited.

### Review of Build amendment 6 (`docs/redesign/reviews/plan-amendment-6-review.md`, CHANGES REQUIRED): all 8 majors and 14 minors accepted

| Finding | Decision | Change in this plan |
|---|---|---|
| M1: the plan decided items the handoff marks "Unspecified, do not invent" (skill format, import format, skill order); A-20 also contradicted spec 11 §5 | Accepted | Q20 (format and storage), Q23 (import format) and new Q28 (order) are owner questions with spec 11's answers as proposed defaults; A-20 withdrawn; S6-T07, S6-T09 and S6-T17 BLOCKED on them; S6-T09's acceptance follows the owner's Q28 answer; S6 rule 8; C-3 row and the source-order list |
| M2: the S5-T09b gate could not pass (the stub answers neither query, the Home fixture arrives later, the mask had no basis, a region diff cannot see the items) | Accepted (no mask) | S5-T09b Files add `R/fixtures/live/stub-client.ts`, `seed.ts`, `seed.test.ts` with the drawn values; the gate is a DOM-text check of the `.k-statusbar` items on `canvas-app-view` and `scene-review`; S5-T11c and S5-T15 run it on Home, S6-T13 to S6-T18 on the S6 screens; U40 keeps the definition only |
| M3: the left status-bar items "Kling: no key" / "Kling: paused" were not built | Accepted | S5-T09b builds the provider labels from `provider.list` (depends on S6-T04, which may run now); U41 for the undrawn rejected and untested labels |
| M4: under rule 1 no provider besides BytePlus could ever appear | Accepted | Key tests are files `C/providers/<id>/key-test.ts` found by glob (S6-T04 adds BytePlus's); S5-T16 to S5-T20 gain a "Key test" line (from the fact file, or the provider is not listed); contract test that a provider folder without one is not listed |
| M5: undrawn setup states built with no U row (unwritable folder, other disabled reasons, Ready sentences, the A4 bar) | Accepted | U42 to U45 with safe defaults; `totalBytes` in S6-T08's Data/IPC; `k-progress` in the class list and S6-T03's selectors |
| M6: O3 "always available" against only A1 drawing Skip for now | Accepted | U46 (Welcome only, as drawn), an S6-T10 unit test, A-25 updated |
| M7: "may run early" rows were not file-disjoint (visual README, spec docs, `13-ui.md`, `09-offline-errors.md`); S6-T03 was listed both ways | Accepted | Rule 9 and new row S6-T20 apply every S6 spec-doc edit after S5; S6-T01 no longer edits the visual README (moved to S6-T19); S6-T02 keeps only DL rows and `11-skills.md`; S6-T10 now edits `R/store/index.ts` (minor 12), so S6-T10 to S6-T12 wait for S2-T11b; S6-T03 is out of the early list; the S6 "Order" paragraph lists each condition |
| M8: S6-T05 silently decided spec 09's `permission_denied` conflict | Accepted | Default PV4 with spec 09 `:82-84` (quota and auth pause; `permission_denied` fails the attempt); recorded as C-7 in §8.1 and the conflict table, owner may override; S6-T05 tests both |
| Minor 1: U40 masks not applied in S5-T11c / S5-T15 | Accepted (moot) | No mask (M2); S5-T11c and S5-T15 run the DOM-text check |
| Minor 2: one `modelSummary` format against two drawn forms and a different manifest name | Accepted | U47 (manifest names on both screens; seeds carry each screen's drawn string) |
| Minor 3: "Rewrite with Claude" mapped to `studio.refinePrompt` while spec 11 §5 names `prompt.rewriteWithSkills` | Accepted | Owner question Q29, default `studio.refinePrompt`; S6-T09 blocked on it |
| Minor 4: `testAndSave` did not cover `forbidden`, `rate_limited`, `unreachable` | Accepted | S6-T04 Data/IPC: nothing saved, existing key kept, existing messages (`test-key.ts:29, :31, :33`); a unit test per outcome |
| Minor 5: a rejected key pauses jobs (PV4) but its row had no Resume | Accepted | A-26 defines the Rejected row, its banner and Resume |
| Minor 6: setup-spec "Steps are not clickable ahead of the current one; completed steps can be reopened" missing | Accepted | S6-T10 goal and unit test |
| Minor 7: setup-spec "Copy for keys and storage mechanism needs product confirmation" | Accepted | Owner note Q30 |
| Minor 8: "release build holds no S6 fixture chunk (guard.sh)" was uncheckable | Accepted | S6-T01 import-graph test (`R/fixtures/s6/imports.test.ts`) and the `App.tsx:12` lazy gate |
| Minor 9: no row created the static `setup-spec` and `providers-skills-spec` fixtures | Accepted | S6-T10 creates `setup-spec.tsx` (extended by S6-T11, S6-T12); S6-T13 creates `providers-skills-spec.tsx` (extended by S6-T14, S6-T15) |
| Minor 10: S6-T02 DL rows for open conflicts; `09-offline-errors.md:66` edited by two rows | Accepted | S6-T02 writes "open, default X" rows for C-2, C-3, C-7; `09-offline-errors.md` is edited only by S6-T20 |
| Minor 11: S6-T06's sheet-panel model list was not in its Files | Accepted | The filter is in core (`availability`); `R/sheets/GenerateSheetPanel.tsx` listed; depends on S4-T04 |
| Minor 12: Skip via `closeProject()` is reverted by the next snapshot (`app-snapshot.ts:25`) | Accepted | S6-T10 adds the session flag in `R/store/*` and `screenFor`, plus `reopenSetup()`; S6-T14 no longer edits the store |
| Minor 13: how `S6LiveFixture` opens the wizard at a step | Accepted | Rule 5: `initialStep` and `initialValues` props, passed only by the fixture |
| Minor 14: S6-T04's barrel merge order missed S5-T09b | Accepted | Added to S6-T04, S6-T07 and the Order paragraph |

Also from the review: `docs/redesign/LEDGER.md:13` still says "S1–S6" (the orchestrator's file; not edited here).
