# Review: Build amendment 3 (PLAN.final.md, uncommitted)

Reviewer: independent plan reviewer (`H/agents/reviewer.md`). Input: `git diff docs/redesign/PLAN.final.md`, `docs/redesign/verification/S2-T16.md`. The app was not run. Every number below comes from a file I read or from arithmetic on them, as stated.

## What I checked

- **File state.** `git diff --quiet docs/redesign/PLAN.md` gives no change. `git show HEAD:docs/redesign/PLAN.final.md | cmp - docs/redesign/PLAN.md` gives no difference: PLAN.md is still the pre-amendment plan. `cmp docs/redesign/PLAN.md docs/redesign/PLAN.final.md` gives `differ: char 11769, line 63`. See MAJOR 3.
- **Amendment ↔ verifier.** Each §10 row maps onto a verifier ruling or fix: ruling 2 / fix 3 → §3 "Live node regions" + S2-T10c; ruling 1 (Open toggle) / fix 1 → Open inert + U28; ruling 1 (pre-approval excerpt) / fix 2 → whole-text preview with the 240 px cap; fix 4 → S2-T16 Docs line; ruling 3 → `ScriptNodeView.tsx` added to Files with `duplicate`, and `open` removed.
- **Spot-checks of cited facts (all hold):**
  - `REF/canvas-full-pipeline.html:19`: the footer is `<button class="k-btn k-btn--secondary k-btn--sm">Open</button>` with no other behavior. The `k-doc` excerpt starts `<b>INT. FERRY DECK - DAWN</b>`, which backs A-18.
  - `H/design/docs/canvas-nodes.md:23`: "Footer: Duplicate as new version, Open." Nothing more.
  - `H/design/components/bundle.css:237`: `.k-doc{…white-space:pre;overflow:hidden}`. `grep max-height bundle.css` finds nothing, so no bundle class gives a capped scroll box.
  - `git show 615f9ee:R/nodes/ScriptNode.module.css` holds exactly the `.preview{max-height:240px;overflow:auto}` rule and its "Layout the design does not cover" comment. `615f9ee:R/nodes/ScriptNode.tsx:98` wraps the preview in `${styles['preview']} nodrag nowheel`. `git grep` at `615f9ee` finds no other read-only script view in the renderer. "Existing read-only script view" therefore means the node's own preview, and the verifier's reading is right.
  - `lint-tokens.mjs` flags hard-coded font size, radius and tailwind arbitrary values, not `max-height`. Keeping the module does not break the design lint.
  - `regions/canvas-full-pipeline.txt:2` is `k-node--script.0 440 80 340 334`. `regions.sh` crops one box from both images. `README.md:11` says the same. So the gap the amendment closes is real.
- **Open inert / U28.** This is justified: no source defines Open, and the only definition was the plan's own phrase. It is narrow: the live node passes no handler, and `ScriptNodeView` already takes an optional `onOpen` at `615f9ee`. It is tested: one button, no `aria-expanded`, no command, markup unchanged. U28 is a new, unique ID with a safe default. §9 W6 and the partly-limited line name it.
- **Preview / A-18.** "As today, before and after approval" follows §1 and §8 (leave Unspecified behavior as it is). The wrapper prop is optional and absent in the static fixture, so the static Script region stays at baseline (also gated: "not raised above `baseline.md`"). The S2-T20 exception is consistent with its Goal text. The 30-line test covers both states and both classes. The bold runs follow the reference markup, and the reference draws only an excerpt, so applying them to the whole text is an extension of drawn styling, not a new interaction. A-18 records it.
- **S4-T22 full screen recorded only.** This is justified: the reference artboard has no chrome, and the live run is 5.40 % against a 5.46 % baseline (`S2-T16.md`), so the earlier ≤ 2 % gate could not be met without aligning the viewport. The live-seeded `canvas-app-view` full-screen gate stays. See MINOR 3 for what this leaves ungated.
- **Dependencies.** S2-T10c depends on S1-T04 and S2-T10b (same files; S2-T10b is verified and integrating, LEDGER). S2-T14, S2-T15, S2-T16 and S2-T17 add S2-T10c. S2-T18 reaches it through S2-T14. S2-T20 reaches it through S2-T11a..T19. No task depends on a later one.
- **Files.** S2-T10c owns only `apps/desktop/tests/visual/*`. I grepped the Files lines of S2-T11a..T20: none touches that folder, so they do not overlap. The committed `regions/*.txt`, `*.icons.txt` and `*.masks.txt` files are protected by an acceptance line.
- **Regression safety of the live crop.** Width and height stay the reference's, and a difference of more than 1 px fails with `size mismatch`. Order mismatch fails, and boxes are never reordered by hand. Content masks move with the node, and the tab-strip box stays fixed. Without `-l`, the output is unchanged (tested). Offsets go into the verification file. So node content and size regressions stay gated. Position regressions move to W8 unit tests (S2-T03 layout constants, S2-T18), which is acceptable.
- **Coverage.** No ID loses a task. Every changed row keeps its `canvas-full-pipeline` coverage, and the §9 screen row is unchanged.

## Findings

### MAJOR 1: rule 4's count check makes `--live canvas-full-pipeline` exit 1 until S4 (§3 rule 4, S2-T10c acceptance)

