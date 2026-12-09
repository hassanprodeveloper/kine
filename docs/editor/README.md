# Editor plan: built-in video editor (DL-134)

Owner request 2026-12-09. A complete multi-track editor inside the film, ported from OpenCut's editing core, that opens pre-assembled from the selected takes in film order and stays in sync while takes generate. Design: [`docs/superpowers/specs/2026-12-09-video-editor-design.md`](../superpowers/specs/2026-12-09-video-editor-design.md). Runner `scripts/plan-run.sh`. Same layout and workflow as `docs/ui-kit/` (DL-65, DL-66).

Abbreviations: `R/` = `apps/desktop/src/renderer/`, `RE/` = `R/editor/`, `CE/` = `packages/core/src/editor/`, `K/` = `R/ui/kit/`, `ED/` = this directory.

## Resources

| Resource | Used by | How |
|---|---|---|
| `opencut-app/opencut-classic` (MIT, archived), `apps/web/src/{timeline,core,services/renderer,media,export}` | builders | Logic is copied into `RE/` and `CE/` at one pinned commit (A-E0-1), MIT notice in `THIRD_PARTY`; UI is rebuilt on `K/` |
| `mediabunny` (MPL-2.0), `opencut-wasm` (MIT) | builders | npm dependencies, unmodified; notices via `tooling/licenses` |
| Freesound API (E5 only) | `kine-researcher` | endpoint, auth, limits and licence names confirmed from official docs before code (`kine-external-facts`) |

Builders never browse the web. A builder needing an OpenCut file the card does not cite asks; the parent points at the pinned checkout.

## Goal

An editor view in the project screen with timeline, preview, media panel, properties panel and undo/redo; auto-assembled and live-synced from Kine's takes; every OpenCut editing feature; export through the existing export job.

Out of scope: any cloud, account or server dependency; the OpenCut website, auth, DB and `/api/sounds`; webview embedding; keeping in sync with upstream.

## Slices (vertical: each goes from UI to persistence and is usable on its own)

| Slice | Covers | Depends |
|---|---|---|
| [E0](tasks/E0.md) Foundation | pin upstream, schema and engine `editor_project`, licence notices, `editor` view and node entry (empty editor opens) | spec change DL-134 (done) |
| [E1](tasks/E1.md) Assemble and play | `planAssembly`, timeline render (read-only), preview player, play/scrub, persisted | E0 |
| [E2](tasks/E2.md) Live sync | reconciler, placeholders, swap and reorder handling, edit protection | E1 |
| [E3](tasks/E3.md) Core editing | trim, split, move, ripple, snap, delete, multi-track, undo/redo, markers | E2 |
| [E4](tasks/E4.md) Export | fast path and render path through the export job | E3 |
| [E5](tasks/E5.md) Audio | audio tracks, waveforms, volume, retime, import, Freesound library | E4 |
| [E6](tasks/E6.md) Overlays | text, images, stickers, graphics, transforms | E4 |
| [E7](tasks/E7.md) Effects | effects, masks, keyframes, blur background (opencut-wasm) | E6 |
| [E8](tasks/E8.md) Captions | transcription, captions | E5, E6 |

```
E0 ─ E1 ─ E2 ─ E3 ─ E4 ─┬─ E5 ──────┬─ E8
                         └─ E6 ─ E7 ─┘
```

E5 and E6 touch disjoint directories and can run in parallel lanes after E4. Rows are cut into cards with `bash scripts/plan-run.sh --cut <slice>`; the planner grounds files in the code as it is then.
