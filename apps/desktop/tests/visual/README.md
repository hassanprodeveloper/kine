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
it answers `project.snapshot` and `script.versions` from the seed, answers any other query with an error, records every
command in `window.__kineFixtureCommands` and acknowledges it with `null`, and sends no frames. Seeded names:
`canvas-full-pipeline`, `canvas-app-view`, `scene-review`; any other name lists them. A seed may carry a start selection (`canvas-app-view` selects the S02 Shots node, so the inspector frame is open as in the reference). Like `?fixture=`, it exists only
in dev and test builds (`App.tsx` gates `FixtureRoot`).

```
node ../../docs/kine-system-design-handoff/scripts/shot.mjs "http://localhost:5180/?fixture=canvas-full-pipeline&source=live" out/canvas-full-pipeline.live.png 3528 1560
node ../../docs/kine-system-design-handoff/scripts/diff.mjs ../../docs/kine-system-design-handoff/design/reference/png/canvas-full-pipeline.png out/canvas-full-pipeline.live.png out/canvas-full-pipeline.live.diff.png 2
```

The live numbers start high (the live canvas is not reworked yet); `docs/redesign/baseline.md` records them.

## Region boxes (`regions/`)

`measure-regions.mjs` opens each reference HTML in Playwright with the styles routed in: the reference links
`ds/kine/<path>`, the files sit at `design/reference/ds/<path>`, so every `ds/kine/<path>` request (fonts included) is
served from there and any other external request is blocked. It exits 1 if a stylesheet fails or the body background
is not the dark `--bg` read from `ds/tokens.css`, so an unstyled page never writes boxes. For each screen it writes:

- `regions/<screen>.txt`: one line `<name> <x> <y> <w> <h>` per `k-node--*`, `k-detail`, `k-dialog`, `k-inspector`,
  `k-tree`, `k-ctoolbar`, `k-minimap`, `k-composer`, `k-hgrid` element, named `<class>.<index>`, clipped to the
  SCREEN-MAP viewport (boxes wholly outside it are not written).
- `regions/<screen>.icons.txt`: one line `<region> icon.<i> <x> <y> <w> <h> glyph=<hash>` per `svg.k-icon` inside each
  region (page coordinates; `glyph` is a short hash of the SVG markup, equal for equal glyphs).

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

**Baseline rule.** `docs/redesign/baseline.md` records every static region's percent. A region above 2 % is
`baseline > 2 %`: the task that names that region must bring it to ≤ 2 %, and no other task may raise it.

**Test.** `FIXTURE_PORT=<port> node --test tests/visual/measure-regions.test.mjs` (from `apps/desktop`; it starts its
own fixture server on that port): the masks files are current and the tab-strip boxes are `410 0 340 44`
(`canvas-app-view`) and `450 0 340 44` (`home-a-history`) (±1 px), `regions.sh -m` changes a crossing region only inside
the box and leaves another region unchanged, a mask changes the diff only inside its box, an unstyled page fails, and the first
`k-node--sheet` box of `canvas-node-spec` equals the same element in `?fixture=canvas-node-spec` (±1 px).
