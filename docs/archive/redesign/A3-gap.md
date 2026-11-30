# A3 Gap analysis

Analyst: A3 (gap). Branch `feature/app-design-system-update` at `9cee78e`. Read-only pass. No build, test or lint command was run (A1 records the baseline); statuses come from the code read below and the evidence in `docs/kine-system-design-handoff/MIGRATION.md` §4 and §8. I spot-checked that evidence against the code.

Status values: **done** = behaves as specified in the live app (or, for pure rules, in the shared component). **partial** = drawn or built only in a `?fixture=` screen, or built with gaps. **missing** = no code. **n/a** = not chosen or out of V1 scope. A fixture-only item is **partial** because the live app does not render it.

Key fact behind most rows: the design components for the outline, toolbar, zoom control, minimap, inspector, scene panel, Idea/Film/Editor nodes and Home A are imported only by `renderer/fixtures/*` (checked with grep for each component name). The live project screen renders `RootCanvas` or the per-scene `SceneCanvas` and nothing else (`apps/desktop/src/renderer/canvas/ProjectScreen.tsx:65`). The live Home renders the old project list (`home/HomeScreen.tsx:11,135`).

## 1. Reference screens (SCREEN-MAP.md)

| Screen | Status | Nearest code | Missing |
|---|---|---|---|
| `home-a-history.html` | partial | `home/studio/HomeA.tsx`, `fixtures/HomeAHistory.tsx` (region diff 0.27 %, MIGRATION.md:237) | Not live. HomeScreen still renders `ProjectsBody` (`home/HomeScreen.tsx:135`). No backend (studio library, history, jobs), see §5 |
| `home-a-empty.html` | partial | `home/studio/HowItWorks.tsx`, `fixtures/HomeAEmpty.tsx` (0.29 %) | Not live. "New project" not wired to `project.create` from this screen |
| `home-b-history.html`, `home-b-empty.html` | n/a | none | Owner chose variant A (MIGRATION.md:3, LEDGER.md:4). Build nothing |
| `home-spec.html` | partial | `home/studio/Composer.tsx`, `RefsStrip.tsx`, `GenCard.tsx`, `logic.ts` | Model menu and tag menu built on fixture models (`home/studio/types.ts:4`), not on manifests. Missing: option fallback and its toast (H2), add from the file picker or drag-drop, the limit block (H4), the card lifecycle driven by real jobs (H8) |
| `canvas-app-view.html` | partial | `fixtures/CanvasAppView.tsx` with `canvas/design/{OutlineTree,CanvasToolbar,ZoomControl,Minimap,Inspector}.tsx` (0.40 %) | None of these five render in the live project screen. The live shell has no 240 px Outline panel. The inspector buttons, the Outline/Assets switch and the Canvas/List switch are inert (MIGRATION.md:227-228) |
| `canvas-full-pipeline.html` | partial | `fixtures/CanvasFullPipeline.tsx` (0.14 %); live `RootCanvas.tsx` + `nodes/*Node.tsx` | Live app has no Idea, Film or Video editor node (`nodes/` has Script, Scenes, Sheet, Style, Shots, ShotCard only; `canvas/nodeTypes.ts:72`). Shots live on a per-scene sub-canvas, not as an 828 px strip node (`nodes/ShotsNode.tsx:1-4`). Live positions do not follow W8 (`packages/core/src/domain/layout.ts:3-19`) |
| `canvas-node-spec.html` | partial | `fixtures/CanvasNodeSpec.tsx` (0.47 %); live `cards/GenerationCard.tsx`, `canvas/design/VideoCard.tsx` | Live cards lack reference avatars and the Draft 480p / Final quality label. Live sheet nodes lack the add-variant menu. Sheet body sits behind a dev flag (`nodes/SheetNode.tsx:87`) |
| `scene-review.html` | partial | `scenes/design/ScenePanel.tsx`, `fixtures/ScenePanelFixture.tsx` | Fixture only. Live Scenes rows do not open a panel. No engine for Edit with Claude, Undo or per-scene approval |
| `scene-approve-confirm.html` | partial | `scenes/design/ApproveSceneDialog.tsx` | Fixture only. No `scene.approve` command, only list-level `scenes.approve` (`packages/core/src/commands/scene/scenes-approve.ts:1-2`) |
| `scene-approved.html` | partial | `ScenePanel.tsx` approved state | Fixture only. Generate videos in the panel is inert (MIGRATION.md:157) |

