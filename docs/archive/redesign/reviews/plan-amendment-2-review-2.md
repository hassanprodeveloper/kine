# Re-review of Build amendment 2 (tab-strip mask, Q19), after `plan-amendment-2-review.md`

Scope: the uncommitted diff to `docs/redesign/PLAN.final.md`: §3 tab-strip paragraph, S2 exit line, S2-T10, the new S2-T10b, S2-T11a, S2-T11b, S4-T06, S4-T22, S5-T11c, S5-T15, §5 behavior list, §8.1 Q19, A-17, §9 G6 row and partly-limited line, and the §10 rows for Build amendment 2 and its review. I did not run the app.

## What I checked

- `cmp docs/redesign/PLAN.md docs/redesign/PLAN.final.md` returns no difference: the two files are byte-identical. `git diff --stat` shows the same +56/-28 change in both.
- **MAJOR 1 (box wrong on Home) is resolved.**
  - §3 (line 61) now defines the box per screen as "the union of the boxes of every `.k-tab` after the first (Home)". `measure-regions.mjs` measures it into `regions/<screen>.masks.txt`, and `regions.sh -m` applies it. The text names both brand-cell widths, 240 and 280.
  - I checked the 280 split in the live code: `R/home/HomeScreen.tsx:79` passes `cellWidth: 280`, and `ProjectScreen.tsx` in `615f9ee` passes `cellWidth: 240`. `TitleBar.tsx:32,40` takes and applies the prop.
  - On Home, the active Home tab (280-450) now sits outside the expected box `450,0,340,44`, so its underline stays gated. `home-a-history.html` marks Home `k-tab--active` and draws "Card Film" and "The Last Ferry" as inactive tabs, which matches §3.
  - S2-T10b's test asserts both expected boxes (±1 px).
- **§5 "measured, never typed" is honoured.** The box comes from selectors in `measure-regions.mjs`, and the typed numbers are only test expectations. `SCREENS` in `measure-regions.mjs:19-29` contains exactly the nine screens, so "a masks file for exactly the six with a `.k-tab`" can be checked. `home-b-*` is not in the list, which is correct for HOME_VARIANT = A. The acceptance also guards that the existing `*.txt` and `*.icons.txt` files are unchanged when the script is re-run.
- **MINOR 1 is resolved.** The S2 exit line (line ~125), S2-T11a, S2-T11b, S4-T06, S5-T11c and S5-T15 now cite "(tab-strip mask, §3, Q19)". §3 also says these notes are only reminders.
- **MINOR 2 is resolved.** S2-T10b adds the `k-tab--active` assertion to the G6 live spec, and the builder must stop if the class is absent. The live `TitleBar.tsx:60` already renders `k-tab k-tab--active` on the active tab, so that stop will not trigger. §5 lists "G6 active tab (S2-T10b)".
- **Dependencies:**
  - S2-T10b depends on S1-T04 (which made `measure-regions.mjs`, `regions.sh` and `crop.mjs` masks) and on S2-T10.
  - S2-T10's commit `615f9ee` adds the G6 live test that S2-T10b extends, so the order is required and correct.
  - S2-T11a depends on S2-T10b (line 363). S2-T11b follows S2-T11a, and S4-T06, S4-T22, S5-T11c and S5-T15 are in later slices, so every masked gate runs after the masks files exist. No task depends on a later one.
  - S2-T10's acceptance refers forward to S2-T10b's test, but only as a proof. S2-T10b's own acceptance re-runs the live `canvas-app-view` title bar with `-m` at ≤ 2 %, so a measured box that differed from the verifier's box would be caught there. S2-T10 needs no rebuild, which is sound.
- **Files and parallel marks:**
  - S2-T10b's files are `tests/visual/{measure-regions.mjs,measure-regions.test.mjs,regions.sh,README.md}`, the six new `*.masks.txt` files and the G6 spec.
  - I grepped the Files lines of S2-T11a to S2-T20. None touches `apps/desktop/tests/visual/` or the G6 spec. S2-T03's `layout-constants.test.ts` is already done, and `all.sh` and `contrast.mjs` belong to later slices. So "Parallel: any S2 task that does not touch …" holds.
  - S5-T11a later moves G6 to the live app on Home. It is in a later slice, so it does not conflict.
- **Regions crossing the box:** in `regions/canvas-app-view.txt`, `k-node--shots.0 276 0 828 214` crosses 410-750 × 0-44, which is §3's example. The `k-ctoolbar.0` and `k-minimap.0` boxes that S2-T19 gates do not cross it, so S2-T19, which is in flight and does not depend on S2-T10b, is unaffected.
- **Mechanism:** `regions.sh` today accepts per-region masks inline or through `-f`. S2-T10b adds `-m`, and defines a full-screen diff as region `full 0 0 <vw> <vh>`, so full-screen gates can be masked through the same path. The test asserts that a mask changes a crossing region only inside the box and leaves a non-crossing region unchanged.
- **Coverage:** Q19's Affects column, A-17 (now naming S2-T10b) and the §9 G6 row (S2-T10, S2-T10b, S5-T11a, S6-T05) are consistent. The partly-limited line names G6 multi-project tabs. No ID lost coverage.
- **Scope:** Q19 stays Unspecified with the safe default of one project at a time. The plan does not decide multi-project tabs, and the mask's removal condition is stated.

## Findings

### MINOR 1: "the inverse on Home" has no project tab to assert on the live app (S2-T10b acceptance, §3)

The live Home title bar shows only the Home tab: `HOME_TABS = [{ id: 'home', … }]` at `R/home/HomeScreen.tsx:13`, and going Home closes the project (Q-1-89). So "the inverse on Home" can only mean that Home carries `k-tab--active` and that no project tab exists. A builder may look for an inactive project tab that never renders.

Fix: in S2-T10b's acceptance, say "on Home: Home carries `k-tab--active` and is the only tab". A builder could also work this out from the code, so this is not blocking.

### MINOR 2: the Build amendment 2 §10 row still describes the fixed box (§10)

The original row still reads "every diff touching `410,0,340,44` masks it" and "The box's source (brand cell 240 px …)". The review row directly below supersedes it, and §3 is authoritative. Still, a reader who stops at the first row gets the old rule.

Fix: optionally add "(superseded by the review row below: per-screen measured box)" to that row.

## Not findings (checked)

- Static runs stay unmasked, and the static fixtures still draw both tabs (the static G6 test at `G6-home-tab-not-closable.spec.ts` expects `['Home', 'Card Film', 'The Last Ferry']`).
- On Home, the masked area 450-790 is empty space on the live app and two inactive tabs in the reference, so masking it hides no live content.
- The masked diff must still be ≤ 2 %, and on canvas and scene screens the verifier's visual review still covers the live tab's label, close glyph and underline.

VERDICT: APPROVED
