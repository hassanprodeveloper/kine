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
`canvas-full-pipeline`, `canvas-app-view`, `scene-review`; any other name lists them. Like `?fixture=`, it exists only
in dev and test builds (`App.tsx` gates `FixtureRoot`).

```
node ../../docs/kine-system-design-handoff/scripts/shot.mjs "http://localhost:5180/?fixture=canvas-full-pipeline&source=live" out/canvas-full-pipeline.live.png 3528 1560
node ../../docs/kine-system-design-handoff/scripts/diff.mjs ../../docs/kine-system-design-handoff/design/reference/png/canvas-full-pipeline.png out/canvas-full-pipeline.live.png out/canvas-full-pipeline.live.diff.png 2
```

The live numbers start high (the live canvas is not reworked yet); `docs/redesign/baseline.md` records them.