## 2. Workflow IDs (workflow-requirements.md)

| ID | Status | Nearest code | Missing |
|---|---|---|---|
| W1 | partial | `packages/schema/src/events/node.ts:4` `NODE_TYPES = idea, script, scenes, sheet, style, shots, shot` | `film` and `editor` types are absent. `style` and `shot` (one node per shot on the scene canvas) are not in the design. Idea has no live component and falls back to `FallbackNode` (`canvas/nodeTypes.ts:55-69`) |
| W2 | partial | `canvas/live/edges.tsx:2-3,35` (Script to each Sheet, no Sheet-to-Shots edge) | Lettered reference avatars on cards are missing. Auto-attach of locked looks to shots is not built (PLAN 2.12 not started, `docs/PHASE-2-STATUS.md`). Voices are not built (slice 5) |
| W3 | partial | `packages/core/src/domain/node.ts` `ensureNode` idem_key; `commands/scene/create-videos.ts:22-26`; `commands/script/approve.ts` | The engine dedupes. The UI does not focus the existing node on a second press: Create videos switches to the scene canvas (`nodes/ScenesNode.tsx:444-447`). No "Continue" control exists |
| W4 | partial | `events/node.ts:5-6` states preparing, working, ready, failed, interrupted, paused; approval none, approved, locked; `commands/node/retry.ts` | Extra `paused` state not in the design. The Locked badge and read-only state hold only for Script. Retry is wired only on Scenes (`nodes/ScenesNode.tsx:452`) |
| W5 | missing | `domain/layout.ts:2` ("Idea (slice 8)") | Idea node and Skip are not built (PLAN 8.01-8.03) |
| W6 | partial | `commands/script/approve.ts`, `commands/script/edit.ts:1`; `packages/core/src/project/schema.ts:98` (`script_version_one_approved_uq`) | Read-only after approval works. "Duplicate as new version" is not built (MIGRATION.md:174). The schema allows only one approved version per project, and the PRD says duplicate the *project* (`docs/PRD.md:135`) |
| W7 | partial | `canvas/design/EditorNodeView.tsx` (fixture) | No live node, no `editor` type |
| W8 | missing | `domain/layout.ts:3-19` (Script 0, Scenes 600, Shots 1300 step 260, Sheets row at y -560 step 380, Style y -560) | Every column and y rule differs from W8. Port position is done in the frame (MIGRATION.md:172) |
| W9 | done | `canvas/live/lod.ts`, commits `842f15b`, `78dd853`; `tests/behavior/C7-*.spec.ts` | Shadow still drawn below 40 % (MIGRATION.md:200) |
| W10 | partial | `SUBJECT_KINDS` (`schema/src/llm/script-extract.ts:34`); `LookRowSchema` (`schema/src/entities.ts:341`) | Variants exist as looks for all kinds. Subjects are not created in the live app: extraction 2.01 is WIP on `task/02/2.01`, and the renderer never calls `subject.create` (grep) |
| W11 | partial | `packages/core/src/llm/templates/sheet.ts:29,37` (character three views; prop front, side, back, detail) | Location 16:9 wording not checked. Variant output aspect is not enforced |
| W12 | partial | `sheets/SheetGenerateDialog.tsx:22-23` (prompt and model text only); `sheet.generate` payload (`schema/src/commands/sheet.ts:7-11`) lookId, prompt, modelId; `commands/sheet/upload.ts` | The prompt is a template, not written by Claude. There are no reference images, no skills and no model picker in the payload or UI. Upload exists in the engine and is wired (`sheets/LookList.tsx:69`), but it accepts webp and does not ask for the variant name at upload (`upload.ts:16`) |
| W13 | partial | `sheets/LookList.tsx:59-110` (empty well, Upload and Generate with AI buttons) | Behind the dev flag. The add-variant menu (dashed chip with two choices) is not built (MIGRATION.md:176) |
| W14 | partial | `sheets/LockDialog.tsx:91`, `LookList.tsx:70` call `look.lock`; `commands/subject/look-update.ts:1-3` | **`look.lock` has a schema (`schema/src/commands/subject.ts:79,94`) but no core handler.** The only command files are `look-create`, `look-update`, `identity/register` (`ls packages/core/src/commands/subject`). Lock and unlock fail at runtime. 2.08 is WIP on `task/02/2.08` |
| W15 | partial | `IdentityRowSchema` (`entities.ts:355`); `look.voice_ref_asset_id` (`entities.ts:341`); `commands/identity/register.ts` | Identity registration exists. The voice reference upload or record is not built (slice 5) |
| W16 | partial | `nodes/ScenesNode.tsx:166,174,296` | Rows show "Has shots" / "No shots", not Not approved, Approved, In progress, All approved. Approve list is a list-level action. Rows are virtualized and editable inline (not in the design) |
| W17 | partial | `scenes/design/ScenePanel.tsx` (fixture) | Not live. No query returns a scene with characters, looks used, location variant, props and film look |
| W18 | partial | `ScenePanel.tsx`; `tests/behavior/R2-*.spec.ts` | UI only. No engine command for a scene-scoped Claude edit and no undo |
| W19 | partial | `ApproveSceneDialog.tsx`; `R3` spec | UI only. The engine has `scene.approved_at` (`entities.ts:167`) but nothing writes it (grep `approved_at =` finds only script approve) |
| W20 | partial | `commands/scene/create-videos.ts:15-30` | Does not check approval: any scene gets a Shots node. Node starts `ready`, and Claude does not split the scene (`scene.splitShots` PLAN 3.02 not built). Button reads "Create videos" (`ScenesNode.tsx:174`). Second press does not focus |
| W21 | done (engine) | `commands/card/generate.ts` runs only on press (`nodes/ShotCardNode.tsx:198`) | "Generate drafts" batch is missing (PLAN 3.08). Planned autopilot (PLAN 3.16) conflicts, see §4 |
| W22 | partial | `canvas/SceneCanvas.tsx`, `nodes/ShotCardNode.tsx`, `nodes/ShotsNode.tsx:1-4` | Cards are separate nodes on a sub-canvas, not a strip inside an 828 px Shots node. The chain icon between cards and the footer (approved count, Generate drafts, Finalize approved) are missing |
| W23 | partial | `cards/GenerationCard.tsx:127,168-169` (`blocked_chain` shows Waiting with clock) | No lock glyph. The reference draws none either (conflict, MIGRATION.md:199). Chain logic (PLAN 6.04) not built; `chain_prev` is always false at create (`commands/shot/create.ts:110`) |
| W24 | partial | `cards/GenerationCard.tsx`; `ATTEMPT_STATES` (`events/attempt.ts:5-16`) | Avatars and quality missing. `cancelled` and `lost` exist outside the design. Approved card state needs take approval (PLAN 3.06), which is not built |
| W25 | missing | `TAKE_KINDS draft, final` (`entities.ts:44`); manifest `draft` (`schema/src/manifest.ts:148-153`) | No draft-then-finalize flow (PLAN 3.05) |
| W26 | missing | `canvas/design/FilmNodeView.tsx` (fixture) | No Film node type, no export (slice 4 not built) |
| W27 | missing | `card.selected_take_id` (`entities.ts:199`) is the source a Film view could derive from | No command selects a take (PLAN 3.06) |

