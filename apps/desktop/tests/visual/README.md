# Visual checks

Fixture screens are diffed against the handoff PNGs with the handoff scripts (threshold 2, never raised):

```
pnpm fixtures &   # http://localhost:5180
node ../../docs/kine-system-design-handoff/scripts/shot.mjs "http://localhost:5180/?fixture=<name>" out/<name>.png <w> <h>
node ../../docs/kine-system-design-handoff/scripts/diff.mjs ../../docs/kine-system-design-handoff/design/reference/png/<name>.png out/<name>.png out/<name>.diff.png 2
```

`crop.mjs` cuts the same region out of the reference and the shot, so that a partial screen (the shell before its
content exists) can be checked with the same `diff.mjs`.

## Live-seeded fixtures (`&source=live`)

`?fixture=<name>&source=live` mounts the **live** `ProjectScreen` instead of the presentational fixture view, so a UI
task can diff the real code. The store is seeded from the fixture data (`src/renderer/fixtures/live/seed.ts`, built from
`canvas-data.ts` and `scene-data.ts`) through a stub port installed as `window.kine` (`fixtures/live/stub-client.ts`):
it answers `project.snapshot`, `script.versions` and `scene.detail` (by scene id, `LiveSeed.sceneDetails`) from the seed, answers any other query with an error, records every
command in `window.__kineFixtureCommands` and acknowledges it with `null`, and sends no frames. Seeded names:
`canvas-full-pipeline`, `canvas-app-view`, `scene-review`, `scene-approve-confirm` (scene-review with the approve confirmation open, `LiveSeed.ui.approveSceneId`), `scene-approved` (S04 approved and selected); any other name lists them. A seed may carry a start selection (`canvas-app-view` selects the S02 Shots node, so the inspector frame is open as in the reference; `scene-review` selects S05, so the scene panel is open). Like `?fixture=`, it exists only
in dev and test builds (`App.tsx` gates `FixtureRoot`).

```
node ../../docs/kine-system-design-handoff/scripts/shot.mjs "http://localhost:5180/?fixture=canvas-full-pipeline&source=live" out/canvas-full-pipeline.live.png 3528 1560
node ../../docs/kine-system-design-handoff/scripts/diff.mjs ../../docs/kine-system-design-handoff/design/reference/png/canvas-full-pipeline.png out/canvas-full-pipeline.live.png out/canvas-full-pipeline.live.diff.png 2
```

The live numbers start high (the live canvas is not reworked yet); `docs/redesign/baseline.md` records them.

## Region boxes (`regions/`)

`measure-regions.mjs` opens each reference HTML in Playwright with the styles routed in: the reference links
`ds/kine/<path>`, the files sit at `design/reference/ds/kine/<path>`, so every `ds/kine/<path>` request (fonts included) is
served from there and any other external request is blocked. It exits 1 if a stylesheet fails or the body background
is not the dark `--bg` read from `ds/kine/tokens.css`, so an unstyled page never writes boxes. For each screen it writes:

- `regions/<screen>.txt`: one line `<name> <x> <y> <w> <h>` per `k-node--*`, `k-detail`, `k-dialog`, `k-inspector`,
  `k-tree`, `k-ctoolbar`, `k-minimap`, `k-composer`, `k-hgrid` element (and, on the eleven S6 screens, the classes below), named `<class>.<index>`, clipped to the
  SCREEN-MAP viewport (boxes wholly outside it are not written).
- `regions/<screen>.icons.txt`: one line `<region> icon.<i> <x> <y> <w> <h> glyph=<hash>` per `svg.k-icon` inside each
  region (page coordinates; `glyph` is a short hash of the SVG markup, equal for equal glyphs).
- `regions/<screen>.view.txt` (only `canvas-full-pipeline`, `canvas-app-view`, `scene-review`, `scene-approve-confirm`,
  `scene-approved`, the screens whose `.k-canvas` has an absolutely positioned first child; PLAN.final §3 rule 7, S2-T10e):
  `view <x> <y>` (node layer origin minus `.k-canvas` origin, the opening pan at zoom 1), `pane <x> <y> <w> <h>` (the
  `.k-canvas` box) and one `over <class> <x> <y> <w> <h>` per over-pane element that overlaps the pane with positive area
  (an edge shared with the pane is no overlap). `LiveFixture.tsx` opens each screen at its file's `view` through
  `src/renderer/fixtures/live/view.ts` (`import.meta.glob` with `?raw`); a screen with no file opens at `60,80`.

