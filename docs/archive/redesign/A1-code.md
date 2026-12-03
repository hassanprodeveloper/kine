# A1 Code analysis: canvas and its dependencies

Analyst A1 (read-only). Branch `feature/app-design-system-update` at `9cee78e`. Sources: `design/SCREEN-MAP.md`, `design/docs/workflow-requirements.md` (W-IDs), `canvas-nodes.md`, `behavior-and-motion.md`, and `MIGRATION.md` (the earlier migration's own status file). Paths are relative to the repo root unless noted. `R/` = `apps/desktop/src/renderer/`, `C/` = `packages/core/src/`, `S/` = `packages/schema/src/`.

## 0. Headline findings

1. **The approved canvas exists only as fixtures.** `R/canvas/design/*` (toolbar, minimap, outline, inspector, zoom control, Idea, Film, Editor, Shots strip, VideoCard, StageLabel) and `R/scenes/design/*` (scene panel, approve dialog) are imported only by `R/fixtures/*` (checked with grep: no import from `RootCanvas`, `ProjectScreen` or `nodes/*`). The live `RootCanvas` renders bare React Flow with no toolbar, minimap, outline or inspector (`R/canvas/RootCanvas.tsx:156-176`).
2. **The engine's workflow differs from W1/W16-W22 in structure, not only in look.** Approval is per list (`scenes.approve` sets the Scenes *node* approval, `C/commands/scene/scenes-approve.ts:20-22`); `scene.approved_at` exists but no code writes it (grep finds no writer). `scene.createVideos` checks no approval and does no split (`C/commands/scene/create-videos.ts:15-31`). Shots are separate `shot` nodes on a per-scene canvas `scene:<id>` (`C/commands/shot/create.ts:97-101`), and a user writes each shot by hand (`R/canvas/SceneCanvas.tsx:93-107`). No Film, Idea or Editor node type exists in the engine. The `node.type` CHECK constraint allows `style` and `shot` and does not allow `film` or `editor` (`S/events/node.ts:4`, `C/project/schema.ts:76`).
3. **`look.lock` is called by the UI but no handler exists.** The schema declares `look.lock`, `look.rerender`, `shot.setLook` and `shot.preflight` (`S/commands/subject.ts:79`, `S/commands/shot.ts:23-28`), but `C/commands/**` registers none of them (compared the declared set with the registered set). `R/sheets/LockDialog.tsx:91` and `R/sheets/LookList.tsx:70` send `look.lock`, so locking a variant fails at runtime. The work is parked on branch `task/02/2.08` (`faf21ab`, "park unfinished task 2.08 (look lock)").
4. Real user data exists: one project with a locked script and no scenes (§3). Any schema change needs a forward migration `0002`; converting the existing data is trivial.
5. Baseline is green: lint (1 warning), typecheck, unit tests (1843 pass), build and guards (§4).

## 1. Inventory and verdicts

Verdicts: RESTYLE, REWORK (W-IDs), REBUILD, REMOVE, KEEP. "Ref" is the reference screen or component doc.

### 1.1 Routes, pages, shell

| Path | What it does | Ref | Verdict |
|---|---|---|---|
| `R/App.tsx` | Screen switch onboarding/home/project; `?fixture=` and `#ui-gallery` test routes (`:14-34`) | shell | KEEP |
| `R/main.tsx` | Imports `tokens.css`, `bundle.css`, `legacy-aliases.css`, `base.css` (`:3-6`); theme init | tokens | KEEP (drop `legacy-aliases.css` when the last CSS Module is gone) |
| `R/canvas/ProjectScreen.tsx` | Project page: AppShell, one project tab, RootCanvas **or** SceneCanvas by `ui.sceneId` (`:65`), lazy Overlay | `canvas-app-view.html` | REWORK (W22: no scene sub-canvas; must host Outline panel, toolbar, minimap, inspector, 420px scene panel) |
| `R/shell/AppShell.tsx`, `TitleBar.tsx`, `Sidebar.tsx`, `StatusBar.tsx`, `Banner.tsx`, `live-status.ts` | Shell per app-shell.md; G4-G8 built | every reference | KEEP |
| `R/shell/icons.tsx` | lucide map restricted to SCREEN-MAP keys, stroke 1.75 | SCREEN-MAP Icons | KEEP |
| `R/theme.ts` | `data-theme`, OS default, stored override (G7) | G7 | KEEP |
| `R/ui/AppFrame.tsx` (+ `.module.css`) | Old frame; used only by `ui/Gallery.tsx` and `ui/index.ts` | none | REMOVE |
| `R/ui/Gallery.tsx` | Test-only primitive gallery `#ui-gallery` | none (fixtures superseded it) | REMOVE (keep only if `e2e/ui.spec.ts` still needs it) |
| `R/ui/*` (Button, IconButton, Input, TextArea, Badge, EmptyState, NavRow, SectionHeader, Tooltip) | Primitives on `k-*` | component docs | KEEP |
| `R/ui/Panel.tsx` | Panel with no design counterpart; used by SceneCanvas, HomeScreen, FallbackNode | none | REMOVE once its callers are rebuilt |
| `R/home/HomeScreen.tsx`, `ProjectList.tsx` | Live Home = project list (no generation) | `home-a-*.html` | REBUILD (A3 / home slice; outside the canvas) |
| `R/home/studio/*` | Home A UI on fixtures only (`types.ts:1`) | `home-a-*.html`, `home-spec.html` | KEEP UI; backend missing (A3) |
| `R/onboarding/*` | 6-step wizard, BytePlus asset library | none | KEEP (no design; out of scope) |

### 1.2 React Flow setup, node and edge types

| Path | What it does | Ref | Verdict |
|---|---|---|---|
| `R/canvas/RootCanvas.tsx` | Root canvas; `toFlowNodes` filters `canvas === 'root'`; debounced `node.update` position commits (`:17`, `:113-127`); no toolbar, minimap, outline, inspector | `canvas-app-view.html`, CanvasSurface.md | REWORK (W8 layout, W22 Shots strip on root; C2, C8-C10 need wiring; mount the design toolbar, minimap and zoom) |
| `R/canvas/SceneCanvas.tsx` | Separate per-scene canvas of `shot` nodes plus a manual "Add shot" form (prompt, duration) (`:93-153`) | none (reference puts Shots on root) | REMOVE (W20, W22; Claude splits the scene) |
| `R/canvas/live/flow.ts` | Shared props: zoom 0.1 to 4, `fitView` without animation, `selectionOnDrag`, `panOnDrag:false` (`:6-24`) | C1, C4 | KEEP |
| `R/canvas/live/lod.ts` | `useLowDetail` below 0.4 (`:12-17`) | W9, C7 | KEEP |
| `R/canvas/live/moving.ts` | `.moving` class drops `--shadow-node` while panning (M4) | M4 | KEEP |
| `R/canvas/live/edges.tsx` | Derived edges (the engine stores none): idea→script, script→scenes and each sheet, newest scenes→each shots (`:21-42`); `KineEdge` active on selected source or running node | canvas-nodes.md Layout rules, C3 | REWORK (W2 ok; add Scenes row port→Shots per scene, Shots→Film, Film→Editor dashed W26; drop "every scenes node" once there is one Scenes node per W1) |
| `R/canvas/live/ports.tsx` | Invisible React Flow handles at top 22px; `PORTS` table (`:15-21`) | W8 ports | REWORK (add `film` in/out, `editor` in; per-row Scenes ports) |
| `R/canvas/nodeTypes.ts` | Globs `R/nodes/*Node.tsx` into `nodeTypes`; `FallbackNode` on `Panel` (`:57-72`) | Node.md | KEEP mechanism; REWORK the set (W1) |
| `R/canvas/design/NodeFrame.tsx`, `Handle.tsx`, `Badge.tsx` | `k-node` frame, header, ports, badge spec; used live by Script, Scenes and Sheet | Node.md | KEEP |
| `R/canvas/design/Edge.tsx` | Static SVG edge for fixtures | canvas-full-pipeline | KEEP (fixture only) |
| `R/canvas/design/CanvasToolbar.tsx`, `ZoomControl.tsx`, `Minimap.tsx`, `OutlineTree.tsx`, `Inspector.tsx` | Presentational, fixture-only (`R/fixtures/CanvasAppView.tsx`) | `canvas-app-view.html` | REWORK (wire to live store: C1 reset, C2 keys, C8, C9; inspector for the selected card) |
| `R/canvas/design/IdeaNode.tsx`, `FilmNodeView.tsx`, `EditorNodeView.tsx`, `ShotsNodeView.tsx`, `VideoCard.tsx`, `ScriptNodeView.tsx`, `ScenesNodeView.tsx`, `SheetNodeView.tsx`, `SheetPlaceholder.tsx`, `StageLabel.tsx` | Fixture-only node views matching the references (MIGRATION §8: 0.14% / 0.47% diff) | `canvas-full-pipeline.html`, `canvas-node-spec.html` | KEEP as the target views; the live nodes should render these |

### 1.3 Live nodes and cards

| Path | What it does | Ref | Verdict |
|---|---|---|---|
| `R/nodes/ScriptNode.tsx` (+ `script/ScriptEditor.tsx`, `script/stateBadge.ts`) | Paste, version picker, inline edit, Approve; read-only after lock | `k-node--script` | REWORK (W6 Duplicate as new version missing; counts chips and Open missing, MIGRATION §7 line 174; W5 paste mode from Idea Skip) |
| `R/nodes/ScenesNode.tsx` | Virtualized scene list: edit form, add, delete, move down, **Approve list** (`:295-296`), **Create videos** → `scene.createVideos` + `openScene` (`:446-447`); per-scene style override editor (`:314-360`) | `k-node--scenes`, `k-srow` | REWORK (W16 row statuses, W17 row opens the 420px panel instead of editing inline, W19 per-scene approve, W20 "Generate videos" after approval, focus instead of opening a sub-canvas; the style override editor has no design) |
| `R/nodes/SheetNode.tsx` | One per subject; fields form above the looks; body only behind dev flag `characters` (`:87`) | `k-node--sheet` | REWORK (W10-W14: add-variant menu Generate / Upload, no-sheet state, the fields form has no design; the body must not sit behind a dev flag) |
| `R/nodes/StyleNode.tsx` | Project style block; behind dev flag `characters` (`:99`) | none ("Film look" lives in the scene panel) | REMOVE (W1) |
| `R/nodes/ShotsNode.tsx` | Root entry node with "Open shots" opening the scene canvas (`:21-44`); default width | `k-node--shots` 828px strip | REBUILD (W22: horizontal strip of video cards, footer approved count / Generate drafts / Finalize approved) |
| `R/nodes/ShotCardNode.tsx` | `shot` node on the scene canvas: prompt and duration editor, Generate → `card.generate` (`:195-198`) | `k-vcard` | REBUILD as a card inside the Shots strip (W22-W24); the editor has no design |
| `R/cards/GenerationCard.tsx` | Badge, poster, hover preview, Retry / confirm-unknown; `badgeFor` states (`:124-198`) | `k-vcard`, GenerationCard.md | REWORK (W24: no `preparing`, `approved` card state, no quality label Draft 480p / Final, no reference avatars; W23 waiting-chain lock conflict, MIGRATION §7 line 199) |
| `R/cards/player-pool.ts` | Max 4 video players, LRU eviction (H10) | H10 | KEEP |
| `R/overlay/Overlay.tsx` | Take detail overlay: player, prompt, model, attempts, Reveal; `take.detail` (`:241`) | C12 (no reference HTML) | RESTYLE (C12 also asks for an inspector and a take strip; no layout reference) |
| (missing) Idea, Film, Video editor live nodes | Not implemented live | W1, W5, W7, W26 | REBUILD (new; Editor is a static planned node) |

### 1.4 Panels and dialogs

| Path | What it does | Ref | Verdict |
|---|---|---|---|
| `R/scenes/design/ScenePanel.tsx` | Presentational `k-detail` scene panel (R2, R4, R6), fixture-only | `scene-review.html`, `scene-approved.html` | KEEP view; REWORK wiring (W17-W20: needs per-scene approve, Edit with Claude, Generate videos engine) |
| `R/scenes/design/ApproveSceneDialog.tsx` | Confirmation dialog, fixture-only | `scene-approve-confirm.html` | KEEP view; wire to a new per-scene approve command (W19) |
| `R/sheets/Dialog.tsx` | `k-scrim` + `k-dialog` portal, focus trap, Esc, focus return (G1) | Dialog.md | KEEP |
| `R/sheets/SheetGenerateDialog.tsx` | Editable template prompt (`sheet.promptPreview`) → `sheet.generate` | R7 side panel (text only) | REWORK (W12: name, description, any number of references, skills, model; Claude writes the prompt; it must be a side panel, not a dialog) |
| `R/sheets/LockDialog.tsx` | Pick the take to lock, optional Seedance registration → `look.lock` (`:91`) | none | REWORK (W14, W15; its command has no handler, §0.3) |
| `R/sheets/LookList.tsx` | Looks with Upload / Generate / Lock / Unlock / Register (`:69-71`, `:245`) | variant chips | REWORK (W10, W12-W14: chips + one image, add-variant menu) |
| `R/sheets/SubjectFieldsForm.tsx`, `IdentityBadge.tsx`, `select.ts` | Fields form; identity status line; selectors | none / "Verified for Seedance" | Fields form: REMOVE from the node (no design); IdentityBadge: RESTYLE (W15); select.ts: KEEP |

### 1.5 Stores and selectors

| Path | What it does | Verdict |
|---|---|---|
| `R/store/index.ts` | zustand store; `ui {screen, projectId, sceneId, overlayTakeId}` (`:15`); `openScene` / `closeScene` (`:46-51`) | REWORK (drop `sceneId` sub-canvas navigation; add the selected node / scene panel / inspector selection) |
| `R/store/project-stream.ts`, `apply-frame.ts`, `app-snapshot.ts`, `entities/*`, `types.ts` | Snapshot seed + one `setState` per 250 ms frame | KEEP |
| `R/store/ticker.ts` | Shared 1 s ticker for elapsed time | KEEP |
| `R/store/dev-flags.ts` | `characters` unfinished-UI flag gating Sheet, Style, the scene style override and the BytePlus library | REWORK (sheet nodes must ship) |

### 1.6 IPC, main process, host

| Path | What it does | Verdict |
|---|---|---|
| `apps/desktop/src/preload/index.ts` | Exposes `window.kine`; MessagePort `kine:port` / `kine:port-lost` (`:5-6`) | KEEP |
| `apps/desktop/src/main/engine-supervisor.ts` | Spawns the engine utilityProcess; port per window | KEEP |
| `apps/desktop/src/main/host-rpc.ts` + `S/host-rpc.ts` | Host methods `secrets.*`, `shell.*`, `dialog.openDirectory`, `dialog.openFile`, `media.resolve` (`S/host-rpc.ts:27-70`) | KEEP (`dialog.openFile` serves W12 Upload) |
| `apps/desktop/src/main/media-protocol.ts` | `app-media://p/<project>/<asset>` | KEEP |
| `apps/desktop/src/main/window-state.ts`, `index.ts` | Min 1100x700, remembered bounds, `hiddenInset` (`index.ts:114-117`) | KEEP |
| `apps/desktop/src/main/secret-vault.ts`, `security.ts`, `external-links.ts`, `user-data.ts` | Vault, CSP, links, `KINE_USER_DATA` | KEEP |
| `S/client.ts`, `S/envelope.ts` | Typed command/query client | KEEP |

Engine commands the canvas uses (`C/commands/<ns>/<verb>.ts`, discovered by glob, `C/commands/registry.ts:18-22`):

| Command | Behavior | Verdict |
|---|---|---|
| `script.paste`, `script.edit`, `script.approve` | Approve locks the project to one version and creates the Scenes node first (`script/approve.ts:28-38`); every mutation after approval is `locked` (`script/paste.ts:24-25`) | REWORK (W6 Duplicate as new version) |
| `scenes.approve` | Approves the list (node approval) | REWORK into per-scene approval (W19); REMOVE the list approval |
| `scene.create/update/delete/reorder` | `scene.update` is locked only after a Shots node exists (`scene/update.ts:20-22`) | REWORK (W18, W19: lock on scene approval) |
| `scene.createVideos` | Node-first Shots node, `state:'ready'`, no approval check, no split (`create-videos.ts:22-30`) | REWORK (W20: require approval; Preparing → Claude split; twice focuses) |
| `scene.styleOverride`, `style.update` | Per-scene and project style | REWORK (Film look moves into the scene panel; Style node removed) |
| `shot.create`, `shot.update` | Manual shot with prompt and duration; creates a `shot` node on `scene:<id>` (`shot/create.ts:97-102`) | REWORK (shots come from the split; cards attach to the Shots node) |
| `card.generate` | Draft vs standard take kind (`card/generate.ts:55`) | REWORK (W25 draft 480p then finalize; there is no finalize, approve-take or select-take command) |
| `attempt.retry`, `attempt.confirmUnknown` | Retry; Unknown checks before resubmitting | KEEP |
| `node.retry`, `node.update` | Retry failed or interrupted node work; positions | KEEP |
| `subject.*`, `look.create`, `look.update` | Subjects and looks (variants); no UI calls `subject.create` (only `e2e/sheet-node.spec.ts:92`) | REWORK (subject extraction is parked on `task/02/2.01`) |
| `sheet.generate` | Template prompt (DL-20, `C/llm/templates/sheet.ts:1-2`: "not an LLM step") | REWORK (W12 "Claude writes the sheet prompt": conflicts with DL-20) |
| `sheet.upload` | Copies png/jpg/jpeg/**webp** (`sheet/upload.ts:16`) | REWORK (W12 says PNG or JPG) |
| `look.lock`, `look.rerender`, `shot.setLook`, `shot.preflight` | Declared in the schema, **not implemented** | REBUILD `look.lock` (W14) |
| Queries `project.snapshot`, `scene.snapshot`, `script.versions`, `take.detail`, `sheet.promptPreview` | Snapshot and detail | KEEP (`scene.snapshot` goes away with SceneCanvas) |

### 1.7 Generation job code

| Path | What it does | Verdict |
|---|---|---|
| `C/tracker/*` (submitter, poller, limiter, flusher 250 ms `flusher.ts:5`, recover, backoff) | Job lifecycle, coalesced updates | KEEP |
| `C/domain/attempt.ts`, `take.ts`, `generate-takes.ts` | Attempt state machine incl. `blocked_chain` pause | KEEP |
| `C/providers/byteplus/*` (Seedance 2.5, Seedream 5.5 manifests, client, signer) | Provider adapter | KEEP |
| `C/storage/download.ts`, `save-b64.ts`, `C/media/*` (ffmpeg, proxy, poster) | Download, proxies, posters | KEEP |
| `C/llm/*` (runner, claude-cli backend, `script-extract` step), `C/node-work/scenes.ts`, `C/llm/triggers/script-approved.module.ts` | Scene extraction after script approval | KEEP; add a scene split step (W20) and a scene edit step (W18) |
| `C/events/stream-hub.ts` | Frames every 250 ms (`:14`) | KEEP |

### 1.8 Persisted schema and file formats

| Path | What it holds | Verdict |
|---|---|---|
| `C/project/schema.ts` + `migrations/project/0000_*.sql`, `0001_*.sql` | project.db tables (drizzle; the only schema owner, `:1-4`) | REWORK (gaps §2) |
| `S/entities.ts` | Zod row schemas, enums (`:42-69`) | REWORK with the schema |
| `S/events/node.ts:4-6` | `NODE_TYPES` idea, script, scenes, sheet, style, shots, shot; `NODE_STATES` adds `paused`; approvals none/approved/locked | REWORK (W1, W4) |
| `C/domain/layout.ts` | Script 0,0; Scenes 600; Shots 1300 + 260/row; Sheets y -560, x 600 + 380; Style y -560 (`:3-16`) | REWORK (W8: 0/380/800/1160/1640/2568/3108, Sheets y 150 gap 24, Shots gap 62) |
| `C/db/migrate.ts` | Forward-only drizzle migrator, `VACUUM INTO <file>.bak-v<N>` before migrating, read-only when newer | KEEP |
| `C/app/schema.ts` + `migrations/app/0000_*.sql` | app.db: projects registry, settings, credentials, events | KEEP |
| `S/panel-crops.ts`, `look.panel_crops_json` | Front / back / headshot crop boxes of a sheet (`panel-crops.ts:1-13`) | REMOVE from the UI direction (W10 "never split a variant"); keep the column for a later decision (parked `task/02/2.09`) |
| Project folder (`script/v001.md`, `scenes/`, `context/film.md`, `context/runs/`, `proxies/`, `.kine/`) | Files beside project.db (`C/project/folders.ts`) | KEEP |

### 1.9 Styling, icons, animation

| Item | Finding | Verdict |
|---|---|---|
| Styling | `bundle.css` + `tokens.css` global; 31 CSS Modules files remain over `styles/legacy-aliases.css` (MIGRATION §3, §8 slice 6) | RESTYLE the remaining modules (canvas: `RootCanvas`, `SceneCanvas`, `ProjectScreen`, `ScenesNode`, `StyleNode`, `ShotCardNode`, `GenerationCard`, `Overlay`, `LookList`, `SubjectFieldsForm`) |
| Icons | lucide-react 1.73.0, `R/shell/icons.tsx` map; direct `lucide-react` imports remain (`RootCanvas.tsx:5` Network, `SceneCanvas.tsx:6` ArrowLeft/Clapperboard, `StyleNode.tsx:5` Palette) outside the map | RESTYLE (glyphs with no key need an owner decision, MIGRATION §7) |
| Animation | No animation library; `pnpm design:lint` motion lint clean; no transitions beyond bundle.css | KEEP |
| Fonts | Inter + JetBrains Mono via tokens (Geist removed, slice 0) | KEEP |

### 1.10 Fixtures and tests

| Path | Verdict |
|---|---|
| `R/fixtures/*` (`CanvasAppView`, `CanvasFullPipeline`, `CanvasNodeSpec`, `ScenePanelFixture`, `HomeA*`, `ShellHome`, data files) | KEEP (the visual target; poster colours live here only, guard G10) |
| Unit tests `R/canvas/canvas.test.tsx`, `live/live.test.tsx`, `live/lod.test.ts`, `SceneCanvas.test.tsx`, `nodes/*.test.tsx`, `cards/*.test.ts(x)`, `sheets/sheets.test.tsx`, `overlay/Overlay.test.tsx` | KEEP; `SceneCanvas.test.tsx` and the scene-canvas parts go with REMOVE |
| e2e `apps/desktop/e2e/*.spec.ts` (canvas, scenes, shots, shot-card, sheet-node, style-node, thin-path, overlay, recovery, perf) | REWORK: `shots.spec`, `shot-card.spec`, `thin-path.spec` and `scenes.spec` drive the scene canvas and list approval; `style-node.spec` goes with Style |
| Behavior `apps/desktop/tests/behavior/*.spec.ts` (54 tests: C1, C3, C4, C7, C8, C9, G1-G8, H*, M*, R2-R6) | KEEP; the C-IDs that run on fixtures (C8, C9, R*) must move to the live app |
| Core tests `C/**/*.test.ts` (110 files), schema tests (22 files) | KEEP; scene, shot and approval tests change with REWORK |

## 2. Persisted data model vs the workflow invariants

| Invariant (workflow-requirements.md) | Current schema | Gap |
|---|---|---|
| Project has one Script with versions; an approved version is immutable | `script_version` (version, source, rel_path, sha256, approved_at); unique partial index "at most one approved" (`schema.ts:98`); `project.script_locked_version_id` | Immutability holds. **W6 Duplicate as new version cannot be expressed**: after approval every paste or edit is `locked` (`paste.ts:24-25`), and the unique index forbids a second approved version. Needs a rule for which version is current (for example `project.script_current_version_id`, or dropping the one-approved index and allowing one approved version per line of descent). |
| Scene belongs to a Script version | `scene` has **no** `script_version_id` (`schema.ts:102-118`); the only link is the Scenes node idem key `scenes:<versionId>` (`script/approve.ts:37`) | Add `scene.script_version_id` NOT NULL (FK). |
| Scene has an approval state; approved content (text, characters, looks, location) is immutable | `scene.approved_at` exists but is never written; approval lives on the Scenes **node** (`scenes-approve.ts:22`); `scene.update` guards only on `shots_node_id` (`update.ts:20`); `scene_subject` has no guard | Write `scene.approved_at` per scene; enforce immutability in `scene.update`, scene_subject and look changes. Scene text has no column: `slugline` and `summary` only; dialogue in `dialogue_line`. Needs a `scene.text` column (or a file path) for W17 "scene text". |
| (W17) Scene lists characters with "the look used", location variant, props with variant, film look | `scene_subject(scene_id, subject_id)` only; `scene.location_subject_id` has no look; looks are chosen per **shot** (`shot_look`); film look = `scene.style_override_json` | Add a look per scene subject (`scene_subject.look_id`, nullable until approval) covering character, prop and location variants. |
| Sheet belongs to the project; has a type; has Variants; a Variant has exactly one image, a name, a source (generated or uploaded), a locked flag | `subject.kind` ∈ character/prop/location ✓; `look` = variant with `name` ✓; image = the look's `sheet` card takes (`card.look_id`, one live card per look, `schema.ts:165`); locked = `look.locked_sheet_asset_id` non-null ✓; source derivable from `asset.origin` (`generated`/`imported`) or `take.model_id IS NULL` = imported | No direct gap for "one image": an unlocked variant may hold several takes (regenerations), which is fine as history. `look.panel_crops_json` splits the image into front / back / headshot: contradicts W10. Source is derivable, not stored on the variant. |
| A Shot belongs to one Scene, has an order, an optional chain-to-previous link, a quality level, Takes; zero or one Take selected; an approval state | `shot.scene_id` ✓, `order_key` ✓, `chain_prev` ✓, `card.selected_take_id` ✓ (one per card), `shot.approved_at` + `status 'approved'` ✓; quality = `take.kind` draft/final/standard per take, `settings_json.draft` | No shot-level quality column (derivable from the selected take's kind). No command writes `selected_take_id` or `approved_at`, and there is no finalize (code gap, not schema). `card.node_id` NOT NULL points at the per-shot `shot` node (`shot/create.ts:102`): with shots inside the Shots node it must point at the Shots node. |
| A Take has a provider job with states waiting, submitting, generating, downloading, ready, paused, failed, unknown | `attempt.state` ∈ `ATTEMPT_STATES` = those 8 + `cancelled`, `lost` (`S/events/attempt.ts:5-16`); `job` table | Superset; `cancelled` and `lost` have no design state (MIGRATION §7 line 177). |
| A Shots node exists only after its Scene is approved; creating it spends nothing | `scene.shots_node_id`; `createVideos` creates the node `ready` with no work and no approval check | Add the approval check. W20's "Preparing, then Claude splits" needs node work for `shots` (`C/node-work/` has only `scenes.ts`). |
| A Variant cannot be unlocked or replaced while any Shot uses it | `lookUsage` counts `shot_look` (`subjects.ts:156-157`); `look.update` blocks a description edit when used (`look-update.ts:29-31`); `sheet.generate` refuses a locked look (`sheet/generate.ts:90`) | Unlock is not enforced because `look.lock` does not exist. With W2 (variants attach to cards automatically) usage must count scene-level looks too, not only `shot_look`. |
| W1 node set | `NODE_TYPES` = idea, script, scenes, sheet, style, shots, shot; CHECK constraint in SQL (`schema.ts:76`) | Add `film`, `editor`; drop `style`, `shot`. SQLite cannot alter a CHECK constraint: the `node` table must be rebuilt in the migration (create new, copy, drop, rename). `idea` has no table (`schema.ts:4` "Not created yet: idea (8.01)"). |
| W4 node states | `NODE_STATES` adds `paused`; approvals `none/approved/locked` | `paused` is extra (no design). W4 "Approved nodes show Locked": two approval values exist for one design state. |
| W8 positions | `node.x/y` persisted; `layout.ts` constants differ | New constants; existing rows keep old coordinates unless migrated or re-laid out. |
| W27 Film stores no content | no film table | Film is a derived view; only a `film` node row. ✓ |

## 3. Real user data on disk (migration needed?)

Evidence (read-only; `sqlite3` with `mode=ro` / `immutable=1`):

- `~/Library/Application Support/@kine/desktop/app.db` (modified 2026-11-28 19:28): `projects` has **1 row**, `My first film`, `abs_path=/Users/hassan/Projects/kine-db/my-first-film`; `settings.projectsRoot = "/Users/hassan/Projects/kine-db"`; onboarding completed.
- `/Users/hassan/Projects/kine-db/my-first-film/project.db`: `schema_version = 2` (both migrations applied); `script_locked_version_id` set; nodes: `script root ready locked`, `scenes root interrupted none`; **0** scenes, subjects, looks, shots, takes, assets; 13 events; `script/v001.md` 4823 bytes; created 2026-11-28 19:28 (today, during the earlier migration run).

Conclusion: real data exists, but it is one test project with only a locked script. **A schema migration (`migrations/project/0002_*`) is required** for any change in §2: the migrator is forward-only and checks hashes (`C/db/migrate.ts`), so editing 0000 or 0001 would make this database "newer than the app" and open read-only. The data step is trivial: rebuild `node` with the new CHECK, move the Script node 0→380 and Scenes 600→1160 (or re-lay out on open), and no scene, shot or card rows need conversion today. The migrator backs up to `project.db.bak-v2` first. No app.db change is needed. e2e and behavior runs use throwaway `KINE_USER_DATA` dirs (`tests/behavior/live-app.ts:17-22`).

## 4. Baseline (before any change)

| Check | Command | Result |
|---|---|---|
| Lint | `pnpm exec turbo run lint --force` (eslint + depcruise + design token/motion lint) | PASS, 3/3 tasks; 1 warning: unused eslint-disable at `apps/desktop/src/main/media-protocol.ts:78` |
| Design lints | `node docs/kine-system-design-handoff/scripts/lint-tokens.mjs apps/desktop/src/renderer`, `lint-motion.mjs` | `token lint: clean`, `motion lint: clean` |
| Typecheck | `pnpm exec turbo run typecheck --force` | PASS, 3/3 |
| Unit tests | `pnpm exec turbo run test --force` | PASS: schema 187/187 (22 files); desktop 336/336 (35 files); core 1320 pass + 13 skipped (110 files + 1 skipped) |
| Build | `pnpm exec turbo run build --force` | PASS, 1/1 |
| Guards | `bash scripts/guard.sh` | `guards: PASS` |
| Behavior | `KINE_TEST_MODE=1 pnpm --filter @kine/desktop build` then `pnpm behavior` | PASS: `54 passed (1.3m)` (build exit 0, behavior exit 0); M1 chip case is a `test.fail` by design (MIGRATION §7) |
| Electron e2e | `pnpm e2e` | not run |

Note: the first behavior attempt ran against a non-test build and every live-app spec timed out waiting for `__kineStore` (`tests/behavior/live-app.ts:25`); the live specs need a `KINE_TEST_MODE=1` build (`live-app.ts:1`). That attempt was stopped and is not counted. The rebuild overwrote `apps/desktop/out/` (git-ignored build output).

## 5. Other in-flight work visible in git

- Working tree: only untracked `docs/behavior-and-motion.md` (byte-identical to `docs/kine-system-design-handoff/design/docs/behavior-and-motion.md`, checked with `diff -q`; LEDGER says it predates this run) and `docs/redesign/` (this run).
- Worktrees under `/Users/hassan/Projects/kine-desktop/.claude/worktrees/agent-*` (11): all clean. Their commits are in HEAD as equivalent commits (checked with `git cherry` and by subject, e.g. `597359e`, `6b0bb30`, `1f4230c`), except `fdd482c` "docs(design): list canvas app view literals…" whose patch differs (probably merged with edits into MIGRATION.md).
- **Parked, unmerged WIP branches** (2026-11-28 18:18, not in HEAD):
  - `task/02/2.01` `4bbdb7d`: subject extraction (`C/domain/extract-subjects.ts`, `RootCanvas.tsx`).
  - `task/02/2.08` `faf21ab`: `look.lock` command + `C/domain/lock.ts` (fixes §0.3).
  - `task/02/2.09` `ab0599b`: panel crops editor (`R/sheets/CropEditor.tsx`): conflicts with W10.
  - `task/03/plan-refresh` `bfc2134`: `docs/plans/slice-3.md` rewrite.
- Other checkouts: `/Users/hassan/Projects/kine-desktop` on `development` (clean), `/Users/hassan/Projects/kine-desktop-studio-docs` on `docs/studio-home` (clean). The stash list is empty.