### Domain invariants versus the schema

| Invariant | Status | Evidence and gap |
|---|---|---|
| One Script with versions; approved version immutable | partial | `script_version` rows, `project.script_locked_version_id` (`entities.ts:125,155`). At most one approved version (`project/schema.ts:98`), so W6 duplicate-and-approve needs a schema change |
| Scene belongs to a Script version, has approval, approved content immutable | partial | `SceneRowSchema` (`entities.ts:167-179`) has no script version FK. `approved_at` exists but nothing writes it. Edits are blocked only once `shots_node_id` is set (`commands/scene/update.ts:18`) |
| Sheet has type and Variants; Variant has one image, name, source, locked | partial | `subject.kind`, `look.name`, `look.locked_sheet_asset_id` (`entities.ts:330-352`). Source exists only indirectly as `asset.origin` (`entities.ts:271`). No lock handler |
| Shot: one Scene, order, chain link, quality, Takes, 0 or 1 selected, approval | partial | `shot.scene_id`, `order_key`, `chain_prev`, `status`, `approved_at` (`entities.ts:182-196`); `card.selected_take_id`. No shot-level quality: quality lives on `take.kind` |
| Take provider job states | done | `ATTEMPT_STATES` (`events/attempt.ts:5-16`), `JobRowSchema` (`entities.ts:252`). Extra `cancelled`, `lost` |
| Shots node only after Scene approval; spends nothing | partial | Spends nothing (`create-videos.ts`). Approval is not checked |
| Variant cannot unlock or be replaced while a Shot uses it | partial | `shot_look` table (`entities.ts:373`), `lookUsage` used by `look-update.ts:5`. Unlock path is missing |