```
node tests/visual/measure-regions.mjs [<screen>...]
bash tests/visual/regions.sh <ref.png> out/<screen>.png <screen> -f tests/visual/regions/<screen>.txt
bash tests/visual/regions.sh <ref.png> out/<screen>.png <screen> -m tests/visual/regions/<screen>.masks.txt -f tests/visual/regions/<screen>.txt
```

`-m <masks file>` (before `-f` or the region arguments) adds the box of every line of the masks file to every region
the call runs, as a mask box (below). A full-screen diff runs as the region `"full 0 0 <vw> <vh>"`.

**Masks.** A region may carry mask boxes after its box, in page coordinates as `x,y,w,h`
(`"k-node--sheet.0 48 725 280 310 63,738,16,16"`, on the command line or on its line in a `-f` file). `crop.mjs` fills
the part of each mask inside the crop with one flat colour in both crops before `diff.mjs` runs. Only the masks the
plan allows may be used (PLAN.final §3: Q16 glyph boxes from `*.icons.txt`, the Q3 footer button, and, on live-seeded
runs of the six screens with a title bar, the tab-strip box from `regions/<screen>.masks.txt` via `-m` while Q19 is
open; static runs stay unmasked), each named with
its glyph in the task's verification file; the masked region must still be ≤ 2 %.

**Live node box (`--live`, `-l`).** The reference draws the canvas at a fixed origin; the live screen draws the same
flow positions through the app chrome and the React Flow viewport transform, so cropping both images at the reference
box measures the offset, not the node (PLAN.final §3 "Live node regions"). With the fixture server running:

```
FIXTURE_PORT=5180 node tests/visual/measure-regions.mjs --live <screen>     # writes out/visual/<screen>.live.txt
bash tests/visual/regions.sh <ref.png> out/<screen>.live.png <screen> -l out/visual/<screen>.live.txt -f tests/visual/regions/<screen>.txt
```

`--live` opens `?fixture=<screen>&source=live` at the SCREEN-MAP size and writes `out/visual/<screen>.live.txt`, one
line per region whose live element is inside `.react-flow__viewport` (every `k-node--*`), measured from the DOM and never
typed: `<name> <x> <y> <w> <h> <dx> <dy>`, where `dx dy` is the live origin minus the reference origin, with the flag
`off` appended when the box is not fully inside the screenshot and the `.react-flow` pane or touches an element drawn over
the pane (`.k-statusbar`, `k-detail`, `k-dialog`, `k-inspector`, `k-tree`, `k-ctoolbar`, `k-zoom`, `k-minimap`,
`k-composer`, `k-hgrid`). A region with no live element gets `<name> not-rendered`. Regions outside the viewport get no
line. The file is generated on every run and never committed. `--live` exits 1 if the viewport scale is not 1, the page
does not render, or a selector has live elements and their count differs from the reference count. Exception:
on `canvas-node-spec` (a specimen page whose node-state specimens have no live counterpart) a selector with N live
elements gets lines for its first N reference indices and `not-rendered` for the rest; only N above the reference count
exits 1.

`regions.sh -l <live file>` cuts the reference at the reference box and the live shot at the live box, with the
reference's width and height. A box whose width or height differs by more than 1 px fails with `size mismatch`; `off`
fails with `off screen` (a plan gap, never fixed by moving the viewport); `not-rendered` prints `<name> not rendered`
with no crop and no percent; a region without a line is cut at the reference box in both images. The region's own masks
(Q16 glyphs, the Script footer button) move with it, shifted by `dx dy` in the live crop. The `-m` tab-strip box stays
in page coordinates and is also applied at its place in the other crop (`-dx -dy` in the reference crop, `+dx +dy` in the
live crop), so both crops carry the flat colour on the same pixels. Static runs and runs without `-l` are unchanged.

**Framed screens (rule 7).** A screen whose view file's `pane` is not the whole artboard (`canvas-app-view` and the three
scene screens) is framed, and `--live` classifies each node line by the reference box `R` against the pane:

- full: `<name> <x> <y> <w> <h> <dx> <dy>`, where `x y w h` is the raw live box clipped to the screenshot;
- partial: the same, then `vis <V_live> <V_ref>`; `regions.sh -l` cuts the reference at `V_ref` and the shot at `V_live`
  (widths or heights more than 1 px apart: `size mismatch`; an empty `V_live`: `off screen`);
