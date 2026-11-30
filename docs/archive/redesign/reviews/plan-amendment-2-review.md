# Review of Build amendment 2 (tab-strip mask, Q19)

Scope: the uncommitted diff to `docs/redesign/PLAN.final.md` (§3 new paragraph, S2-T10, S4-T06, S4-T22, S5-T11c, S5-T15 acceptance rows, §8.1 Q19, A-17, §9 G6 row and partly-limited line, §10 Build amendment 2 row). Input: `docs/redesign/verification/S2-T10.md`. App not run.

## What I checked

- `cmp docs/redesign/PLAN.md docs/redesign/PLAN.final.md`: identical. `git diff --stat` shows the same 27-line change in both.
- Justification: S2-T10.md Ruling 1 and the title-bar attribution (2.58 % unmasked, 0.61 % with `410,0,340,44` masked, the box alone 8.36 %, left 410 px 1.94 %, right 750-1440 0.12 %). The cause is fully attributed to the reference drawing two open projects. The one-project rule is real in code: `apps/desktop/src/renderer/canvas/ProjectScreen.tsx:76`, `store/types.ts:21` (Q-1-89). `H/design/docs/app-shell.md:5` says "Each open project is a tab". Logging this as a new Unspecified item (Q19) with the safe default "as today" is correct. The plan should not decide multi-project tabs.
- The §10 row says the verifier cited a §8 row the plan did not have. I checked this: `git show HEAD:docs/redesign/PLAN.final.md | grep -i "several open\|multi-project\|one project at a time"` finds nothing, so the row is accurate.
- Which references have a title bar: grepping `docs/kine-system-design-handoff/design/reference/*.html` for `k-tab` gives the six screens named, plus `home-b-*`, which are excluded (HOME_VARIANT = A). `canvas-full-pipeline`, `canvas-node-spec` and `home-spec` have no title bar. The list of six is complete.
- Box source: `.k-tab{…min-width:170px…}` is at `H/design/components/bundle.css:78`. The brand cell is `width:240px` in `canvas-app-view.html`, `scene-review.html`, `scene-approve-confirm.html` and `scene-approved.html`.
- Mechanism: `apps/desktop/tests/visual/crop.mjs:3-28` fills masks with a flat colour in both crops. `regions.sh:18-23` passes them through. `tests/visual/README.md:49-53` has the Masks paragraph that S4-T22 extends.
- Compensating checks: G6 live spec and visual review, as reported in S2-T10.md ("G6 live", diff review, visual review).

## Findings

### MAJOR 1: the box is wrong for the two Home screens (§3, Q19, A-17, S4-T22, S5-T11c, S5-T15)

`home-a-history.html` and `home-a-empty.html` draw the title bar's brand cell at **`width:280px`**, not 240 px. The six title-bar extracts show `<div style="width:280px;flex:none;…border-right:1px solid var(--border)">` on both Home screens and `width:240px` on the four canvas and scene screens. The live code has the same split: `TitleBar` takes a `cellWidth` prop (`apps/desktop/src/renderer/shell/TitleBar.tsx:32,40`).

On Home, the tabs therefore sit 40 px to the right:
- Home (active): 280-450
- "Card Film": 450-620
- "The Last Ferry": 620-790

The fixed box `410,0,340,44` would:
- mask 40 px of the **active Home tab**, including part of its `--brand-mark` accent underline (`bundle.css:80`). The reference requires that underline, and nothing else checks it on Home. The G6 spec checks labels and close controls, not the underline.
- leave 750-790 of the third tab unmasked, so S5-T11c and S5-T15 full-screen gates can still fail for the same reason S2-T10 failed.

§3 states the box's source as "the brand cell is `width:240px`", which is true only for four of the six screens.

Fix:
- Make the mask per screen: `410,0,340,44` for `canvas-app-view` and the three `scene-*` screens, and `450,0,340,44` for `home-a-history` and `home-a-empty`.
- Better, state it as "the boxes of the reference's second and third `k-tab`", measured by S1-T04's `measure-regions.mjs`. §5 (line ~1013) says "Region boxes are measured from the reference HTML (S1-T04), never typed".
- Update §3's source sentence, Q19's default column, A-17 and S4-T22's printed mask to match.

### MINOR 1: two gated rows on the six screens are not cited (S2-T11b-row at §4 line ~367, S2 exit line ~125)

The live-seeded `scene-approve-confirm` and `scene-approved` full-screen ≤ 2 % rows, and the S2 exit line that runs them, are on title-bar screens but do not mention the mask. The S4-T06, S5-T11c and S5-T15 rows were annotated. The S2-T11a row (`scene-review` "all regions", line ~356) has no annotation either.

§3's general rule ("every full-screen diff" on those six screens) already covers all of them, so nothing is blocked. But the per-row annotation is inconsistent, and S2 builders hit these rows first. Fix: add "(tab-strip mask, §3, Q19)" to those rows, or say once in §3 that per-row citations are only reminders.

### MINOR 2: the §3 paragraph should say the masked box is not empty space in the live app

On canvas and scene screens the live active project tab sits at 410-580, inside the mask. Pixel fidelity of the live tab's label, close glyph and underline therefore rests only on the verifier's visual review. The amendment says this, which is acceptable.

Optional: add one line to the G6 live spec acceptance asserting that the project tab carries `k-tab--active` and that Home does not (and the inverse on Home). That would make the check behavioural rather than visual-only.

## Not findings (checked)

- Narrowness: on the four 240-px screens the box spans only the tab strip after Home. It stops 590 px before Share (1340) and is limited to y 0-44. The right part of the bar stays gated (0.12 %).
- Static runs stay unmasked, which is correct: the static fixtures draw both tabs.
- Removal condition: the mask is removed when Q19 is answered with multi-project tabs.
- Q19's Affects column lists S6-T05. That row needs no edit, because it runs `pnpm visual`, and S4-T22 makes that script apply and print the mask.
- No code change and no rebuild for S2-T10. Re-judging on the measured 0.61 % is sound, because that number was measured with the canvas box, which is correct for that screen.

VERDICT: CHANGES REQUIRED