## 3. Behavior IDs (behavior-and-motion.md)

### Motion

| ID | Status | Nearest code | Missing |
|---|---|---|---|
| M1 | partial | `bundle.css` via `renderer/main.tsx:4`; `tests/behavior/M1-hover-transition.spec.ts` | `.k-chip` has no transition in `bundle.css`; the chip case is `test.fail` (MIGRATION.md:198) |
| M2 | done | `M2-durations.spec.ts`; motion lint clean (MIGRATION.md:235) | |
| M3 | partial | `k-slide`, `k-spin` in `bundle.css` | Menu and tooltip fade not implemented (MIGRATION.md:150) |
| M4 | done | `canvas/live/moving.ts`; `M4-no-node-animation.spec.ts` | |
| M5 | done | `bundle.css:6` reduced-motion rule, no override in the renderer (grep `transition`/`@keyframes` in renderer CSS: none) | No dedicated spec |
| M6 | done | `M6-no-animation-libraries.spec.ts` | |
| M7 | done | `M7-hover-*.spec.ts` | |
| M8 | done | `M8-panel-dialog-instant.spec.ts` (scene panel fixture) | Live panels do not exist yet |

### Home (all fixture-only; MIGRATION.md D2 blocks live Home until the backend exists)

| ID | Status | Nearest code | Missing |
|---|---|---|---|
| H1 | partial | `home/studio/logic.ts:20` `modelForType`; `H1-*.spec.ts` | Runs on fixture models. "No model" opening Manage providers has no destination page |
| H2 | missing | `Composer.tsx:125` maps `model.options` | No fallback to the default and no toast (no Toast component in the renderer; grep `k-toast` finds nothing) |
| H3 | partial | `logic.ts:5` `groupByProvider`; `H3-*.spec.ts` | Not fed by `catalog.models` availability (`schema/src/queries/catalog.ts:6-15`) |
| H4 | partial | `logic.ts:47` `refsCounter`; `RefsStrip.tsx:51` Add tile calls `onAdd` | No file picker, no drag-drop, no limit block in `warning-text` |
| H5 | done (fixture) | `logic.ts:27,36`; `H5-*.spec.ts` | |
| H6 | done (fixture) | `H6-*.spec.ts` | |
| H7 | missing | `Composer.tsx:139` send button, `onSend` optional | No card created on send. Conflicts with `docs/spec/16-studio.md` §3.2 ("Cleared on submit") |
| H8 | partial | `GenCard.tsx:13` draws every state label | No job behind it. Spec 16 §5 names the first phase `enhancing`, the design says "Refining prompt" |
| H9 | missing | Engine coalesces frames (`store/apply-frame.ts`, PLAN 1.08) for projects | No studio stream |
| H10 | partial | `cards/player-pool.ts`; `H10-hover-proxy-cap.spec.ts` covers canvas shot cards (`d42c77d`) | Home `GenCard` has no hover player |
| H11 | partial | `H11-favorite-star.spec.ts` | No `take.favorite` column, no command |
| H12 | partial | `logic.ts:56` `matchesFilter`; `H12-*.spec.ts` | Fixture only. Spec DL-45 makes Favorites a fourth segment; the design makes it a separate toggle |
| H13 | partial | `H13-failed-card.spec.ts`; `content_rejected` is not in `RETRYABLE` (`packages/core/src/providers/byteplus/errors.ts:45-53`) | Retry not wired for Home |
| H14 | partial | `H14-*.spec.ts`; engine `attempt.confirmUnknown`, `tracker/recover.ts` | Home not wired |
| H15 | partial | `H15-*.spec.ts`; `PAUSE_REASONS` include `offline` (`events/attempt.ts:17`) | No connectivity monitor (PLAN 3.10 not built; no `core/connectivity`), so there is no auto-resume |
| H16 | done (fixture) | `HowItWorks.tsx`; `H16-*.spec.ts` | Grid swap on first submit needs H7 |
| H17 | missing | none | No Studio library or history persistence (§5) |