- hidden (the reference shows none of it): `<name> hidden <x> <y> <w> <h> <dx> <dy>`, printed `hidden` with no crop.

The flag `framing` is set, and the region fails with `framing mismatch` (no crop, never masked), on any full, partial or
hidden line whose offset is over 1 px in x or y, whose clipped box is empty, on a hidden line whose clipped width or height
differs from the reference by more than 1 px, and on a hidden node with any part inside the live pane. After the node lines
the file holds one `overmask <x> <y> <w> <h>` per over-pane box (reference and live) that overlaps a pane; `regions.sh -l`
masks them in both crops of a partial region. `regions.sh -l <file that does not exist>` exits 2 and names the path.

**Parts and live-only masks (PLAN.final §3 rule 8, Build amendment 5, S2-T10f).** Some reference content cannot be matched
by a live seed without inventing design or data (the "58 more scenes" row and the "64 scenes · 1 of 64 all approved" footer,
U31; the scene name, U29; "Edit with Claude" until S4-T06), and a whole-region diff would then hide every other difference.
So those regions are cut into measured **parts**, each gated or excepted by name.

- `measure-regions.mjs` appends, after the region lines of `regions/<screen>.txt`, one line `<part>.<i> <x> <y> <w> <h>` per
  element of the fixed `PART_SELECTORS` list, named in DOM order (`<i>` is the DOM index; a part wholly outside the
  viewport gets no line, as for a region): `scenes-head` (`.k-node--scenes > .k-node__head`), `scenes-row`
  (`.k-node--scenes .k-srow`, seven on every reference; `scenes-row.6` is "58 more scenes"), `scenes-foot`
  (`.k-node--scenes > .k-node__foot`) on the five screens with a Scenes node; `detail-head` (`.k-detail >
  .k-inspector__head`), `detail-section` (`.k-detail .k-section`, six on each; `detail-section.5` is "Edit with Claude" on
  `scene-review` and `scene-approve-confirm`) and `detail-foot` (`.k-detail > :last-child`) on the three scene screens;
  `dialog-part` (`.k-dialog > *`, `dialog-part.0` is the `k-dialog__title`) on `scene-approve-confirm`. On
  `canvas-app-view` the Scenes node is clipped by the viewport, so `scenes-head.0` and `scenes-row.0` have no line there.
  Region lines are unchanged; the part lines come after them.
- `--live` treats a part like a region. A part inside `.react-flow__viewport` gets its live box and its full, partial or
  hidden class like a node (`<name> <x> <y> <w> <h> <dx> <dy>`, §3 rule 7). A part of `k-detail` or `k-dialog`, and those
  regions themselves, get a live box and `dx dy` only (they lie outside the pane: no `off`, no class). **First-N rule:** a
  part selector with N live elements gets lines for its first N reference indices and `<name> not-rendered` for the rest;
  `--live` exits 1 only if N exceeds the reference count. A region whose parts are `not-rendered` gets one line `shrink
  <region> <h>` (the summed reference heights of those parts); the size check of that region (`regions.sh -l` for a full
  region, the hidden-line width and height check of `--live`) compares against the reference size minus `<h>`, so the
  missing 36 px "58 more scenes" row is no `size mismatch` and no `framing mismatch` on `canvas-app-view`'s hidden
  Scenes line. A part below a `not-rendered` part of its region sits that much higher live (the footer, 36 px): its framing
  check compares `dy` plus the summed heights of the not-rendered parts above it, so it is no `framing mismatch`; the
  printed `dy` stays raw and `regions.sh -l` crops at the live box. A region that has parts is gated whole only when none of its parts is `not-rendered` or excepted;
  otherwise its whole percent is recorded and its parts carry the gate.
- `--live` also exits 1 if an `img` inside a measured region (or part) is not `complete` with `naturalWidth > 0`: the live
  fixture decodes its seeded media before mounting, so an unloaded image would have an undefined box.
