# Kine video editor — design

Status: approved by the owner 2026-12-09; recorded as DL-134. Plan: `docs/editor/`.

## Intent

Kine generates a film as scenes → shots → takes. Today the only way to turn those clips into a film is the one-shot export. The user wants a **complete video editor inside Kine** (modelled on OpenCut) that opens already assembled with every generated clip in film order, and that **keeps filling itself while generation is still running**.

## Goals

- A full editor screen in the Kine project: multi-track timeline, preview player, media panel, properties panel, undo/redo.
- All of OpenCut's editing features, staged over slices (trim, split, move, ripple, snapping, multi-track; text, stickers, graphics; images; audio with waveforms and retime; effects, masks, keyframe animation; transcription/captions; export).
- Auto-assembly: on open, the timeline contains each shot's selected take, in film order (scenes by `order_key`, then shots by `order_key`), each scene a labelled group with a marker.
- Live sync: while takes are still generating, new clips are appended/inserted at the correct film position without the user doing anything. Once the user edits the timeline by hand, sync never moves or deletes their edits; new clips are still inserted at their film position.
- Export from the timeline to MP4 (H.264/H.265) and ProRes MOV through Kine's existing ffmpeg pipeline.

## Non-goals / anti-goals

- No cloud, accounts, or network dependency for editing (OpenCut's auth/DB/sounds API are not ported).
- Not a webview of OpenCut and not a fork kept in sync with upstream. We port selected logic and own it.
- Does not replace the canvas workflow; the canvas stays the place to generate and pick takes.
- A change that would silently discard hand edits is a failure even if it "works".

## Constraints

- Kine architecture is fixed (AGENTS.md): `packages/schema` (zod), `packages/core` (headless, no `electron`/`react`), `apps/desktop`. Renderer reaches the engine only via typed commands/queries/events; media only via `app-media://`.
- The editor needs a canvas, WebCodecs and WebAudio, so preview and frame rendering live in the **renderer**; persistence and ffmpeg live behind the bridge.
- Dependencies must be permissively licensed (MIT/Apache/BSD/ISC). OpenCut is MIT; `opencut-wasm` is MIT; mediabunny is MPL-2.0 (allowed by `tooling/licenses`, which blocks only GPL/AGPL; used unmodified, notice kept).
- Source of OpenCut code is `opencut-classic` (archived). The `OpenCut` main repo is an unfinished rewrite. Pin a commit; port by copy with attribution (MIT notice in `THIRD_PARTY`).
- Repo process: a spec change (`kine-spec-change`: DL entry, `docs/spec/13-ui.md` W7 un-disabled, PRD §editor) comes before code; work runs as a plan directory (`docs/editor/`) cut into task cards by `scripts/plan-run.sh`; builders build, this interactive session does not.

## Approaches considered

1. **Port OpenCut's core into the Kine renderer, restyle in the Kine UI kit (chosen by the user).** Reuse its timeline types, command/undo system, snapping/placement math, scene-graph + canvas renderer; replace storage, UI shell and export plumbing. Most work, best fit.
2. Embed classic in a webview. Rejected: drags in Next.js/Tailwind/own storage, cannot see live clips cleanly.
3. Build a lean editor from scratch. Rejected: does not deliver OpenCut's behavior.

## Design

### Where it lives
- New `ui.view` value `'editor'` next to `'canvas' | 'list'` in `ProjectScreen`, so the project stream stays open. Entry points: the Editor node's "Open editor" button, the Outline "Video editor" row, the view switch.
- Editor code under `apps/desktop/src/renderer/editor/` (core logic, framework-agnostic TS ported from OpenCut; React UI in the kit's style). Pure, testable logic that has no DOM needs (timeline model, commands, assembly plan) goes in `packages/core/src/editor/` so it can be tested headless and shared with export.

### Data model
- Adopt OpenCut's model: project → scenes (editor scenes, distinct from Kine scenes) → tracks (`overlay[]`, `main`, `audio[]`) → elements with `startTime/duration/trimStart/trimEnd`, and `MediaTime` integer ticks (120 000/s). Kine `timelineFps` maps to the project frame rate.
- New schema `editor_project` (one per Kine project) persisted by the engine as JSON with a version field and migrations, plus events `editor.updated`. Media elements reference Kine **asset ids** (`app-media://`), never files.
- Each clip element created by assembly carries a **source link**: `{ shotId, cardId, takeId, assetId }` and a flag `origin: 'auto' | 'user'`. This is what makes sync and protection possible.

### Auto-assembly and live sync
- Pure function `planAssembly(filmSnapshot) → ordered list of {sceneId, shotId, takeId, assetId, durationMs}` built on the canonical query in `packages/core/src/media/export-scope.ts` (selected take per shot, film order).
- Reconciler: subscribes to `take.upserted`, asset-ready, `card` selected-take changes, and shot/scene reorder events. For each change it computes a diff against the timeline and applies **commands** (the same undo-able commands the UI uses, tagged `origin:auto`).
  - New ready take for a shot with no clip → insert at the film position (after the nearest earlier clip's end on the main track, rippling later auto clips).
  - Selected take swapped on the canvas → replace the media of the linked clip if it is untouched; if the user has trimmed/edited it, keep their edit and offer the swap in a non-blocking prompt (PRD rule).
  - Shot/scene reordered or deleted → move/remove untouched auto clips; flag edited ones.
  - Only `state = ready` assets are inserted. Clips still generating show as placeholder slots ("generating…") in film position so the timeline length is predictable.
- "Rebuild from canvas" action re-runs assembly with a confirm that lists what would change.
- Auto commands are batched per frame and are not pushed onto the user's undo stack (user undo never "un-generates" a clip).

### Editing, preview, audio, effects
- Timeline UI, snapping, ripple, drag, group move/resize, ruler, playhead, markers: port logic, rebuild components in the kit.
- Preview: port scene-builder / resolve / canvas-renderer. Video frames come from `<video>`/WebCodecs decoding of `app-media://` (see open item on mediabunny). A/V sync uses the audio clock, not a wall-clock timer (OpenCut's timer is a known weak spot).
- Audio: WebAudio graph, waveform summaries (generated once and cached as derived assets), volume/mute/retime.
- Effects, masks, keyframes: port the `opencut-wasm` renderer path (MIT) behind a feature flag; fall back to the canvas path if WebGPU/WebGL is unavailable.
- Text, stickers, graphics, images, captions/transcription: ported in later slices. Transcription runs locally; model download is explicit and user-initiated.

### Export
- Frames of the timeline are rendered in the renderer (needed for text/effects) and streamed to the main process, which pipes them to the bundled ffmpeg together with the mixed audio; output goes through the existing export job (`export.*`, `tmp/export-<id>/`, delivery, progress events). Plain cut-only timelines with no overlays/effects take a fast path that reuses the current ffmpeg concat/passthrough in `packages/core/src/media/export.ts`.
- No in-memory whole-file buffer (OpenCut's export buffers in RAM; unacceptable for long films).

## Slices (vertical, each end-to-end and shippable)

| # | Slice | Done when |
|---|---|---|
| E0 | Spec change + plan dir `docs/editor/` + licence/dependency ruling | DL entry, W7 enabled, cards cut |
| E1 | Editor opens, auto-assembled timeline, scrub/play single track, persisted | Open editor on a film with clips → ordered timeline plays |
| E2 | Live sync + placeholders + swap handling + protection | Clips appear while generating; hand edits survive |
| E3 | Core editing: trim, split, move, ripple, snap, delete, multi-track, undo/redo | All commands tested; undo correct |
| E4 | Export from timeline (fast path + render path) | MP4/ProRes file matches timeline |
| E5 | Audio: tracks, waveform, volume, retime, import audio | |
| E6 | Overlays: text, images, stickers, graphics, transforms | |
| E7 | Effects, masks, keyframes, blur background | |
| E8 | Transcription and captions | |

E4 precedes E5–E8 so the editor is useful end to end early. Each slice is cut into atomic cards, one commit per card, and logged to Traject when finished.

## Decisions (owner-approved 2026-12-09, DL-134)

1. **mediabunny is used** for decode, probe and thumbnails. It is MPL-2.0 (file-level copyleft): used unmodified as an npm dependency with its notice kept. `tooling/licenses` blocks only GPL/AGPL, so the check passes; never edit its files (a patch would have to be published).
2. **Sound library is used, without OpenCut's server.** OpenCut's `/api/sounds/search` is a thin proxy over the Freesound API (songs are not implemented upstream). Kine calls Freesound from the main process with the user's own key in the vault, shows only CC0 and CC-BY results (upstream's "commercial only" filter also lets Attribution-Noncommercial through; we must not), and stores attribution on the clip. Endpoint, auth, rate limits and licence names are UNVERIFIED until `kine-researcher` confirms them from Freesound's docs (task in E5).
3. **Rust/WASM effects (`opencut-wasm`, MIT)** are adopted in E7 only, pinned, behind a canvas fallback.
4. **Live sync rule:** auto clips follow generation and canvas changes until edited by hand; edited clips are never moved, replaced or deleted by sync, and a swap/reorder affecting them is offered, not applied.
5. Editor project is persisted per Kine project in the engine (not browser storage).
6. Full OpenCut feature set, staged E1–E8; export (E4) comes before audio and effects.

## Left to the builder
Exact zod shapes, event names, file layout inside `editor/`, kit component choices, test strategy per card (core logic test-first), and which OpenCut files are copied versus rewritten, recorded per card with the pinned upstream commit.
