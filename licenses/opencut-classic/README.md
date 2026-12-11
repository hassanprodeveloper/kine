# opencut-classic (ported code)

- Upstream: https://github.com/opencut-app/opencut-classic
- Pinned commit: `cf5e79e919144200294fb9fed22a222592a0aeea` (2026-05-17T18:07:21+02:00)
- Licence: MIT (see `LICENSE`, a byte-for-byte copy of the upstream root file at that commit)

Rule: copied files keep their MIT header; each card appends its copied files to the table below.

| Upstream path | Kine path | Card | Changes |
|---|---|---|---|
| `wasm/media-time.ts` | `packages/schema/src/editor-time.ts` | E1-T02a | rewritten in TS (no wasm): tick rounding, frame snap, floor and timecode; reduced to the integer helpers Kine needs; fps rate objects replaced by `24\|25\|30`. `fps/utils.ts` was read, nothing copied |
| `timeline/components/layout.ts, track-layout.ts` | `apps/desktop/src/renderer/editor/timeline/layout.ts` | E1-T03 | video track height, gap, labels column and ruler height kept; px snapped to the 4 px scale (65→64, 6→4, 22→24); other track types dropped until E3/E5 |
| `timeline/components/theme.ts` | `apps/desktop/src/renderer/editor/timeline/theme.ts` | E1-T03 | Tailwind classes and hex colours replaced by token names (map in the file header) |
| `timeline/defaults.ts` | `apps/desktop/src/renderer/editor/timeline/defaults.ts` | E1-T03 | only the timeline view state; text element defaults dropped (E6) |
| `timeline/controllers/zoom-controller.ts` | `apps/desktop/src/renderer/editor/timeline/zoom-controller.ts` | E1-T03 | class reduced to pure `scrollAfterZoom` and `wheelZoomFactor`; DOM and view-state saving dropped |
| `timeline/controllers/seek-controller.ts, playhead-controller.ts` | `apps/desktop/src/renderer/editor/timeline/seek-controller.ts, timeline/playhead-controller.ts` | E1-T03 | scrub session over a content-x callback (down, move, up) and the keep-playhead-visible scroll; snapping and the playhead-handle drag left for E3 |
| `timeline/scale.ts, zoom-utils.ts, ruler-utils.ts, pixel-utils.ts` | `apps/desktop/src/renderer/editor/timeline/geometry.ts` | E1-T03 | constants and formulas (50 px/s, zoom 0.1–100, ×1.7, label 120 px, tick 18 px, exponential slider) rewritten over integer ticks and `EditorFps`; listed here because `geometry.ts` carries them (not in the card's file list, read for the constants only) |
| `core/managers/playback-manager.ts` | `playback/playback-manager.ts` | E1-T04 | the wall-clock timer is replaced by the audio clock (`clock.ts`, new); drives the Kine store (`tick`/`seek`/`setPlaying`); EditorCore, volume, scrubbing dropped |
| `core/managers/audio-manager.ts` | `playback/audio-manager.ts` | E1-T04 | reduced to one lazily created AudioContext and scheduling of mediabunny buffers of main-track clips; no gain, mixing or other tracks |
| `core/managers/renderer-manager.ts` | `merged into playback/playback-manager.ts` | E1-T04 | draw only on a new frame index, latest request wins |
| `services/renderer/canvas-renderer.ts` | `preview/canvas-renderer.ts` | E1-T04 | 2D canvas, contained draw; wasm compositor, frame descriptor, perf spans dropped |
| `services/renderer/scene-builder.ts` | `preview/scene-builder.ts` | E1-T04 | main-track video and image clips only |
| `services/renderer/resolve.ts` | `preview/resolve.ts` | E1-T04 | picks the active node and its source time; effects, masks, animations dropped |
| `services/renderer/nodes/{base,root,visual,video,image}-node.ts` | `preview/nodes/*.ts` | E1-T04 | visual params cut to startTime/duration/trimStart; video node holds the Kine `assetId` (no File/url); image node is the type only |
| `media/{mediabunny,audio,types}.ts` | `playback/decoder.ts` | E1-T04 | not copied: the decoder is new code on mediabunny 1.66.5 (`UrlSource`, `VideoSampleSink`, `AudioBufferSink`); `media/types.ts` unused |
| `core/managers/commands.ts` | `apps/desktop/src/renderer/editor/commands/manager.ts` | E3-T01b | class and `EditorCore` singleton replaced by a pure `createCommandManager` over a project accessor; history entries hold id-keyed patches, not commands; user stack, redo cleared by a new command and selection restored only for commands that set one kept; ripple and reactors left for E3-T03b |
| `commands/base-command.ts` | `apps/desktop/src/renderer/editor/commands/types.ts` | E3-T01b | abstract `Command` with execute/undo/redo became `Command.apply(project, ctx) → EditResult \| null`; undo is derived from the patch |
| `commands/batch-command.ts` | `apps/desktop/src/renderer/editor/commands/manager.ts` (`batchCommand`) | E3-T01b | runs `apply` in order and keeps the latest selection result; one history entry |
| `commands/timeline/tracks-snapshot.ts` | `apps/desktop/src/renderer/editor/commands/patch.ts` | E3-T01b | whole-track snapshots replaced by `diffProject`/`applyPatch`, keyed by element, track and marker id, so undo keeps engine changes to other ids |
| `timeline/snapping/{types,build,resolve,threshold}.ts` | `apps/desktop/src/renderer/editor/timeline/snapping/{types,build,resolve,threshold}.ts` | E3-T02a | bookmark→marker, keyframe dropped, object params renamed, BASE_PX_PER_SECOND from geometry.ts |
| `timeline/{playhead-snap-source,element-snap-source}.ts, bookmarks/snap-source.ts` | `.../timeline/snapping/sources.ts` | E3-T02a | merged into one file; bookmarks are Kine markers; tracks come from the editor project |
| `timeline/placement/{types,compatibility,overlap,main-track,resolve,track-factory}.ts, insert-index.ts` | `.../timeline/placement/*` (insert-index folded into `resolve.ts`) | E3-T02a | track kinds main/overlay/audio; schema rules; ids `overlay-n`/`audio-n`; `apply.ts` not ported |
| `timeline/group-move/{types,build-group,resolve-move,snap,track-placement}.ts` | `.../timeline/group-move/*` | E3-T02a | ids instead of ElementRef; members sharing a source track share one target track; a target index below 0 plans new overlay tracks at the top, past the last plans audio tracks; frame snap |
| `commands/timeline/element/move-elements.ts` | `.../timeline/ops/move.ts` | E3-T02a | class command replaced by a pure `Command`; `nudgeCommand` is new |
| `timeline/controllers/{element-interaction,drag-drop}-controller.ts, drag-utils.ts` | `.../timeline/element-interaction.ts` | E3-T02b | reduced to element moves: a pointer session over a host interface (down, move, up, cancel), 4 px threshold, snap through `snapGroupEdges`, one `moveCommand` on up; resize, external drops and ripple dropped |
| `timeline/components/snap-indicator.tsx` | `.../timeline/SnapLine.tsx` | E3-T02b | Tailwind classes replaced by a token rule (1 px, `--brand-mark`) |
| `selection/*` | `.../store/editor-store.ts` (`select`, `selectAll`, `selectedIds`) | E3-T02b | state reduced to an id list with replace/toggle; no scopes or hit testing |
| `commands/timeline/element/split-elements.ts`, `actions/use-editor-actions.ts:221-300` | `.../timeline/ops/split.ts` | E3-T03a | pure `Command`; `<id>-<n>` ids; frame snap; split, split-left, split-right |
| `commands/timeline/element/delete-elements.ts` | `.../timeline/ops/delete.ts` | E3-T03a | pure `Command`; writes `excluded` for auto clips |
| `commands/timeline/element/update-elements.ts` | `.../timeline/ops/trim.ts` | E3-T03a | members built from the Kine project |
| `timeline/group-resize/{types,compute-resize}.ts` | `.../timeline/group-resize/*` | E3-T03a | retime dropped; frame-aligned bounds |
| `ripple/{shift,diff,apply}.ts` | `.../timeline/ripple/*` | E3-T03a | coverage-based diff over main, overlay and audio |
| `core/managers/commands.ts` (`applyRippleIfEnabled`) | `.../commands/manager.ts` (`rippleEnabled`) | E3-T03b | ripple runs inside `execute`, before the diff, so it is one history entry; moves and nudges skip it |
| `timeline/controllers/resize-controller.ts`, `timeline/hooks/use-timeline-resize.ts` | `.../timeline/resize-interaction.ts` | E3-T03b | one dragged edge; the clamp is the trim command run on a copy; snap through the E3-T02a sources; commit one trim on release, cancel on Escape |
| `commands/timeline/track/{add-track,remove-track,toggle-track-mute,toggle-track-visibility}.ts`, `timeline/track-capabilities.ts` | `.../timeline/ops/tracks.ts` | E3-T04 | pure `Command`s; overlay on top, audio at the end; main cannot be removed; removing a track records exclusions for linked clips |
| `commands/scene/{toggle-bookmark,remove-bookmark}.ts`, `timeline/bookmarks/utils.ts` | `.../timeline/ops/markers.ts` | E3-T04 | pure `Command`s; user markers have `sceneId: null`, `marker-<n>` ids; scene markers are refused |
| `services/renderer/scene-builder.ts` | `.../preview/scene-builder.ts`, `.../playback/resolve.ts` | E3-T04 | main and overlay tracks, bottom to top; hidden tracks and elements skipped |
| `actions/definitions.ts` (`ACTIONS`, `ACTION_DEFAULT_SHORTCUTS`), `actions/keybinding.ts` | `.../shortcuts/keymap.ts` | E3-T05 | reduced to the E3 actions; one table of labels and default keys, exact modifiers, ⌘ on macOS and Ctrl elsewhere; Kine adds M, R, ⌥←/→ and Esc |
| `services/renderer/nodes/{base,root,visual,video,image}-node.ts` | `apps/desktop/src/renderer/editor/render/nodes/*` | E6-T01b | visual adds transform, opacity, elementId, trackId and `startTime` for `timeOffset`; effects, masks, blend and retime dropped; video and image keep the Kine `assetId`. Replaces `preview/nodes/*` (E1-T04), deleted in E6-T01d |
| `services/renderer/scene-builder.ts` | `apps/desktop/src/renderer/editor/render/scene.ts` | E6-T01b, E6-T01c | `buildScene`, `buildTrackNodes`, `getVisibleSortedElements`; every visual element type (E6-T01c adds text, sticker, graphic). Replaces `preview/scene-builder.ts`, deleted in E6-T01d |
| `services/renderer/resolve.ts` | `apps/desktop/src/renderer/editor/render/resolve.ts` | E6-T01b | all active nodes with local times. Replaces `preview/resolve.ts`, deleted in E6-T01d |
| `services/renderer/canvas-renderer.ts`, `nodes/text-node.ts` `renderTextToContext` | `apps/desktop/src/renderer/editor/render/draw.ts`, `render/geometry.ts` | E6-T01b | 2D compositor, translate-rotate-scale matrix; wasm compositor dropped. Replaces `preview/canvas-renderer.ts`, deleted in E6-T01d |
| `text/{layout,background,typography,primitives,measure-element}.ts`, `nodes/text-node.ts` | `apps/desktop/src/renderer/editor/render/text/*`, `render/nodes/text-node.ts` | E6-T01c | positional args; Kine `EditorTextStyle`; padding and offset scale by stage height / 1080 (A-E6-T01c-1); animation dropped |
| `nodes/{graphic,sticker}-node.ts`, `graphics/*`, `params/*`, `stickers/*` | `apps/desktop/src/renderer/editor/render/nodes/*`, `render/graphics/*`, `render/stickers/*` | E6-T01c | see the E6-T01c report: only the `shapes` provider; an unknown key draws nothing; hex defaults built by `hexColor` |
| (no upstream) | `apps/desktop/src/renderer/editor/playback/playback-manager.ts`, `export/video.ts` | E6-T01d | preview and export call `buildRenderScene` and `drawFrame`; the old single-clip modules are gone |
| `fonts/system-fonts.ts` | `apps/desktop/src/renderer/editor/render/text/fonts.ts` | E6-T02 | the nine system families only; Google fonts and the font atlas not ported (A-E6-5) |
| `timeline/creation.ts` | `.../overlays/insert.ts` | E6-T02 | `DEFAULT_NEW_ELEMENT_DURATION` and the text element defaults; one pure `Command` placed through `resolveTrackPlacement` and `buildEmptyTrack` (A-E6-7) |
| `timeline/defaults.ts`, `commands/timeline/element/update-elements.ts` | `.../overlays/update.ts` | E6-T02 | text defaults come from `defaultTextStyle()` in the schema; the update is a patch merge into one element (A-E6-9) |
| `timeline/creation.ts` (new element defaults) | `.../overlays/elements.ts` | E6-T03 | image, sticker and graphic element factories with identity transform and opacity 1; graphic params are the definition defaults (A-E6-7) |
| `stickers/index.ts` (browse, search), `graphics/index.ts` (previews), `components/editor/panels/assets/*` (behaviour only) | `.../panels/MediaPanel.tsx` | E6-T03 | the panels call the shapes provider `search` and `buildGraphicPreviewUrl`; UI rebuilt on `K/`, no upstream markup copied |
| `preview/preview-coords.ts` | `apps/desktop/src/renderer/editor/preview/transform/coords.ts` | E6-T04 | behaviour only, written fresh: screen, stage and reference conversions on the stage height 1080 (A-E6-2) |
| `preview/element-bounds.ts` | `.../preview/transform/bounds.ts` | E6-T04 | behaviour only, written fresh: boxes through `render/geometry.ts` `nodeMatrix`; video and image contained, graphic 512, sticker 200, text measured |
| `preview/hit-test.ts` | `.../preview/transform/hit-test.ts` | E6-T04 | behaviour only, written fresh: topmost visible element under a point in the A-E6-3 order |
| `preview/controllers/transform-handle-controller.ts`, `preview/components/transform-handles.tsx` (behaviour) | `.../preview/transform/handles.ts`, `.../preview/TransformHandles.tsx` | E6-T04 | behaviour only, written fresh: move, uniform corner scale (min 0.01), rotate with 15 degree snap; UI rebuilt with tokens; snapping guides not ported |
| `timeline/audio-state.ts` | `apps/desktop/src/renderer/editor/audio/mix.ts` | E5-T02b | `clampDb`, `dBToLinear`; listed here as E5-T02b's report asked |
| `core/managers/audio-manager.ts` (gain path) | `apps/desktop/src/renderer/editor/playback/audio-manager.ts` | E5-T02b | one `GainNode` per scheduled element; listed here as E5-T02b's report asked |
| `media/waveform-summary.ts` | `apps/desktop/src/renderer/editor/audio/waveform.ts` | E5-T03b | `computePeakBuckets` → `summarize` (100 buckets per second, `round(peak × 255)`, `null` above 360 000 peaks, an `EditorWaveform` result) and `buildWaveformSampleBuckets` → `bucketsForClip` over integer ticks and the clip's `trimStart` |
| `timeline/audio-separation/index.ts` | `apps/desktop/src/renderer/editor/audio/extract.ts` | E5-T02c | extract and recover as pure `Command`s over the Kine project (A-E5-4); the audio element copies timing, volume, retime and muted; first free audio track else a new one; `updateAudioCommand` (volume, muted) is new |
| `retime/rate.ts`, `retime/resolve.ts` | `apps/desktop/src/renderer/editor/audio/retime.ts` | E5-T04a | `rateOf`, `clampRate` (0.01..5), `sourceAt`, `sourceSpan`, `durationForRate` over integer ticks with a frame-snapped duration; no keyframed rate curves; `timeline/ops/retime.ts` applies it as one `Command` (A-E5-6, A-E5-7) |
| `effects/definitions/blur.ts`, `effects/registry.ts` | `apps/desktop/src/renderer/editor/effects/definitions.ts` | E7-T02b | blur definition and registry only; shader/passes dropped |
| `effects/definitions/blur.ts` `intensityToSigma` | `apps/desktop/src/renderer/editor/effects/passes.ts` | E7-T02b | `blurSigma`, `canvasFilter` for the canvas path |
| `nodes/effect-layer-node.ts` | `apps/desktop/src/renderer/editor/render/nodes/effect-layer-node.ts` | E7-T02b | extends VisualNode so `resolveFrame` finds it by time |
| `nodes/{color,blur-background}-node.ts` | `apps/desktop/src/renderer/editor/render/nodes/background-node.ts` | E7-T02b | one node class, `kind` colour/blur |
| `visual-node.ts`, `scene-builder.ts:168-268`, `canvas-renderer.ts` | `apps/desktop/src/renderer/editor/render/nodes/visual-node.ts`, `scene.ts`, `draw.ts` | E7-T02b | effects field, background first, layered canvas draw |
| `commands/timeline/element/effects/*`, `timeline/placement` (effect layer) | `apps/desktop/src/renderer/editor/effects/commands.ts` | E7-T02c | add, remove, enable and params edits as pure `Command`s keyed by element and effect id; effect layer placed like `overlays/insert.ts` (A-E6-7); `setBackground` is new |
| `effects/components/{effects-tab,assets-view}.tsx`, `background/blur.ts` | `apps/desktop/src/renderer/editor/panels/MediaPanel.tsx` (Effects tab), `apps/desktop/src/renderer/editor/panels/properties/EffectsProperties.tsx` | E7-T02c | behaviour only (add to clip, add layer, intensity 0 to 100, background blur 0 to 500 step 10, default 10); UI rebuilt from kit components |
| `masks/utils.ts`, `masks/dimensions.ts`, `masks/builtin/box-like.ts` (rotatePoint) | `apps/desktop/src/renderer/editor/masks/geometry.ts` | E7-T03a | half-plane and line-edge helpers, min dimension, rotatePoint kept; Path2D and snapping helpers replaced by context-tracing helpers (`placeInBox`, `tracePolygon`) |
| `masks/feather.ts`, `services/renderer/mask-feather.ts` | `apps/desktop/src/renderer/editor/masks/feather.ts` | E7-T03a | GPU feather replaced by `blur(feather x k / 2 px)` (A-E7-7) |
| `masks/registry.ts`, `masks/types.ts` | `apps/desktop/src/renderer/editor/masks/registry.ts` | E7-T03a | registry cut to `defaultParams`, `isActive`, `drawMask`, `drawStroke`; icons, ParamDefinitions, interaction, snap and param-update dropped (A-E7-8) |
| `masks/builtin/box-like.ts` | `apps/desktop/src/renderer/editor/masks/box-like.ts` | E7-T03a | defaults, stroke offset, box geometry; shared `defineBoxMask`; Path2D builders trace onto the context; strokes scaled by k |
| `masks/builtin/definitions/{rectangle,cinematic-bars,ellipse,diamond,star,heart}.ts` | `apps/desktop/src/renderer/editor/masks/definitions/*.ts` | E7-T03a | path geometry unchanged; interaction/overlay/param-update dropped |
| `masks/builtin/definitions/split.ts` | `apps/desktop/src/renderer/editor/masks/definitions/split.ts` | E7-T03a | half-plane polygon, stroke segment and gradient feather kept; Path2D replaced by context paths |
| `masks/builtin/definitions/text.ts` | `apps/desktop/src/renderer/editor/masks/definitions/text.ts` | E7-T03a | measuring and drawing through E6 `render/text/*`; stroke text loop inlined |
| `masks/freeform/{definition,path}.ts` | `apps/desktop/src/renderer/editor/masks/freeform/{definition,path}.ts` | E7-T03a | only local-to-box mapping, cubic path tracing, defaults, isActive and renderers; editing, parsing, segment search dropped |
| `masks/index.ts`, `builtin/definitions/index.ts` | `apps/desktop/src/renderer/editor/masks/index.ts` | E7-T03a | registry setup and `buildDefaultMask`; no icons or uuid |
| `services/renderer/compositor/frame-descriptor.ts:380-490` (buildMaskArtifacts) | `apps/desktop/src/renderer/editor/render/draw.ts` | E7-T03a | first mask only; GPU mask texture replaced by layer + destination-in/out; stroke layer drawn after |
| `services/renderer/nodes/visual-node.ts` | `apps/desktop/src/renderer/editor/render/nodes/visual-node.ts` | E7-T03a | `masks` param added |
| `commands/timeline/element/masks/*` | `apps/desktop/src/renderer/editor/masks/commands.ts` | E7-T03b | set, update and remove as pure `Command`s keyed by element id; one mask `mask-1` per element (A-E7-8) |
| `masks/components/masks-tab.tsx` | `apps/desktop/src/renderer/editor/panels/properties/MaskProperties.tsx` | E7-T03b | behaviour only (type menu, fields per mask type, remove); UI rebuilt from kit components |
| `animation/types.ts` | `apps/desktop/src/renderer/editor/animation/types.ts` | E7-T04a | Kine paths (A-E7-9), flat channels only, schema types; `volume` dropped (A-E7-10) |
| `animation/bezier.ts` | `apps/desktop/src/renderer/editor/animation/bezier.ts` | E7-T04a | types and default handles only |
| `animation/interpolation.ts` | `apps/desktop/src/renderer/editor/animation/interpolation.ts` | E7-T04a | `valueAt` alias; composite code dropped |
| `animation/keyframes.ts` | `apps/desktop/src/renderer/editor/animation/keyframes.ts` | E7-T04a | upsert, remove, retime, interpolation, split (de Casteljau), clamp; new `shiftAnimations`; bindings and curve edits dropped; a split key past the cut gives the empty side a hold key |
| `animation/{path,channel-data,values,keyframe-query,property-groups,effect-param-channel,graphic-param-channel}.ts` | `apps/desktop/src/renderer/editor/animation/*.ts` (same names) | E7-T04a | cut to flat channels and the Kine paths |
| `animation/resolve.ts`, `rendering/animation-values.ts`, setting rule of `components/editor/panels/properties/components/property-param-field.tsx` | `apps/desktop/src/renderer/editor/animation/resolve.ts` | E7-T04a | `resolveAnimated`, `setAnimatedProperty` over the Kine element shape |
| `components/editor/panels/properties/components/keyframe-toggle.tsx` | `apps/desktop/src/renderer/editor/panels/properties/KeyframeToggle.tsx` | E7-T04b | press rule (a key at the playhead frame) and add/remove behaviour; UI is a kit icon `ToggleButton`; commands in `animation/commands.ts` |
| `timeline/controllers/keyframe-drag-controller.ts` | `apps/desktop/src/renderer/editor/timeline/keyframe-drag.ts` | E7-T04b | the pure part: pointer delta to a frame-snapped, clamped time that snaps to the playhead; the controller class and the curve handles dropped |
| keyframe markers of `timeline/components/timeline-element.tsx` | `apps/desktop/src/renderer/editor/timeline/Keyframes.tsx` | E7-T04b | one diamond per key time, keys of all paths merged; select, move, delete and key navigation rebuilt over the Kine store |
| `transcription/{caption,caption-defaults,types}.ts` | `apps/desktop/src/renderer/editor/captions/chunk.ts` | E8-T02a | same algorithm; positional args; seconds in and out |
| `subtitles/types.ts` | `.../captions/subtitles/types.ts` | E8-T02a | imports re-pointed to `RE/render/text`; colour is `#rrggbb` |
| `subtitles/srt.ts` | `.../captions/subtitles/srt.ts` | E8-T02a | unchanged behaviour |
| `subtitles/parse.ts` | `.../captions/subtitles/parse.ts` | E8-T02a | unchanged behaviour |
| `subtitles/ass.ts` | `.../captions/subtitles/ass.ts` | E8-T02a | colours always `#rrggbb` (no alpha); one "Ignored ASS style field: <name>" warning per field (borderstyle, outline, shadow, angle, scalex, scaley) replaces the single generic warning |
| `subtitles/build-subtitle-text-element.ts` | `.../captions/build.ts` | E8-T02a | measures with `RE/render/text` on the 1080 reference stage; emits a Kine `text` element; frame-snapped ticks |
| `subtitles/insert.ts` | `.../captions/insert.ts` | E8-T02a | pure `apply` over the editor project; overlap push and one-frame skip are Kine's |
| `subtitles/components/assets-view.tsx` | `.../panels/Captions.tsx` | E8-T02b | generate and import flow and messages only; kit controls replace the markup; no toast, the messages are `role="alert"`/`status` lines |
| none | `.../captions/map.ts`, `.../captions/style.ts` | E8-T02a | new (A-E8-5, A-E8-6) |
| `services/transcription/worker.ts` | `packages/core/src/transcribe/worker.ts` | E8-T01c | rewritten for `worker_threads`: local model dir only, `allowRemoteModels=false`, chunk mapping and 30 s / 5 s chunking per research; upstream file not fetched (A-E8-T01c-4) |
| `transcription/languages.ts` | `apps/desktop/src/renderer/editor/captions/run.ts` | E8-T01d | language names only (auto-detect plus the ten codes of the schema); the list lives in `@kine/schema` |
| `transcription/diagnostics.ts` | `apps/desktop/src/renderer/editor/captions/run.ts` | E8-T01d | the "No audio detected…" text only (`NO_AUDIO_TEXT`); upstream file not fetched, text from the card (A-E3-17) |

## Paths per slice

All paths are under `apps/web/src/` at the pinned commit. Paths only; nothing is copied by the card that wrote this list.

### E1 Assemble and play
- `timeline/components/layout.ts`, `track-layout.ts`, `theme.ts`: track and clip geometry
- `timeline/components/timeline-ruler.tsx`, `timeline-tick.tsx`, `timeline-playhead.tsx`: ruler and playhead (read-only render)
- `timeline/components/timeline-track.tsx`, `timeline-element.tsx`: track rows and clip blocks
- `timeline/controllers/seek-controller.ts`, `playhead-controller.ts`, `zoom-controller.ts`: scrub and zoom
- `timeline/hooks/use-timeline-seek.ts`, `use-timeline-playhead.ts`, `use-timeline-zoom.ts`, `use-scroll-sync.ts`: hooks over those controllers
- `timeline/defaults.ts`, `element-utils.ts`, `creation.ts`: element and track defaults
- `core/managers/playback-manager.ts`, `audio-manager.ts`, `timeline-manager.ts`, `renderer-manager.ts`: play clock, audio clock, scene feed
- `services/renderer/canvas-renderer.ts`, `scene-builder.ts`, `resolve.ts`, `nodes/{base,root,visual,video,image}-node.ts`: preview frame render
- `media/mediabunny.ts`, `media/audio.ts`, `media/types.ts`, `media/thumbnail.ts`: decode via mediabunny
- `wasm/media-time.ts`, `fps/utils.ts`: tick and frame-rate maths
- `preview/components/preview-viewport.tsx`, `preview/zoom.ts`: preview viewport

### E2 Live sync
- none: reconciler, placeholders and edit protection are Kine-specific (no upstream counterpart)

### E3 Core editing
- `commands/timeline/element/{split,move,delete,duplicate,update,insert}-elements.ts`: edit commands
- `commands/timeline/track/*`: add, remove, mute, hide tracks
- `commands/timeline/tracks-snapshot.ts`, `core/managers/commands.ts`: undo/redo
- `timeline/snapping/*`, `timeline/group-move/*`, `timeline/group-resize/*`: snapping, multi-move, trim
- `timeline/placement/*`: overlap and track placement
- `ripple/*`: ripple edits
- `selection/{state,scope,editor-selection,hit-testing}.ts`, `core/managers/selection-manager.ts`: selection
- `timeline/controllers/{element-interaction,drag-drop,resize}-controller.ts`: pointer interaction
- `timeline/bookmarks/*`: markers
- `commands/timeline/clipboard/*`, `clipboard/*`, `core/managers/clipboard-manager.ts`: copy and paste

### E4 Export
- `export/{index,defaults,mime-types}.ts`: export options and mime types
- `services/renderer/scene-exporter.ts`: render-path frame loop
- `services/renderer/canvas-renderer.ts`, `canvas-utils.ts`: frame render for encode
- `media/audio-mastering.ts`, `media/mediabunny.ts`: audio mix and muxing
- `components/editor/export-button.tsx`: export flow reference only (UI uses `K/`)

### E5 Audio
- `timeline/{audio-constants,audio-display,audio-state}.ts`, `timeline/audio-separation/index.ts`: audio track state
- `timeline/components/audio-waveform.tsx`, `audio-volume-line.tsx`, `media/waveform-summary.ts`: waveform and volume line
- `retime/*`: speed and audio stretch
- `commands/timeline/element/toggle-source-audio-separation.ts`: split audio from video
- `core/managers/audio-manager.ts`: mixing

### E6 Overlays
- `services/renderer/nodes/{text,image,sticker,graphic}-node.ts`: overlay render nodes
- `preview/components/{transform-handles,overlay-layer,text-edit-overlay,snap-guides}.tsx`: on-canvas handles
- `preview/controllers/*`, `preview/{element-bounds,hit-test,preview-coords,preview-snap}.ts`: transform interaction
- `text/*`, `stickers/*`, `graphics/*`: overlay content models

### E7 Effects
- `effects/*`: effect definitions
- `commands/timeline/element/effects/*`: effect commands
- `commands/timeline/element/masks/*`, `masks/*`, `services/renderer/mask-feather.ts`: masks
- `commands/timeline/element/keyframes/*`, `animation/*`, `rendering/animation-values.ts`: keyframes
- `timeline/components/graph-editor/*`: easing curve editor
- `services/renderer/nodes/{effect-layer,blur-background}-node.ts`, `effect-preview.ts`: effect render
- `services/renderer/compositor/*`, `gpu-renderer.ts`, `wasm/index.ts`: opencut-wasm compositor

### E8 Captions
- `transcription/*`: transcription models, languages, caption building
- `subtitles/*`: caption import and layout