### Canvas

| ID | Status | Nearest code | Missing |
|---|---|---|---|
| C1 | partial | `canvas/live/flow.ts:6-7` (0.1 to 4) | Zoom value control is fixture only (`design/ZoomControl.tsx`), so click-to-reset is not live. Perf regression at 10 % (MIGRATION.md:182-189) |
| C2 | missing | Space-to-pan is React Flow default (`flow.ts:18-19`) | ⌘K, V, H, N, ⇧1 not bound; no Kbd in tooltips (MIGRATION.md:222) |
| C3 | done | `C3-*.spec.ts`, `canvas/live/edges.tsx` | |
| C4 | partial | `flow.ts:17-20` `selectionOnDrag`; `C4-marquee-select.spec.ts` | Marquee is React Flow's dotted box, not dashed `brand-mark` (MIGRATION.md:171) |
| C5 | partial | `ensureNode` idem_key | No Continue control. A second press does not focus the node (W3) |
| C6 | partial | `commands/node/retry.ts`; Scenes onRetry (`ScenesNode.tsx:452`); card Retry (`GenerationCard.tsx:349`) | Not every node shows Retry (Script, Sheet, Shots) |
| C7 | done | `lod.ts`, `C7-*.spec.ts` | Shadow kept (bundle has no low-detail class) |
| C8 | partial | `design/OutlineTree.tsx`; `C8-*.spec.ts` on fixture | Not live |
| C9 | partial | `design/Minimap.tsx`; `C9-*.spec.ts` on fixture | Not live |
| C10 | missing | none (grep `onKeyDown` in canvas and nodes: none) | Focusable nodes, Enter, Delete with confirmation, arrow navigation |
| C11 | partial | `GenerationCard.tsx:127,168` | No lock glyph; reference conflict (MIGRATION.md:199) |
| C12 | partial | `overlay/Overlay.tsx:1` ("thin-path subset") | Detail overlay has no take strip and no inspector layout. No reference HTML for the overlay |
| C13 | done (engine) | `card.generate` only on press | Generate drafts is missing (W21) |

### Sheets and scenes

| ID | Status | Nearest code | Missing |
|---|---|---|---|
| R1 | missing | `ScenePanel.tsx` (fixture) | Live row click does not open the panel |
| R2 | partial | `R2-*.spec.ts` (fixture) | No engine |
| R3 | partial | `R3-*.spec.ts` (fixture) | No per-scene approve command |
| R4 | partial | `R4-*.spec.ts` (fixture) | Depends on R3 |
| R5 | partial | `scene.createVideos` creates the node only | No approval gate; the shot split is missing |
| R6 | partial | `R6-*.spec.ts` (fixture) | Live "Create videos" is never locked (`ScenesNode.tsx:174`) |
| R7 | partial | `SheetGenerateDialog.tsx`, `sheet.upload` | Same gaps as W12 and W13 |

### Global