`regions/canvas-full-pipeline.txt` lists `k-node--idea.0`, `k-node--film.0`, `k-node--editor.0` and `k-node--planned.0`. The live seed has none of them. `fixtures/live/seed.ts:56-69` seeds only Script, Scenes, four Sheets and three Shots: Idea arrives in S4-T14, Film and Editor in S4-T13. Rule 4 says `--live` "exits 1 if … a selector's live element count differs from the reference count". 0 ≠ 1 for four selectors, so the very run S2-T10c's first acceptance bullet requires, and every gate in S2-T14, S2-T16 and S2-T17, fails before any node is compared. A builder will either stop or loosen the check silently.

Fix: say that a selector with **no** live element writes no line and is reported `not rendered` (its region is not gated until the task that renders it, as today). Exit 1 only when the live count is non-zero and differs from the reference count. Add a test for the zero-count case.

### MAJOR 2: no rule for a live box outside the screenshot or under the chrome (§3 rules 1-4)

The live viewport is set by `fitView: true` (`R/canvas/live/flow.ts:15`), so the offset depends on the live node set and the pane size. It is not tied to the artboard. With the measured offset (`dx dy` = 400,269 from Script 440,80 → 840,349) applied to the seeded positions (`fixtures/canvas-data.ts:22-35`), the Ticket sheet (`k-node--sheet.3`, reference `860 1162 280 262`) would sit at page y 1431-1693. The screenshot is 1560 px high. This is arithmetic, not a measurement. Still, nothing in the rules covers it. A crop past the image edge either errors in `crop.mjs` or compares a cut-off node, and a node under the status bar or inspector compares chrome pixels. Either way S2-T17's "canvas-full-pipeline sheet regions ≤ 2 %" becomes unmeetable or meaningless, and the cause is again the offset, the problem this amendment exists to remove.

Fix (either one):
- (a) Rule: `--live` marks a box that is not fully inside the screenshot and the canvas pane as `off screen`, and that region fails with that reason (a plan gap the builder reports, never cropped). S2-T10c tests it, and its verification file lists any such region on `canvas-full-pipeline`.
- (b) The live fixture sets a fixed viewport (no `fitView`) that puts the flow origin where every seeded node is visible.

### MAJOR 3: PLAN.md is not byte-identical to PLAN.final.md (process)

Amendments 1 and 2 updated both files (`plan-amendment-2-review*.md`: "`cmp` … identical"; LEDGER: "PLAN.final.md and PLAN.md are updated"). Here PLAN.md is unchanged and differs from line 63. Fix: copy PLAN.final.md over PLAN.md before the amendment is recorded, and confirm with `cmp`.

### MINOR 1: S2-T10c's Parallel line contradicts the Depends lines (§3 parallel definition)

S2-T10c is "Parallel: the S2-T16 fix, S2-T17 and S2-T19". But S2-T16 and S2-T17 now "Depend on … S2-T10c", and §3 allows parallel only when neither depends on the other. The note "their live node gates are judged after S2-T10c merges" states the real intent: build in parallel, verify after. Fix: write the S2-T16 and S2-T17 (and S2-T14, S2-T15) entries as "S2-T10c (verification only: live node gates)", or drop them from S2-T10c's Parallel line.

### MINOR 2: rule 5's W8 offset check does not fit `canvas-node-spec` (§3 rule 5)

S2-T15 and S2-T17 gate live-seeded `canvas-node-spec` regions "at the live node box". `canvas-node-spec` is a spec sheet: its grid (`regions/canvas-node-spec.txt`) is not a W8 layout. A live version (no seed exists yet in `LIVE_SEEDS`) would give every node its own offset and flood the verification file with false W8 findings. Fix: limit rule 5 to `canvas-full-pipeline` and `canvas-app-view`, or say that a screen whose reference is not a W8 layout records the offsets with no finding.

### MINOR 3: live edges and the space between nodes lose their only live visual gate (§3 last paragraph, S4-T22, S2-T18)

After the amendment, the live `canvas-full-pipeline` is gated only inside node boxes. S2-T18's "edge layer … in the regions that contain them" covers only the edge stubs inside node boxes. The gate it relied on at the end, the full screen, is now recorded only. This hides no number that was ever met. Still, a live edge-styling regression has no visual gate, only the C3 specs and the edge-list unit tests. Optional fix: in S4-T22, gate a "canvas body" diff. Rule 5 says the nodes share one offset, so crop the reference artboard and the live shot translated by the screen's common `(dx, dy)`, clipped to the part visible in both, and gate it at ≤ 2 %.

### MINOR 4: S2-T19 may change the live viewport that rule 4 needs at scale 1

S2-T19 owns `R/canvas/live/flow.ts` (fit view, zoom) and runs in parallel with S2-T10c. If it changes the fit options so the fixture opens at a scale other than 1, rule 4 fails every live node gate. Fix: one line in S2-T19's acceptance: the live-seeded fixtures still open at viewport scale 1.

## Notes (not findings)

- The uncommitted LEDGER change (S2-T19 row) and the untracked `docs/behavior-and-motion.md` are outside this amendment. The second one looks like a stray copy of a handoff doc at the wrong path, and it should not be committed with the amendment.
- "No `open` prop on `ScriptNodeView`" refers to the builder's boolean `open`, not the existing optional `onOpen` callback (`615f9ee:R/canvas/design/ScriptNodeView.tsx:23`), which can stay unused.

VERDICT: CHANGES REQUIRED