- `regions/<screen>.livemasks.txt` (the five screens with a Scenes node), one line `<region-or-part> <kind> <x> <y> <w> <h>`
  per mask box and per region or part whose box contains it (clipped to the viewport), plus one `full` line for the full
  screen diff. Kinds: `count` (a `.k-node__sub` that counts items the reference does not draw: the Scenes footer, and the
  Shots S01 and S02 head and footer texts, never S03's), `u29` (the `.k-srow__title` of the selected Scenes row, on the
  three scene screens) and `u31` (the `.k-ghost` that reads "... more scenes. Shots nodes appear when you press Generate
  videos."). A box is node-layer text, so `k-detail`, `k-dialog` and their parts never get a line for it, and the `full`
  line holds only the part of the box that no over-pane element covers (`visiblePart`). A box that lies outside the
  viewport, or wholly under the panel, has no `full` line: `canvas-app-view` has no Scenes footer `count` and no `u31` line
  (the Scenes node lies left of, and the ghost row below, the 1440 x 900 viewport).
- `regions.sh -k <livemasks file>` (with `-l`): every line whose name equals the region's name is added to that region's own
  content masks, so it moves with the live box like the other content masks (shifted by `dx dy` in the live crop; the
  region's `vis` and `overmask` handling is unchanged). Without `-l` the file is checked for existence only and nothing is
  masked: static runs stay unmasked. A missing file exits 2 and names the path. `-k` is always the live-only mask file; the
  tab-strip and Q16 masks stay `-m` and the `*.icons.txt` boxes.

```
node tests/visual/measure-regions.mjs scene-review     # regions + parts, masks, view, livemasks
FIXTURE_PORT=<port> node tests/visual/measure-regions.mjs --live scene-review
bash tests/visual/regions.sh <ref.png> out/scene-review.live.png scene-review -m tests/visual/regions/scene-review.masks.txt \
  -l out/visual/scene-review.live.txt -k tests/visual/regions/scene-review.livemasks.txt -f tests/visual/regions/scene-review.txt
```

**Setup, Providers and Skills screens (S6-T03, Build amendment 6).** Eleven more screens are measured from the reference DOM, at the
SCREEN-MAP sizes: `setup-a1-welcome`, `setup-a2-claude-code`, `setup-a4-storage`, `setup-a5-ready`, `providers-list`,
`providers-empty`, `providers-add-dialog`, `skills-list-editor` (1440 x 900), `setup-a3-providers` (1440 x 1080),
`setup-spec` (1480 x 1500), `providers-skills-spec` (1480 x 1780). On these screens only, the region classes `k-steps`,
`k-fact`, `k-sidebar`, `k-banner`, `k-statusbar`, `k-empty`, `k-progress` are written after the usual ones (`S6_REGION_CLASSES`;
the other nine screens' files are unchanged byte for byte). Part selectors, written after the region lines like the scene parts:
`setup-row` (`.k-setup`; `setup-a2`..`a5`, `setup-spec`, `providers-list`, `skills-list-editor`, `providers-skills-spec`),
`step` (`.k-step`; `setup-a2`..`a5`, `setup-spec`), `model-row` (`.k-model`; `providers-list`) and `section`
(`.k-inspector .k-section, .k-detail .k-section`; `providers-list`, `skills-list-editor`). They have no region name, no
framed canvas and no live masks or view files: a gate on these screens is a full-screen or region or part diff at the reference
box (`regions.sh -f`), and `--live` node boxes do not apply. `regions/<screen>.masks.txt` (`tabstrip <x> <y> <w> <h>`, the union of
the project tabs after the first) exists for the four screens that draw tabs (`providers-list`, `providers-empty`,
`providers-add-dialog`, `skills-list-editor`) and is applied with `-m` on live-seeded runs (PLAN.final §3, Q19, S6 rule 7); the
setup screens have no tabs. Static percents of these screens are recorded in `docs/redesign/baseline.md` (S6 section) when their
static views exist.

**Baseline rule (DL-65).** `tests/visual/baseline.tsv` (`screen`, `region` or `full`, `percent`) is the machine-readable
baseline that `scripts/task-gate.sh --static` gates against: limit 2 %, or the row's value when it is higher. A value above
2 % may not get worse; the task that names that region brings it to ≤ 2 %. `task-gate.sh --record` adds missing rows and lowers
improved ones, never raises a row. `docs/redesign/baseline.md` keeps the history up to 2026-12-01. Live-seeded runs
(`&source=live`) are recorded only, not gated (DL-65); the live-region rules below are report tooling.

**Test.** `FIXTURE_PORT=<port> node --test tests/visual/*.test.mjs` (from `apps/desktop`; it starts its own fixture
servers on that port and the next one; the live-box tests cover `--live`, the count rule, `off`, and `regions.sh -l` on
synthetic images): the masks files are current and the tab-strip boxes are `410 0 340 44`
(`canvas-app-view`) and `450 0 340 44` (`home-a-history`) (±1 px), `regions.sh -m` changes a crossing region only inside
the box and leaves another region unchanged, a mask changes the diff only inside its box, an unstyled page fails, and the first
`k-node--sheet` box of `canvas-node-spec` equals the same element in `?fixture=canvas-node-spec` (±1 px).
The part and live-mask tests (S2-T10f) check that the regions and livemasks files are current with the reference, the part texts
("58 more scenes", "Edit with Claude", "Approve scene", the dialog title), the `count`, `u29` and `u31` lines per screen, the first-N
rule, `shrink`, the `img` check, `classifyFramed` for a node under a minimap, toolbar, zoom pill or dialog box, and `regions.sh -k`.

## `pnpm --filter @kine/desktop visual` (S4-T22)

`tests/visual/all.sh [<screen>...]` runs, for the six canvas and scene screens (or the screens named), the static full-screen
diff and every region of `regions/<screen>.txt` against `baseline.tsv` (gate: 2 %, or the row when higher; exit 1 on failure).
For the five framed screens it then records, without gating (DL-65), the live-seeded full-screen percent and every region via
`measure-regions.mjs --live` and `regions.sh -l`, passing `-k` (livemasks) and, where `regions/<screen>.masks.txt` exists, the
tab-strip mask `-m` on live runs only; the masks it applies are printed. Static runs are unmasked. Output goes to `out/visual/`.
Uses `FIXTURE_PORT` (default 5180). `--live canvas-full-pipeline` also writes `body <x> <y> <w> <h> <dx> <dy>` (reference artboard ∩ the live pane moved by -(dx,dy)) and one `bodymask <x> <y> <w> <h>` per over-pane element inside it; `regions.sh -l` diffs the region `body` with those masks, and nodes that do not share one offset give `body offset-mismatch` (`offset mismatch`, exit 1). Scene-screen U29 exceptions (`detail-head.0`, `dialog-part.0`), the `k-detail.0`/`k-dialog.0` full-screen mask boxes and the U31 ghost box / `scenes-row.6` are printed as `note` lines.

Plan gaps against the card (DL-65 makes static runs unmasked and live runs recorded only): the scene full screens are gated without
the `k-detail.0` / `k-dialog.0` masks (the notes say "NOT masked"), and live `framing mismatch` / body `offset mismatch` are printed
as notes, not failures.

## Status-bar text check (S5-T09b)

A region diff cannot see the status-bar items, so `statusbar-text.mjs` compares their text.

- `node tests/visual/statusbar-text.mjs --measure <screen>` opens the reference HTML (with the `ds/kine` routing of `measure-regions.mjs`) and writes `statusbar/<screen>.txt`: the text of each `.k-statusbar` item and of each item after `.k-statusbar__spacer`, in DOM order, one per line. Measured, never typed; the files are committed.
- `node tests/visual/statusbar-text.mjs <screen>` (fixtures server on `FIXTURE_PORT`) opens `?fixture=<screen>&source=live` and exits 1 unless the live items equal the file line for line.
- The screen list is the set of files in `statusbar/`: a later row adds a screen by adding its measured file. `all.sh` runs the check for every file.
- Unit test: `node --test tests/visual/statusbar-text.test.mjs` (synthetic pages).

## S6 screens in `visual` (S6-T19)

`all.sh` with no arguments also runs the eleven S6 screens: `setup-a1-welcome`, `setup-a2-claude-code`, `setup-a3-providers`, `setup-a4-storage`, `setup-a5-ready`, `setup-spec`, `providers-list`, `providers-empty`, `providers-add-dialog`, `providers-skills-spec` and `skills-list-editor`.

- **Static** (`?fixture=<screen>`, fixtures in `src/renderer/fixtures/s6/`): full screen and every region in `regions/<screen>.txt`, gated at 2 % or the row in `baseline.tsv`.
- **Live** (`&source=live`, `S6LiveFixture` and the seed in `fixtures/s6/`): recorded only (DL-65). The providers screens apply their tab-strip mask (`regions/<screen>.masks.txt`, `-m`); the setup screens have no tabs.
- **Status bar:** `statusbar-text.mjs` runs for every file in `statusbar/`, which includes the S6 files (`providers-list`, `providers-empty`, `providers-add-dialog`).
- **Blocked:** `skills-list-editor` waits on S6-T07/T09/T15–T17 (Q20, Q21, Q23). While `fixtures/s6/skills-list-editor.tsx` is missing, `all.sh` prints `blocked skills-list-editor (Q20, Q21, Q23)` and skips it; adding the fixture runs it with no script change.