| ID | Status | Nearest code | Missing |
|---|---|---|---|
| G1 | done | `G1-*.spec.ts` (shared Dialog, approve dialog) | `overlay/Overlay.tsx` uses its own `trapTab` (`Overlay.tsx:85`); its focus return is not checked |
| G2 | done | `home/studio/menu-keys.ts`; `G2-*.spec.ts` | Only Home fixture menus exist |
| G3 | done (vacuous) | No toasts exist | A Toast component is needed for H2 |
| G4 | partial | `shell/Banner.tsx`; `G4-*.spec.ts` | No live sources (connectivity is `null`, MIGRATION.md:147) |
| G5 | done | `G5-*.spec.ts` | |
| G6 | partial | `shell/TitleBar.tsx`; `G6-*.spec.ts` | One project at a time (store `ui.projectId`, MIGRATION.md:144) |
| G7 | done | `renderer/theme.ts`; `G7-*.spec.ts` | No override UI (unspecified) |
| G8 | done | `main/window-state.ts`; `G8-*.spec.ts` | |
| G9 | partial | Engine error messages | Not audited per string; no spec |
| G10 | done | Guard G10 (`scripts/guard.sh`), MIGRATION.md:91 | No spec |

Behavior specs that do not exist yet in `apps/desktop/tests/behavior/`: H2, H4, H7, H8, H9, H17, C2, C5, C6, C10, C11, C12, C13, R1, R5, R7, G3, G9, G10, M3, M5.

## 4. Unspecified: canvas features in the PRD or plans, not built, not in the approved design

These need an owner decision (keep, drop, or design first). Do not guess.

| # | Feature | Source | Note |
|---|---|---|---|
| U1 | Scene autopilot (split, prompts, submit all drafts in one click) | `docs/PRD.md:24,408`; PLAN 3.16 | Conflicts with W21 and C13 ("nothing generates automatically") |
| U2 | Keyframe cards (start/end frame generate and approve) | PRD:181; PLAN 6.01-6.02; `CARD_KINDS keyframe_start/end` (`entities.ts:43`) | No keyframe card in any reference |
| U3 | Use last frame as next start, stale-chain warning | PRD:214; PLAN 6.03, 6.05; `shot.stale_chain_at` (`entities.ts:182`) | Chain icon is drawn; how a chain is created is not |
| U4 | Generation form side panel from the manifest (model, params, refs, skills) on canvas cards | PRD:191-194; PLAN 3.04 | The design has an inspector, not a form |
| U5 | Take management: approve/reject with reasons, compare side-by-side, revise after reject | PRD:204,214; PLAN 3.06, 3.14 | Inspector shows inert Compare and Approve take (MIGRATION.md:228) |
| U6 | Variants per generation (n takes) | PLAN 3.07 | Not drawn |
| U7 | Finalize from draft, expiry warning day 12, disabled after 14 | PLAN 3.05 | Footer button only; no expiry UI |
| U8 | Claude draft review flags; Claude pre-flight "Check" button | PRD:402; PLAN 3.13, 3.15 | |
| U9 | Rule pre-flight messages on cards | PLAN 2.13 | |
| U10 | Panel crops editor for sheets | PLAN 2.09 (WIP `task/02/2.09`) | |
| U11 | Derived look on editing a locked look; re-render sheet as new look | PLAN 2.08, 2.11a; `look.derived_from_look_id` (`entities.ts:341`) | |
| U12 | Real-actor verification flow; identity Pending/Registering/Failed states | PRD:148-151; MIGRATION.md:176 | Design has a "Verify for Seedance" state only |
| U13 | Voice reference upload/record; voice compare; dialogue lines per shot | PRD:162-166; PLAN 5.01-5.04; `dialogue_line` (`entities.ts:376`) | W15 draws the state only |
| U14 | Import media as take or reference | PRD:220; PLAN 4.01-4.02 | |
| U15 | Export dialog with progress and cancel; storage tool | PLAN 4.06, 4.07 | Film footer has the buttons only |
| U16 | Skill pickers on LLM steps | PLAN 7.04 | W12 lists "skills" but no picker is drawn |
| U17 | film.md update with diff after sheets; lessons approval | PRD:369-376; PLAN 2.14; `lesson` table (`entities.ts:322`) | |
| U18 | Spend log on overlay, scene and project | PLAN 3.19 | |
| U19 | Resume buttons on project and scene | PLAN 3.17 | |
| U20 | Idea input form (premise, genre, tone, length, audience); script inline edit and regenerate | PRD:124-133; PLAN 8.01-8.02 | Design shows the Idea output and footer only |
| U21 | Model removed/deprecated flag with replacement | PLAN 9.09 | |
| U22 | Kling elements custom form | PLAN 9.07 | |
| U23 | Add, edit, delete sheet nodes by hand | PRD:138 | No add-sheet affordance drawn ("N add node" target unspecified) |
| U24 | Manual scene edit, delete, reorder; manual shot create and shot editor under each card | PRD:173; built in `ScenesNode.tsx`, `SceneCanvas.tsx:100`, `ShotCardNode.tsx:195` | Built, but no design. Design has Add scene and Edit with Claude only |
| U25 | Style node (project style, per-scene override) | PRD:157-160; built `nodes/StyleNode.tsx` | Built, not in the design; W1 excludes it. Design has "Film look" in the scene panel only |
| U26 | Assets tab, List view, Share button on the project tab | `canvas-app-view.html` | Drawn without behavior (MIGRATION.md:143,227) |
| U27 | Script "duplicate project as new version" vs W6 "Duplicate as new version" of the script | PRD:135 | Different meaning; schema allows one approved version |

