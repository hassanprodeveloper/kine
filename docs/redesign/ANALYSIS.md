# Redesign analysis (synthesis of A1, A2, A3)

Synthesizer, 2026-11-28, branch `feature/app-design-system-update` at `9cee78e`. Inputs: `docs/redesign/A1-code.md` (code), `A2-docs.md` (docs), `A3-gap.md` (gap). Paths: `R/` = `apps/desktop/src/renderer/`, `C/` = `packages/core/src/`, `S/` = `packages/schema/src/`. I checked contradictions between analysts against the code (§8). This document does not plan tasks.

(Saved verbatim by the orchestrator: the harness refused the synthesizer's own file write. See the LEDGER decisions.)

## Summary

- **Baseline is green.**
  - Lint passes with 1 warning: an unused eslint-disable at `apps/desktop/src/main/media-protocol.ts:78`.
  - Token and motion lints are clean.
  - Typecheck, build and `scripts/guard.sh` pass.
  - Unit tests pass: schema 187, desktop 336, core 1320 plus 13 skipped.
  - Behavior tests pass 54/54; they need a `KINE_TEST_MODE=1` build.
  - Electron e2e (`pnpm e2e`) was **not run**.
  - Source: A1 §4.
- **A data migration is required.**
  - Real data exists: one project, `My first film`, at `/Users/hassan/Projects/kine-db/my-first-film/project.db`. It has `schema_version = 2`, a locked script, and no scenes, shots or takes.
  - The migrator is forward-only and checks hashes, so every schema change goes into a new `migrations/project/0002_*`.
  - Converting today's data is trivial: rebuild `node` with a new CHECK and move two node positions.
  - The canvas needs no app.db change; Home (S5) adds app.db changes. See §2.
- **The approved canvas exists only as fixtures.** Only `R/fixtures/*` imports these components: the toolbar, minimap, outline, inspector, zoom control, the Idea, Film, Editor and Shots-strip views, and the scene panel. The live canvas is bare React Flow (`R/canvas/RootCanvas.tsx:156-176`).
- **The engine workflow differs in structure, not only in look:**
  - Scenes are approved as a list, and nothing writes a per-scene approval.
  - Create videos has no approval gate and does not split the scene into shots.
  - Shots live on a per-scene sub-canvas and are written by hand.
  - There are no `film` or `editor` node types.
  - There is a Style node, which the design drops.
  - The UI calls `look.lock`, which has no handler, so it fails at runtime today.
- **Doc conflicts: 158.** That is 121 conflict rows in project docs, 6 inside the read-only handoff and 31 home-plan differences (A2). A2 also raised 7 owner questions.
- **Unspecified items needing the owner: 27 canvas features (U1-U27) and 9 open questions (Q1-Q9)**, see §6. The biggest are keyframes, the Style data, what W6 means, draft versus final for models with no native draft, the node `paused` state, and removing scene autopilot.
- **Parked WIP branches hold work the plan must account for:**
  - `task/02/2.01`: subject extraction.
  - `task/02/2.08`: `look.lock`, which fixes the runtime failure.
  - `task/02/2.09`: crop editor, which conflicts with W10.
  - `task/03/plan-refresh`.
- **Recommended order** (§7):
  1. S1 foundation check (small).
  2. S2: the DL/spec supersede task first, then schema migration `0002`, then the canvas rework.
  3. S3 full docs sweep.
  4. S4 remaining canvas features.
  5. S5 Home generation, backend first.
  6. S6 polish.

## 1. Work items and verdicts

Verdicts:
- **KEEP**: already correct.
- **RESTYLE**: only the visuals change.
- **REWORK**: behavior differs; the W-IDs are given.
- **REBUILD**: the structure cannot be reached by editing.
- **REMOVE**: not in the design.
- **NEW**: nothing exists yet.

The evidence is in A1 §1 and A3 §1-§3 unless cited here.

### 1.1 Shell, routes, styling

| # | Item | Path | Verdict | IDs | Notes |
|---|---|---|---|---|---|
| 1 | App screen switch, fixture routes | `R/App.tsx` | KEEP | | `?fixture=` routes are the visual target |
| 2 | CSS entry; legacy aliases | `R/main.tsx:3-6`, `styles/legacy-aliases.css` | KEEP; drop aliases when the last CSS Module goes | | |
| 3 | Shell (TitleBar, Sidebar, StatusBar, Banner) | `R/shell/*` | KEEP | G4-G8 | G4 has no live sources; G6 is one project at a time |
| 4 | Icon map | `R/shell/icons.tsx` | KEEP; RESTYLE stray direct lucide imports (`RootCanvas.tsx:5`, `SceneCanvas.tsx:6`, `StyleNode.tsx:5`) | | Glyphs with no SCREEN-MAP key need an owner decision |
| 5 | Theme | `R/theme.ts` | KEEP | G7 | |
| 6 | Old frame and gallery | `R/ui/AppFrame.tsx`, `R/ui/Gallery.tsx` | REMOVE (Gallery only if `e2e/ui.spec.ts` no longer needs it) | | |
| 7 | Primitives | `R/ui/*` | KEEP | | |
| 8 | `Panel` | `R/ui/Panel.tsx` | REMOVE once its callers are rebuilt | | |
| 9 | Remaining CSS Modules (31 files) | Canvas ones: RootCanvas, SceneCanvas, ProjectScreen, ScenesNode, StyleNode, ShotCardNode, GenerationCard, Overlay, LookList, SubjectFieldsForm | RESTYLE, or they go with REMOVE/REBUILD | | |
| 10 | Toast component | none | NEW | H2, G3 | Needed for H2 |
| 11 | Animation and motion | `bundle.css` | KEEP; fix the `.k-chip` transition (M1 `test.fail`) and the menu/tooltip fade (M3) | M1, M3, M5 | `bundle.css` is a handoff file (risk R7) |

### 1.2 Canvas surface

| # | Item | Path | Verdict | IDs | Notes |
|---|---|---|---|---|---|
| 12 | Project screen | `R/canvas/ProjectScreen.tsx:65` | REWORK | W22, C8, C9 | Must host the Outline panel, toolbar, minimap, inspector and 420 px scene panel; no sub-canvas switch |
| 13 | Root canvas | `R/canvas/RootCanvas.tsx` | REWORK | W8, W22, C1, C2, C8-C10 | Mount the design toolbar, zoom control and minimap |
| 14 | Scene sub-canvas | `R/canvas/SceneCanvas.tsx` | REMOVE | W20, W22 | Goes with `scene.snapshot`, `ui.sceneId` and `SceneCanvas.test.tsx` |
| 15 | Flow props, LOD, moving | `R/canvas/live/{flow,lod,moving}.ts` | KEEP | C1, C4, C7, M4, W9 | C4 marquee is React Flow's dotted box (RESTYLE); C1 slows down at 10 % zoom (MIGRATION.md:182-189) |
| 16 | Derived edges | `R/canvas/live/edges.tsx` | REWORK | W2, W26, C3 | Add Scenes row→Shots, Shots→Film, Film→Editor (dashed) |
| 17 | Ports | `R/canvas/live/ports.tsx` | REWORK | W8 | Add film and editor; per-row Scenes ports |
| 18 | nodeTypes registry | `R/canvas/nodeTypes.ts` | KEEP the mechanism; REWORK the set | W1 | |
| 19 | Layout constants | `C/domain/layout.ts:3-19` | REWORK | W8 | Columns: Idea 0, Script 380, Sheets 800, Scenes 1160, Shots 1640, Film 2568, Editor 3108. Sheets start at y 150 with 24 px gaps; Shots gap 62 |
| 20 | Toolbar, ZoomControl, Minimap, OutlineTree, Inspector | `R/canvas/design/*` | REWORK (wire to the live store) | C1, C2, C8, C9 | The inspector buttons and the Outline/Assets and Canvas/List switches do nothing (U26) |
| 21 | Canvas keys and node focus | none | NEW | C2, C10 | ⌘K, V, H, N, ⇧1; focusable nodes, Enter, Delete with confirmation, arrow keys |
| 22 | Continue / focus the existing node | none | NEW | W3, C5 | The engine dedupes (`ensureNode`) but the UI does not focus the node |

### 1.3 Nodes and cards

| # | Item | Path | Verdict | IDs | Notes |
|---|---|---|---|---|---|
| 23 | Node frame, handle, badge | `R/canvas/design/{NodeFrame,Handle,Badge}.tsx` | KEEP | | Already used live |
| 24 | Fixture node views (Idea, Script, Scenes, Sheet, Shots, Film, Editor, VideoCard, StageLabel) | `R/canvas/design/*View.tsx` | KEEP as the target views; the live nodes should render them | | Diffs 0.14 % and 0.47 % (MIGRATION §8) |
| 25 | Idea node | none live | NEW | W1, W5 | No Skip; no idea table (`C/project/schema.ts:4`) |
| 26 | Script node | `R/nodes/ScriptNode.tsx` | REWORK | W6, W5 | Duplicate as new version, counts chips and Open are missing |
| 27 | Scenes node | `R/nodes/ScenesNode.tsx` | REWORK | W16, W17, W19, W20, R1, R6 | Row statuses; a row opens the panel; per-scene approve; "Generate videos". The style override editor and inline editing have no design (U24, U25) |
| 28 | Sheet node | `R/nodes/SheetNode.tsx` | REWORK | W10-W14 | Add-variant menu; no-sheet state; drop the dev flag (`:87`); the fields form has no design |
| 29 | Style node | `R/nodes/StyleNode.tsx` | REMOVE | W1 | What happens to its data is an owner question (Q2) |
| 30 | Shots node | `R/nodes/ShotsNode.tsx` | REBUILD | W22 | 828 px strip; footer with approved count, Generate drafts, Finalize approved |
| 31 | Shot card node | `R/nodes/ShotCardNode.tsx` | REBUILD as a card in the strip | W22-W24 | The shot editor has no design (U24) |
| 32 | Generation card | `R/cards/GenerationCard.tsx` | REWORK | W23, W24, C11 | Add the preparing and approved states, the quality label and reference avatars; lock glyph on a chained waiting card (W23 settles this) |
| 33 | Player pool | `R/cards/player-pool.ts` | KEEP | H10 | |
| 34 | Film node | none live | NEW | W26, W27 | A view derived from `card.selected_take_id` |
| 35 | Video editor node | none live | NEW (static, disabled) | W7 | No editor behavior in V1 |
| 36 | Take overlay | `R/overlay/Overlay.tsx` | RESTYLE | C12 | C12 asks for a take strip and an inspector, but there is no reference HTML, so the layout is Unspecified |

### 1.4 Panels and dialogs

| # | Item | Path | Verdict | IDs | Notes |
|---|---|---|---|---|---|
| 37 | Scene panel | `R/scenes/design/ScenePanel.tsx` | KEEP the view; REWORK the wiring | W17-W20, R1-R6 | Needs a scene query that returns characters, looks, location, props and film look |
| 38 | Approve scene dialog | `R/scenes/design/ApproveSceneDialog.tsx` | KEEP the view; wire it | W19, R3 | |
| 39 | Dialog primitive | `R/sheets/Dialog.tsx` | KEEP | G1 | |
| 40 | Sheet generate | `R/sheets/SheetGenerateDialog.tsx` | REWORK into a side panel | W12, R7 | Name, description, references, skills, model; Claude writes the prompt |
| 41 | Lock dialog | `R/sheets/LockDialog.tsx` | REWORK | W14, W15 | Its command has no handler |
| 42 | Look list | `R/sheets/LookList.tsx` | REWORK | W10, W12-W14 | Variant chips plus one image |
| 43 | Subject fields form, IdentityBadge, select | `R/sheets/*` | Fields form: REMOVE from the node. IdentityBadge: RESTYLE. select: KEEP | W15 | Where the fields live is Unspecified |
| 44 | Dev flag `characters` | `R/store/dev-flags.ts` | REWORK | | Sheets must ship without the flag |

### 1.5 Store, IPC, engine commands

| # | Item | Path | Verdict | IDs | Notes |
|---|---|---|---|---|---|
| 45 | UI store | `R/store/index.ts:15,46-51` | REWORK | W22 | Drop `sceneId`; add selected node, scene panel and inspector selection |
| 46 | Stream, frames, ticker | `R/store/*` | KEEP | H9 | |
| 47 | Preload, supervisor, host RPC, media protocol, window, vault | `apps/desktop/src/{preload,main}/*` | KEEP | G8 | `dialog.openFile` serves the W12 upload |
| 48 | `script.paste/edit/approve` | `C/commands/script/*` | REWORK | W6 | The schema allows one approved version (`schema.ts:98`) |
| 49 | `scenes.approve` (whole list) | `C/commands/scene/scenes-approve.ts:20-22` | REMOVE; NEW `scene.approve {sceneId}` | W19, R3 | |
| 50 | `scene.create/update/delete/reorder` | `C/commands/scene/*` | REWORK | W18, W19 | Lock on scene approval, not on `shots_node_id` (`update.ts:18-22`) |
| 51 | Scene Edit with Claude, with Undo | none | NEW (LLM step plus commands) | W18, R2 | |
| 52 | `scene.createVideos` | `C/commands/scene/create-videos.ts:15-31` | REWORK | W20, R5 | Approval gate; Preparing, then Claude splits the scene. `scene.splitShots` is not built and `C/node-work/` has only `scenes.ts` |
| 53 | `scene.styleOverride`, `style.update` | `C/commands/style/*` | REWORK (no Style node) | W1, W17 | Depends on Q2 |
| 54 | `shot.create/update` | `C/commands/shot/*` | REWORK | W20, W22 | Shots come from the split; cards attach to the Shots node |
| 55 | `card.generate`; finalize, approve take, select take | `C/commands/card/generate.ts` | REWORK + NEW | W21, W24, W25, W27 | No finalize, approve or select commands; the Generate drafts batch is missing |
| 56 | `attempt.retry/confirmUnknown`, `node.retry/update` | `C/commands/*` | KEEP | C6 | Node-level Retry shows only on Scenes; cards have attempt Retry |
| 57 | `subject.*`, `look.create/update` | `C/commands/subject/*` | REWORK | W10 | The renderer never calls `subject.create`; extraction is parked on `task/02/2.01` |
| 58 | `sheet.generate` | `C/commands/sheet/generate.ts`, `C/llm/templates/sheet.ts` | REWORK | W11, W12 | Uses a template, not Claude (conflicts with DL-20) |
| 59 | `sheet.upload` | `C/commands/sheet/upload.ts:16`, `S/commands/sheet.ts` | REWORK | W12 | Payload is `{lookId}` only, so there is no variant name; accepts webp, but W12 says PNG or JPG |
| 60 | `look.lock` (plus declared-only `look.rerender`, `shot.setLook`, `shot.preflight`) | `S/commands/subject.ts:79`, `S/commands/shot.ts:23-28` | REBUILD `look.lock`, or merge `task/02/2.08` | W14 | Fails at runtime today. The other three are Unspecified or later |
| 61 | Snapshot and detail queries | `C/queries/*` | KEEP; `scene.snapshot` goes; NEW scene-detail query | W17 | |
| 62 | Tracker, providers, storage, media, LLM runner, stream hub | `C/tracker/*`, `C/providers/byteplus/*`, `C/llm/*`, `C/events/stream-hub.ts` | KEEP; add LLM steps for the split (W20), scene edit (W18) and sheet prompt (W12) | | |

### 1.6 Persisted schema

| # | Item | Path | Verdict | IDs |
|---|---|---|---|---|
| 63 | project.db schema and migration `0002` | `C/project/schema.ts`, `migrations/project/` | REWORK (§2) | W1, W4, W6, W17, W19, W22, W27 |
| 64 | Zod entities and enums | `S/entities.ts`, `S/events/node.ts:4-6` | REWORK with the schema | W1, W4 |
| 65 | Panel crops | `S/panel-crops.ts`, `look.panel_crops_json` | Keep the column; no UI (Q7) | W10 |
| 66 | Migrator, app.db, project folder files | `C/db/migrate.ts`, `C/app/schema.ts`, `C/project/folders.ts` | KEEP | |

### 1.7 Tests and fixtures

| # | Item | Verdict | Notes |
|---|---|---|---|
| 67 | Fixtures `R/fixtures/*` | KEEP | The visual target |
| 68 | Unit tests (desktop 35 files, core 110, schema 22) | KEEP; they change with the REWORK items; the scene-canvas tests go | |
| 69 | e2e `shots`, `shot-card`, `thin-path`, `scenes`, `style-node` | REWORK or REMOVE | They drive the sub-canvas and list approval |
| 70 | Behavior tests (54) | KEEP; move C8, C9 and the R tests from fixtures to the live app | Specs still missing: H2, H4, H7, H8, H9, H17, C2, C5, C6, C10-C13, R1, R5, R7, G3, G9, G10, M3, M5 |

### 1.8 Home generation (S5, variant A)

| # | Item | Exists today | Verdict | IDs |
|---|---|---|---|---|
| 71 | Home screen | `R/home/HomeScreen.tsx:135` renders the project list | REBUILD (mount Home A) | H16, H17 |
| 72 | Home A UI | `R/home/studio/*`, on fixture models (`types.ts:4,19`) | KEEP the UI; REWORK it to read manifests | H1-H6, H11, H12 |
| 73 | Per-model options and limits | `ModelManifestSchema` (`S/manifest.ts`), 2 BytePlus manifests, `catalog.models` | REWORK: map manifest params to chips, default fallback, More split | H1-H4 |
| 74 | Provider adapters | BytePlus only | NEW for the others (PLAN 9.03-9.08) | H3 (the menu lists Kling) |
| 75 | Studio job lifecycle | The project tracker exists | NEW: studio submit path, Refine step, connectivity monitor | H7, H8, H13-H15 |
| 76 | History persistence, favorites | none (`projects` has no `kind` column) | NEW: app.db/studio library changes, `take.favorite`, history query | H11, H12, H17 |
| 77 | Studio IPC | none | NEW: `studio.*` commands, queries and events; attaching references | H4, H9 |
| 78 | Home hover player | `GenCard` has none | NEW | H10 |

## 2. Data-model migration decision

**Decision: a migration is required, as one forward migration `migrations/project/0002_*` in S2, plus app.db changes in S5.**

Evidence:
- **Data on disk** (A1 §3, read with `sqlite3` in `mode=ro`):
  - `~/Library/Application Support/@kine/desktop/app.db` has 1 project row.
  - That project's `project.db` has `schema_version = 2` and two nodes: `script root ready locked` and `scenes root interrupted none`.
  - It has 0 scenes, subjects, looks, shots, takes and assets, and 13 events.
  - `script/v001.md` is 4823 bytes; the project was created today.
- **The migrator** is forward-only and hash-checked, and backs up to `project.db.bak-v<N>` first (`C/db/migrate.ts`). Editing `0000` or `0001` would make that database "newer than the app" and open it read-only.
- **The node type enum is a SQL CHECK** (`C/project/schema.ts:76`, `oneOf('node_type_check', …)`). SQLite cannot alter it, so the migration must rebuild `node`: create a new table, copy, drop, rename.

Schema gaps the migration must close (A1 §2 and A3 §2, verified):

| Gap | Change |
|---|---|
| W1 node set | The `node.type` CHECK adds `film` and `editor` and drops `style` and `shot` (rebuild `node`) |
| W4 node state | `paused` is in `NODE_STATES`, and the LLM runner writes it (`C/llm/runner.ts:235,312`). Removing it is an owner question (Q5), not a schema-only edit |
| W6 Duplicate as new version | Blocked by the unique "one approved version" index (`schema.ts:98`) and the lock in `paste.ts:24-25`. Needs a current-version rule; the shape depends on Q3 |
| Scene belongs to a Script version | Add `scene.script_version_id` as a NOT NULL foreign key |
| Per-scene approval and immutability | `scene.approved_at` exists (`entities.ts:167`) but nothing writes it; the only `approved_at` write is in `script/approve.ts:29`. Needs code plus guards in `scene.update`, `scene_subject` and look changes |
| W17 scene text and looks used | There is no `scene.text` column; add one or a file path. Add `scene_subject.look_id`, nullable until approval |
| W21 no autopilot | `scene.autopilot_json` exists (`schema.ts:115`, `entities.ts:178`). Drop it or leave it unused; the plan must choose |
| W22 cards on the Shots node | `card.node_id` points at per-shot `shot` nodes (`shot/create.ts:102`); it must point at the Shots node |
| Variant source | Derivable from `asset.origin`; no column needed unless the planner wants it explicit |
| W8 positions | Move Script 0→380 and Scenes 600→1160 in the data step, or re-lay out on open |
| Shot quality | Derivable from the selected take's kind; no column required |

Converting the existing rows is trivial today, since there are no scenes, shots or cards. That stops being true once the owner creates scenes or shots in this build, which argues for landing `0002` early in S2. Tests and behavior runs use throwaway `KINE_USER_DATA` directories (`tests/behavior/live-app.ts:17-22`).

## 3. Doc conflicts

The total is **158** (A2):
- 121 rows in project docs (A2 §1).
- 6 inside the read-only handoff (A2 §2). These are reported to the owner, not edited.
- 31 differences in the home plan (A2 §3).

The 121 project-doc rows break down roughly as follows (my grouping of A2's tables):

| Doc group | Rows |
|---|---|
| Decision log | 10 |
| PRD | 17 |
| Spec files 01, 02, 03, 04, 08, 09, 13 | 46 |
| PLAN.md | 13 |
| Slice plans | 11 |
| Status and migration docs, code comments | 16 |
| Design-system and process docs | 4 |
| Sources of truth and agent rules | 4 |

These decision-log rows must be superseded before code depends on them (LEDGER decision 7):
- DL-10: automatic draft review in autopilot.
- DL-11: no story change after approval.
- DL-15: the Style node.
- DL-19: "Create videos".
- DL-04: draft only for native models (owner decision).
- DL-20: template sheet prompt, versus W12.
- DL-42, 43, 45 and 46: home.
- DL-48: "presentation-only", and its authority list leaves out `workflow-requirements.md`.

The source order in `AGENTS.md:7` must also put the handoff on top.

A2 §4 lists the docs that are correct and need no change.

## 4. Baseline health

| Check | Command | Result |
|---|---|---|
| Lint | `pnpm exec turbo run lint --force` | PASS, 1 warning (unused eslint-disable at `apps/desktop/src/main/media-protocol.ts:78`) |
| Token / motion lint | `node docs/kine-system-design-handoff/scripts/lint-tokens.mjs apps/desktop/src/renderer`, `lint-motion.mjs` | clean, clean |
| Typecheck | `pnpm exec turbo run typecheck --force` | PASS 3/3 |
| Unit tests | `pnpm exec turbo run test --force` | PASS: schema 187/187, desktop 336/336, core 1320 + 13 skipped |
| Build | `pnpm exec turbo run build --force` | PASS |
| Guards | `bash scripts/guard.sh` | PASS |
| Behavior | `KINE_TEST_MODE=1 pnpm --filter @kine/desktop build && pnpm behavior` | 54 passed; the M1 chip case is a deliberate `test.fail` |
| Electron e2e | `pnpm e2e` | not run |

A1 ran all of these commands; I ran none. Known gaps carried into the baseline:
- M1: the chip has no hover transition.
- C7: the shadow is still drawn below 40 % zoom.
- C1: the canvas slows down at 10 % zoom.

## 5. Risks

| # | Risk | Mitigation hint (not a plan) |
|---|---|---|
| R1 | Migration `0002` rebuilds `node` and reshapes the scene and card links; a mistake corrupts the one real project | The migrator backs up first; test the migration on a copy of the real `project.db` and on fixtures |
| R2 | `look.lock` fails at runtime today, and the fix on parked `task/02/2.08` was written for the old workflow | Decide between merge-and-adapt and rebuild; do not leave the UI calling a missing command |
| R3 | Live sheets need parked `task/02/2.01` (subject extraction); `task/02/2.09` (crop editor) conflicts with W10 | Owner or planner decides per branch; 2.09 waits on Q7 |
| R4 | `AGENTS.md` ranks the decision log above the handoff, and DL-48 says "presentation-only" | The plan opens with the DL supersede task (LEDGER); otherwise every code task is drift |
| R5 | Removing the sub-canvas and the per-shot nodes breaks 4-5 e2e specs and many unit tests at once | Change the tests in the same tasks; e2e has no baseline result because it was not run |
| R6 | The LLM runner uses the node `paused` state for CLI pauses, so removing it changes how pauses are handled | Owner decision Q5 before touching `NODE_STATES` |
| R7 | The M1 chip transition and the C7 low-detail class need changes to `bundle.css`, which is a handoff file | Treat it as an owner/handoff question, or add renderer CSS that does not override the bundle |
| R8 | The W20 split and W18 scene edit add new Claude steps on the `claude-cli` backend, and their schemas and prompts do not exist yet | Spec steps in 08 (A2 §1.6) and grounding before code |
| R9 | Home (S5) is large (adapters, manifests, studio library, app.db changes, connectivity monitor) and depends on external facts about other providers | Research through `kine-researcher`; mark facts UNVERIFIED; do BytePlus first |
| R10 | The root canvas will carry every Shots strip, which used to be spread across sub-canvases; C1 already slows down at 10 % | Keep LOD (C7), measure with `e2e/perf`, move the 13 §10 budget to the root canvas |
| R11 | Plan-marked parallel tasks run against the one-schema-owner-per-wave rule (`parallel-work.md`) | Run the schema tasks one after another |

## 6. Unspecified items needing the owner

These canvas features appear in the PRD or plans but are not built and not in the approved design (A3 §4). Leave them alone until the owner decides.

| # | Feature | Source |
|---|---|---|
| U1 | Scene autopilot | PRD:24,408; PLAN 3.16. Conflicts with W21 and C13, so it is likely dropped |
| U2 | Keyframe cards (start and end) | PRD:181; PLAN 6.01-6.02; `CARD_KINDS` |
| U3 | Last frame as the next start; stale-chain warning | PRD:214; PLAN 6.03, 6.05 |
| U4 | Generation form side panel on canvas cards | PRD:191-194; PLAN 3.04 |
| U5 | Take approve/reject with reasons, compare, revise | PRD:204,214; PLAN 3.06, 3.14 |
| U6 | Several takes per generation | PLAN 3.07 |
| U7 | Draft expiry warning on day 12, disabled after day 14 | PLAN 3.05 |
| U8 | Claude draft review flags; pre-flight Check | PRD:402; PLAN 3.13, 3.15 |
| U9 | Rule pre-flight messages on cards | PLAN 2.13 |
| U10 | Panel crops editor | PLAN 2.09 |
| U11 | Derived look when editing a locked look; re-render | PLAN 2.08, 2.11a |
| U12 | Real-actor verification; identity states Pending, Registering, Failed | PRD:148-151 |
| U13 | Voice reference upload or recording, compare, dialogue lines | PRD:162-166; PLAN 5.01-5.04 |
| U14 | Import media as a take or a reference | PRD:220; PLAN 4.01-4.02 |
| U15 | Export dialog with progress and cancel; storage tool | PLAN 4.06, 4.07 |
| U16 | Skill pickers on LLM steps | PLAN 7.04 |
| U17 | film.md update with a diff; lessons approval | PRD:369-376; PLAN 2.14 |
| U18 | Spend log | PLAN 3.19 |
| U19 | Resume buttons on the project and the scene | PLAN 3.17 |
| U20 | Idea input form; script inline edit and regenerate | PRD:124-133; PLAN 8.01-8.02 |
| U21 | Deprecated-model flag | PLAN 9.09 |
| U22 | Kling elements form | PLAN 9.07 |
| U23 | Add, edit and delete sheet nodes by hand (what "N add node" targets) | PRD:138 |
| U24 | Manual scene edit, delete and reorder; manual shot editor | PRD:173; built in `ScenesNode.tsx`, `SceneCanvas.tsx:100`, `ShotCardNode.tsx:195` |
| U25 | Style node and the project style data | PRD:157-160; built in `StyleNode.tsx` |
| U26 | Assets tab, List view, Share button | `canvas-app-view.html` (drawn, with no behavior) |
| U27 | Duplicate the project versus duplicate the script version | PRD:135 versus W6 |

Owner questions, merged from A2 §6 and `workflow-requirements.md` (questions that repeat a U row are folded in):

| # | Question |
|---|---|
| Q1 | Do keyframes stay in V1, and where in the UI (U2, U3, `02:159`)? |
| Q2 | Keep the Style block data (film look in the scene panel), and where is it edited (U25, DL-15)? |
| Q3 | Does W6 "Duplicate as new version" make a new script version or a new project (U27, DL-11)? This decides the schema shape |
| Q4 | Does W25 (draft at 480p, then final) apply to models with no native draft (DL-04)? |
| Q5 | Remove the node `paused` state (W4), given the runner uses it for CLI pauses? |
| Q6 | Home "Refine with Claude": on or off by default, and is the choice remembered (DL-42)? |
| Q7 | Panel crop editor versus W10 "never split a variant" (U10, `task/02/2.09`)? |
| Q8 | OPEN-1: a prop shows four angles (build four unless told otherwise). OPEN-2: scenes have no unapprove |
| Q9 | Confirm or leave Unspecified the B&M §6 items the old spec already decided: ⌘Enter to send (16:68), the Home card menu (16:79), and Home card click / studio overlay (16:80, H.12) |

The design is also silent on these, so build nothing for them:
- C12 overlay layout.
- Home empty states per filter.
- Contents of the "More options" menu.
- "Use as input".
- Provider status passthrough on Home cards.
- Cancelled and Lost card states.
- UIs for `look.rerender`, `shot.setLook` and `shot.preflight`.
- Where the sheet fields form goes.
- The canvas `G` and Enter-on-card shortcuts.
- The Export dialog layout.

## 7. Recommended slice order

This follows the planner's S1-S6 frame (`agents/planner.md:9-14`). The planner writes the tasks.

1. **S1 Foundation check (small).** Tokens, fonts, CSS, theme, fixture routes and the behavior harness already exist and the baseline is green (A1 §1.9-1.10). The only gaps:
   - The Toast primitive (H2, G3).
   - The `.k-chip` transition and low-detail class question (R7).
   - The media-protocol lint warning, if wanted.
2. **S2 Canvas rework.** Inside the slice, in dependency order:
   1. Supersede the conflicting DL rows and the `AGENTS.md` source order (LEDGER decision; A2 §1.1, §1.12). Docs only, first.
   2. Schema and migration `0002`, tested on a copy of the real database (§2). One schema owner, run one task at a time.
   3. Engine:
      - `look.lock` (R2).
      - Per-scene `scene.approve` and immutability; remove list approval.
      - The approval gate on Generate videos (formerly Create videos).
      - The Shots node owns the cards.
      - W8 layout.
      - Remove the Style node.
   4. Renderer:
      - Drop the sub-canvas and `ui.sceneId`.
      - Mount the toolbar, zoom control, minimap, outline and inspector on the live store.
      - Live nodes render the design views.
      - Edges and ports.
      - Remove the Style node.
      - Sheets ship without the dev flag.
   5. Tests: rework the e2e and unit tests in the same tasks, and move the fixture-only behavior tests (C8, C9, R*) to the live app.
3. **S3 Docs sweep.** Fix all 121 project-doc conflicts, add the superseded banners, and report the 6 handoff conflicts. It must finish before S4 (PROMPT-2 §5).
4. **S4 Remaining canvas features**, in dependency order:
   1. Scene panel wiring (R1).
   2. Edit with Claude and Undo (W18, new LLM step).
   3. Shot split on Generate videos (W20, new LLM step).
   4. Shots strip with video cards, chain icon and Generate drafts (W21-W24).
   5. Finalize, approve and select take (W25, W27).
   6. Film node (W26).
   7. Editor node, static (W7).
   8. Idea node and Skip (W5).
   9. Script "Duplicate as new version" (W6, after Q3).
   10. Sheet add-variant menu, Claude-written sheet prompt side panel, upload with a name (W12, W13).
   11. Keyboard (C2, C10), Continue/focus (C5, W3), node Retry (C6).
5. **S5 Home generation (variant A).** Backend before UI:
   1. Manifest-driven options and limits (H1-H4).
   2. app.db/studio library, history and favorites (H11, H12, H17).
   3. Studio IPC and the submit path with the Refine step (H7, H8).
   4. Connectivity monitor with pause and resume (H15).
   5. Mount Home A on real data, with references (H4-H6), the hover player (H10) and the fallback toast (H2).
   6. Further adapters after BytePlus, grounded by research.
6. **S6 Polish.** Light theme, accessibility, a motion and performance audit (C1 at 10 %, C7 shadow), and a full regression including `pnpm e2e`, which has no baseline yet.

## 8. Analyst contradictions resolved

| Topic | What an analyst said | What I checked | Ruling |
|---|---|---|---|
| Subject command files | A3 W14: the only command files are `look-create`, `look-update`, `identity/register` | `ls packages/core/src/commands/subject` shows `create`, `delete`, `update`, `look-create`, `look-update` | A3's list is incomplete, but its conclusion holds: there is no `look.lock` handler. Grep of `C/` finds only a comment in `identity/identity.module.ts:11` |
| `sheet.upload` payload | A2 §1.5 proposes `{subjectId, name, path}` and asks A1 to check | `S/commands/sheet.ts:16`: the payload is `{lookId}` only, and the engine opens the file dialog | Upload today adds to an existing look and takes no name. W12 needs a new variant with a name |
| Node `paused` | A2 Q-A2-5 treats removing it as a spec cleanup | `C/llm/runner.ts:235,312` and `C/domain/node.ts:16,27` write it and transition through it | It is a behavior change: owner question Q5, risk R6 |
| `autopilot_json` | A2 says remove it with the column; A1 does not list it | It exists at `C/project/schema.ts:115` and `S/entities.ts:178` | Added to the §2 gaps |
| Retry coverage | A3 W4 says Retry is wired only on Scenes; A3 C6 lists card Retry | Card Retry is attempt-level (`GenerationCard.tsx:349`) | Node-level Retry exists only on Scenes; cards have attempt Retry |
| Overlay verdict | A1 says RESTYLE; A3 C12 says partial, with the take strip and inspector missing | There is no reference HTML for the overlay | RESTYLE now; the C12 layout is Unspecified |
| W8 target | A1 lists the columns | `workflow-requirements.md:16` | They match |