## 5. Home generation work: what exists today

| Area | Exists | Missing |
|---|---|---|
| Provider adapters | BytePlus only: `providers/byteplus/client.ts`, `seedance.ts` (video, async), `seedream.ts` (image, sync), `signer.ts`, `assets.ts`, `errors.ts`; shared `providers/http.ts`, `rules.ts` | OpenAI, Gemini, Kling, MiniMax (PLAN 9.03-9.08). The Home spec menu lists Kling (MIGRATION.md:203) |
| Per-model options and limits | `ModelManifestSchema` (`schema/src/manifest.ts`): modality, refs counts per type plus per-file limits, `frames.first/last`, `mutuallyExclusiveModes`, `draft`, `variants.max`, `params`, `rules`, `limits`. Two manifests: `byteplus/models/seedance-2-5.ts`, `seedream-5-5.ts`. `catalog.models` query returns manifests and per-model availability (`schema/src/queries/catalog.ts:6-15`) | Home A uses its own `StudioModel` and `OptionChip` types (`home/studio/types.ts:4,19`), not manifests. No mapping from manifest `params` to chips, no default fallback (H2). No `advanced`/More split. The remaining manifests come in PLAN 9.01-9.02 |
| Job lifecycle | Tracker for project cards: `tracker/submitter.ts` (no blind resubmit, DL-29), `poller.ts`, `limiter.ts`, `backoff.ts`, `recover.ts` (unknown submits), `storage/download.ts`; attempt states waiting to unknown (`events/attempt.ts:5-16`); `attempt.retry`, `attempt.confirmUnknown` commands | Studio phase before submit (Refining/enhancing) and the `studio.enhancePrompt` step (PLAN H.05). Provider status passthrough (H.04). Connectivity monitor and offline auto-resume (PLAN 3.10). Studio submit path `studio.generate`/`studio.preflight` (H.07) |
| History persistence | Nothing for Home. `app.db.projects` has no `kind` column (`migrations/app/0000_odd_marauders.sql:28-37`) | Studio library `_studio/` (H.03), `studio_submission` table, indexes, `projects.kind` (H.01), history query with paging and filters (H.08) |
| Favorites | Fixture toggle only (`H11` spec) | `take.favorite` column (H.01), `studio.favorite` command (H.08) |
| IPC | KineClient over MessagePort, typed command/query/event maps (`schema/src/commands/map.ts`, `queries/map.ts`), `app-media://` with Range (`main/media-protocol.ts`), host file dialog used by `sheet.upload` | No `studio.*` commands, queries or events (H.02). No attach command for reference files (H.06) |
| Plan | PLAN Phase 3 unit H rows H.01-H.15 (`docs/spec/PLAN.md:440-470`), spec `docs/spec/16-studio.md`; no `docs/plans/slice-H.md` | Plan starts after Phase 2. Conflicts with the approved design that A2 should reconcile: H7 keeps the prompt vs 16 §3.2 clears it; H12 Favorites toggle vs DL-45 fourth segment; H8 "Refining prompt" vs `enhancing`; H4 video and audio reference tiles vs DL-43 images only; H3 "saved key" vs DL-44 "key valid" |
