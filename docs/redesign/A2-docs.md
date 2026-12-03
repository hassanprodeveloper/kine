# A2 Docs analysis

Analyst A2 (docs), 2026-11-28, branch `feature/app-design-system-update` at `9cee78e`. Read-only pass. This file is the only output.

Canonical sources used: `docs/kine-system-design-handoff/design/docs/workflow-requirements.md` (W-IDs), `behavior-and-motion.md` (M/H/C/R/G-IDs), `canvas-nodes.md`, `home-generation.md`, `SCREEN-MAP.md`, the `reference/*.html` screens (text pulled from `home-spec.html`, `home-a-history.html`, `home-a-empty.html`).

Documents found and read (tracked unless noted): `AGENTS.md`, `CLAUDE.md` (only `@AGENTS.md`), `docs/PRD.md`, `docs/spec/README.md` (decision log) and `01`–`16`, `docs/spec/PLAN.md`, `docs/plans/slice-{F,S,1..9,B}.md`, `docs/plans/group-B.md`, `docs/process/*.md`, `docs/PHASE-2-STATUS.md`, `docs/verification/*.md`, `docs/spikes/*.md`, `docs/research/**`, `.claude/agents/*.md`, `.claude/skills/*/SKILL.md`, the handoff folder (`README.md`, `AGENT-GUIDE.md`, `PROMPT.md`, `PROMPT-2-canvas-and-home.md`, `MIGRATION.md`, `agents/*.md`, `design/docs/*.md`), `docs/redesign/LEDGER.md`, `apps/desktop/tests/visual/README.md`, `tooling/ffmpeg/README.md`, `apps/desktop/resources/ffmpeg/README.md`, `spikes/package/README.md`. Untracked: `docs/behavior-and-motion.md` (byte-identical to the handoff copy: `diff` printed nothing).

No `docs/plans/slice-H.md` exists. The existing home-generation plan is `docs/spec/16-studio.md` + DL-40…DL-46 + `docs/spec/PLAN.md:440-470` (unit H).

Totals (rows counted with `awk` over this file): **121 conflict rows** in §1 (a row may group adjacent lines of one statement), **6 internal conflicts in the read-only handoff** (§2), **31 home differences** (§3), **7 owner questions** (§6).

## 1. Conflicts with the approved workflow or design

Format: `file:line` · quoted statement · conflicts with · replacement text. "Replacement" is the text docs-sync should write; where the design is silent it says **Unspecified** and names the owner decision.

### 1.1 Decision log `docs/spec/README.md`

| Where | Statement (quote) | Conflicts with | Replacement |
|---|---|---|---|
| README.md:42 (DL-10) | "Automatic draft review: on in autopilot … Claude checks … only in autopilot or on 'Check'." | W21, C13 | "No autopilot in V1 (W21). Draft review and Claude pre-flight run only when the user presses Review or Check." Mark DL-10 amended by a new DL. |
| README.md:43 (DL-11) | "Approved script stays locked; changing the story after approval is a future feature" | W6 | "Approved Script is read-only; changes go through **Duplicate as new version** on the Script node (W6)." Owner must say whether that duplicates the script version or the project (design does not show it). |
| README.md:47 (DL-15) | "Style block is a node in the Scenes-and-sheets stage" | W1 (no other node types); W17 (film look shown in scene panel) | "There is no Style node. Film look appears in the scene review panel (W17). Where the project style block is edited is **Unspecified** (owner)." Voice-ref half of DL-15 stays. |
| README.md:51 (DL-19) | "'Create videos' everywhere." | W20, R4–R6, `canvas-nodes.md:63` | "'Generate videos' everywhere (supersedes DL-19)." |
| README.md:36 (DL-04) | "Draft mode only where the model has a native draft … Other models generate directly (no draft)." | W25 ("drafted at 480p first, then finalized"), W24 quality Draft 480p / Final | Owner decision: W25 applies to every model, or only native-draft models. Until decided: "Draft 480p then Final where the model supports it; other models show Final" and log as OPEN. |
| README.md:80 (DL-48) | "Presentation-only migration: no IPC, store, persisted-format or business-logic changes." | PROMPT-2 §2 target 2 ("including data-model changes the workflow needs"), `workflow-requirements.md` domain invariants | "The redesign changes data model, IPC and logic where `workflow-requirements.md` requires it, only in planned tasks with a tested migration." |
| README.md:80 (DL-48) | "then `design/docs/behavior-and-motion.md` (IDs M/H/C/R/G)" | `workflow-requirements.md:3` (it wins over any doc) | Add "and `design/docs/workflow-requirements.md` (W-IDs, canonical workflow)" at the same rank. |
| README.md:78 (DL-46) | "The Studio is built after Phase 2, as unit H in Phase 3." | PROMPT-2 §2 order (home generation is step 5, after canvas, not after Phase 2) | "Home generation is built after the canvas rework and remaining canvas features (redesign S5), not after Phase 2." |
| README.md:114 (glossary) | "Node \| A canvas node (Idea, Script, Scenes, Sheet, Style, Shots)." | W1 | "Node: Idea, Script, Sheet (character/prop/location), Scenes, Shots (one per scene), Film, Video editor (planned)." |
| README.md:116 (glossary) | "Look \| A variant of a subject … One locked sheet per look." | W10–W11 (variant = exactly one image; generated or uploaded) | "Variant (UI word; `look` in schema): one image, a name, a source (generated/uploaded), a locked flag." |

### 1.2 `docs/PRD.md`

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| PRD.md:24 | "then each scene can run on autopilot (split, prompts, drafts)" | W21, C13 | "The user approves script, sheets and each scene; a video generates only when the user presses Generate or Generate drafts." |
| PRD.md:102 | "The home screen lists projects: name, thumbnail, last opened, and progress" | DL-40, H16–H17, `home-generation.md` | "Home generates one image or video without a project; projects are listed in the sidebar." |
| PRD.md:103 | "Actions: create, open, duplicate, rename, move to trash, and import/export" | DL-11 (no duplicate) | Drop "duplicate" (already decided). |
| PRD.md:108 | "four stages: Idea … → Script … → Scenes and sheets → Shots. Each scene card has a Create videos button" | W1, W20 | "Pipeline: Idea (optional) → Script → Sheets + Scenes → one Shots node per scene → Film → Video editor (planned). Link to `workflow-requirements.md`." |
| PRD.md:135 | "To change the story, the user duplicates the project as a new version." | W6 | "Changes go through Duplicate as new version on the Script node (W6)." |
| PRD.md:150 | "Generate with AI: before pressing Generate, the user can add skills or custom rules and edit the prompt." | W12 | "Generate with AI: name, free-text description, any number of references, skills, model; Claude writes the sheet prompt, editable before Generate sheet." |
| PRD.md:157-160 | "One project-wide style block … added automatically" (numbered as node 4) | W1 | Keep the style data; remove it from the node list; film look shown in the scene panel (W17). |
| PRD.md:172 | "The user can add, remove, edit and reorder scenes, then approves them." | W17–W19, R1–R4 (per-scene approval) | "Each scene is reviewed in the scene panel and approved on its own, with an irreversible confirmation." |
| PRD.md:173 | "its card shows a Generate videos button that opens that scene's Shots node" | W20 (creates the Shots node, Claude splits) | "…that creates the scene's Shots node (Preparing, then Claude splits the scene). A second press focuses it." |
| PRD.md:178 | "Opened from a scene card's Create videos button." | W20 | "Created by Generate videos on an approved scene." |
| PRD.md:181 | "Keyframe: generate and approve a start frame (and optionally an end frame) before generating video." | W1, W22, W24 (no keyframe in the approved card or node) | **Unspecified**: the design has no keyframe UI. Owner decides whether keyframes stay in V1 and where. |
| PRD.md:199 | "Status badge: submitted, generating (with elapsed time), downloading, ready, failed." | W24 | "States: preparing, not generated, waiting, submitting, generating (elapsed), downloading (percent), ready, approved, paused, failed, unknown." |
| PRD.md:401-402 | "Automatic draft review: the app extracts a few frames from the draft. Claude compares them…" | W21 (only if "automatic" means it runs on its own) | "Draft review runs when the user asks for it." |
| PRD.md:407-408 | "Scene autopilot: one click has Claude split a scene, write every shot prompt and submit all drafts." | W21, C13, R5 | Remove; replace with "Nothing generates automatically (W21)." |
| PRD.md:470 | "Scene autopilot saves its progress (split done, prompts done, drafts submitted)" | W21 | Remove. |
| PRD.md:469 | "A project-wide Resume button, and one per scene, continue from the first unfinished card" | Design has no Resume control (Unspecified) | Keep as engine behavior for already-submitted work; button placement **Unspecified** (owner). |
| PRD.md:543 | "each scene's shots open on their own sub-canvas." | W22, `canvas-nodes.md:28` | "Each scene has one Shots node on the project canvas with a horizontal strip of video cards." |

### 1.3 `docs/spec/02-domain-model.md`

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| 02:115 | "shots_node_id … created by 'Create videos'" | W20 | "created by Generate videos (after scene approval)". |
| 02:116 | "autopilot_json \| `{stage: split\|prompts\|drafts\|done, …}`" | W21 | Remove the column from the spec (A1 decides the migration). |
| 02:104-117 (scene table) | No script-version link on `scene` | Invariant "Scene belongs to a Script version" | Add a scene → script version reference (field name for A1/planner). |
| 02:144 | "`style`, `shots` (root entry per scene), `shot` (sub-canvas only, one per shot)" | W1, W22 | "`idea`, `script`, `sheet`, `scenes`, `shots` (one per scene, root canvas), `film`, `editor` (planned, disabled), `studio` (library only)". |
| 02:145 | "canvas \| `root` or `scene:<sceneId>`" | W22 | "`root` only for projects (`studio` for the library)". |
| 02:148 | "state … `preparing` \| `working` \| `ready` \| `failed` \| `interrupted` \| `paused`" | W4 (no `paused` node state) | "`preparing` \| `working` \| `ready` \| `failed` \| `interrupted`" (paused stays an attempt state). Owner confirm. |
| 02:159 | "kind … `sheet` \| `keyframe_start` \| `keyframe_end` \| `shot_video`" | W24 (no keyframe cards) | Keyframe kinds depend on the keyframe decision (see PRD.md:181). |
| 02:76-87 (look table) | No `source` (generated/uploaded) on look | Invariant "Variant has … a source" | Add source (or state that `asset.origin` of the locked asset is the source). |

### 1.4 `docs/spec/04-state-machines.md`

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| 04:14-15, 29 | "working --> paused …" / "paused \| Waiting on user/provider/CLI" | W4 | Remove node `paused`; CLI/provider pauses show on cards and the banner (G4). Owner confirm. |
| 04:51 | "keys: `idea`, `script`, `scenes:<scriptVersionId>`, `sheet:<subjectId>`, `style`, `shots:<sceneId>`, `shot:<shotId>`" | W1, W22 | "keys: `idea`, `script`, `scenes:<scriptVersionId>`, `sheet:<subjectId>`, `shots:<sceneId>`, `film`, `editor`". |
| 04:164 | "Autopilot sub-state (`scene.autopilot_json.stage`): `split → prompts → drafts → done`" | W21 | Remove. |
| 04:173 | "Changing the story = future feature (DL-11)" | W6 | "Changes go through Duplicate as new version (W6)." |
| 04:183-184 | "`scenes.approve` approves the list; per-scene edits after approval allowed until the scene's shots node exists" | W17–W19, R3–R4, invariant "approved Scene content is immutable" | "### Scene lock — `scene.approve {sceneId}` after a confirmation; approved scene text, characters, looks and location are immutable; no unapprove (OPEN-2). Before approval: Edit with Claude with Undo (W18)." |
| 04:155-162 (§6 Scene) | Statuses `not_approved`/`approved`/`in_progress`/`all_shots_approved` | W16 labels | Keep the states; add the labels "Not approved, Approved, In progress, All approved" and "approved without Shots node shows Generate videos". |
| 04:88 | "submitting \| Submitted" | W24 ("submitting"), `home-spec.html` badge "Submitting" | "submitting \| Submitting". |

### 1.5 `docs/spec/03-api-contract.md`

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| 03:66 | "`autopilot.updated` \| scene id, stage, status" | W21 | Remove. |
| 03:97 | "`style` \| `style.update`, `scene.styleOverride`" | W1 (no Style node; data may stay) | Keep commands only if the owner keeps project style; drop node creation from `style.update`. |
| 03:98 | "`scenes.approve`, `scene.createVideos` … `autopilot.start`, `autopilot.pause`" | W19, W20, W21 | "`scene.approve {sceneId}`, `scene.editWithClaude`, `scene.undoEdit`, `scene.generateVideos` (node-first → Shots node + split); no autopilot commands." Exact names for the planner. |
| 03:95 | `look.*` commands only; no upload-as-variant naming | W12 (Upload: user names the variant) | Add "`sheet.upload {subjectId, name, path}` creates a new variant". (Check `sheet.upload` payload in code; A1.) |

### 1.6 `docs/spec/08-llm-backends.md`, `09`, `01`

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| 08:285 | "`scene.splitShots` \| Create videos / autopilot" | W20, W21 | "\| Generate videos (Shots node created)". |
| 08:288 | "`preflight.check` \| DL-10 (autopilot / Check)" | W21 | "\| Check button". |
| 08:280-292 (step table) | No step for the sheet prompt or scene edit | W12 ("Claude writes the sheet prompt"), W18 (Edit with Claude) | Add steps `sheet.writePrompt` and `scene.edit` with schemas (planner). |
| 08:348 | "diff shown, applied on user accept (auto-accept in autopilot)" | W21 | Drop "(auto-accept in autopilot)". |
| 08:381 | "alt autopilot or autoDraftReview on (DL-10)" | W21 | "alt user pressed Review". |
| 09:185 | "autopilot resumes at its stage." | W21 | Remove that clause. |
| 01:146 | "Undo stacks, autopilot progress, approvals live in engine" | W21 | Drop "autopilot progress". |

### 1.7 `docs/spec/13-ui.md`

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| 13:21-22, 24-25 | "Root --> Shots[Scene shots canvas]" / "Shots --> Form", "Shots --> Overlay" | W22 | Remove the Scene shots canvas screen; Shots nodes live on the root canvas; add Scene review panel (R1). |
| 13:57 | "Fixed pipeline: Idea → Script → Scenes & sheets (scenes list node, sheet nodes, style node)." | W1, W8 | "Pipeline per `workflow-requirements.md` W1/W8 (link)." |
| 13:58 | "Scene shots canvas \| One `shots` canvas per scene … Autopilot, Resume scene, Back" | W21, W22 | Replace row with "Shots node (root canvas): strip of video cards; footer approved count, Generate drafts, Finalize approved (W22)". |
| 13:79 | "`idea` … Actions \| Expand, Skip" | `canvas-nodes.md:22` (footer Edit, Regenerate; Skip) | "Footer: Edit, Regenerate; Skip to Script paste mode." |
| 13:80 | "`script` \| version picker (pre-approval), Markdown preview, editor (lazy) \| Paste, Generate, Edit, Approve" | W6, `canvas-nodes.md:23` | "Mono preview, counts (scenes, characters, locations), read-only note after approval; footer Duplicate as new version, Open." Editing state **Unspecified**. |
| 13:81 | "Add, edit, delete, reorder, Approve list, per scene 'Create videos'" | W16, W17, W19, W20 | "Rows: number, slugline, characters · location · duration, status; click opens the scene panel; approved rows without Shots show Generate videos; footer Add scene." Reorder/delete: **Unspecified**. |
| 13:82 | "subject fields (missing marked), looks; per look a `sheet` card … Add look, Upload, Generate, Lock, Register identity" | W10–W15, `canvas-nodes.md:46-54` | "Header (name, type, badge), one image of the selected variant, variant chips, dashed + Look/+ Variant chip opening Generate with AI / Upload; no-sheet state shows both choices." Fields form placement **Unspecified**. |
| 13:83 | "`style` \| `StyleNode` …" | W1 | Remove row. |
| 13:84-85 | "`shots` … compact summary … Open sub-canvas" / "`shot` (sub-canvas only) \| `ShotCardNode` \| `keyframe_start`, `keyframe_end`" | W22, W24 | One row: "`shots` \| `ShotsNode` 828 px \| header scene number/name, count, duration, status; strip of 160×193 video cards (W24); chain icon; footer". Add `film` (W26) and `editor` (W7, disabled) rows. |
| 13:89-101 | Badge table ("submitting \| Submitted", "generating … blue pulse", no preparing/not generated/approved) | W24, M3 (no pulse) | Use W24 states and `states-and-feedback.md` colours; no pulse. |
| 13:156 | "pulse animation only via a single CSS class on generating badges" | M2, M3 (only `k-slide`, `k-spin`) | "No pulse. Loader rotation `k-spin` only (M3)." |
| 13:155, 181 | "`onlyRenderVisibleElements` on for shots canvases"; "Open scene shots canvas < 300 ms" | W22 | Apply to the root canvas; drop the scene-canvas budget. |
| 13:185-196 (§11 keys) | Shortcut table without V, H, N, ⇧1, Space | C2, C10 | Add C2 keys and C10 node keyboard rules; keep Undo/overlay keys. `G` Generate and Enter-on-card are not in the design (**Unspecified**, owner). |
| 13:230 | "`design/docs/behavior-and-motion.md` \| The only behavior and motion spec" | `workflow-requirements.md:3` | "…and `workflow-requirements.md` (canonical workflow, W-IDs)". |
| 13:60 | Export dialog opened from the top bar Export | W26 (Export clips / Export timeline on the Film node footer) | "Export starts from the Film node footer." Dialog layout **Unspecified**. |

### 1.8 `docs/spec/PLAN.md`

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| PLAN:12, 442 | "Starts after Phase 2 (every unit through slice 9 verified, DL-46)." | PROMPT-2 order | Point to `docs/redesign/PLAN.final.md` S5 for home generation. |
| PLAN:146 | "1.23 … approve; virtualized list" | W17–W19 | Mark superseded by the redesign plan (per-scene approval). |
| PLAN:147 | "1.24 \| Create videos → shots sub-canvas … `SceneCanvas.tsx`" | W20, W22 | Superseded: Generate videos → Shots node on root canvas. |
| PLAN:154 | "1.31 \| Shot card UI \| `ShotCardNode.tsx`" | W22, W24 | Superseded: video card in the Shots strip. |
| PLAN:200 | "2.04 \| Style node … `StyleNode.tsx`" | W1 | Superseded (node removed; data decision pending). |
| PLAN:202 | "2.06 … Character 3-view, prop multi-angle, location wide prompts; editable prompt" | W12 (Claude writes the prompt from name, description, references) | "Claude writes the sheet prompt from name, description, refs and skills; editable before Generate sheet." |
| PLAN:205 | "2.09 \| Panel crops … `CropEditor.tsx` … user adjust" | W10 ("never split a variant into several images or tiles") | Crops may stay engine-only for provider refs; a crop UI is not in the design (**Unspecified**, owner). |
| PLAN:245, 247 | "auto only in autopilot (DL-10)"; "'Check' button + autopilot only" | W21 | "on demand only". |
| PLAN:248 | "3.16 \| Scene autopilot … split → prompts → drafts" | W21, C13 | Remove the row. |
| PLAN:249 | "3.17 \| Resume buttons + home paused state … home UI" | DL-40 (home is generation), design has no Resume control | Engine resume stays; UI placement **Unspecified**. |
| PLAN:254 | "3.22 … Autopilot to drafts, finalize, approve" | W21 | "Generate drafts, finalize, approve". |
| PLAN:350, 354 | "6.01 Keyframe cards (start/end) … `ShotCardNode`"; "6.05 Use last frame as next start" | W22, W24 | Hold until the owner decides keyframes (PRD.md:181). Chaining (6.04) stays (W23). |
| PLAN:513 (PL-26) | "Decide whether per-scene approval exists (spec change)" | W19 (decided: it exists) | Close PL-26: per-scene approval per W17–W19. |

### 1.9 Slice plans `docs/plans/*.md` (historical, executed or pending)

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| slice-1.md:30, slice-3.md:26 | "DL-19: 'Create videos' everywhere." | W20 | Add a superseded banner at the top of each plan pointing to `docs/redesign/PLAN.final.md`. |
| slice-1.md:720 | "`scenes.approve` approves the list (node approval `approved`); after approval per-scene edits allowed" | W19 | Superseded banner. |
| slice-1.md:733-746 | "Task 1.24 — Create videos → shots sub-canvas" | W20, W22 | Superseded banner. |
| slice-2.md:189, 379-390 | "The style node is created by `ensureStyleNode`"; "Task 2.04 — Style node" | W1 | Superseded banner. |
| slice-2.md:191 | "Template wording (no skills, DL-20): character = 'Character sheet of <name>…'" | W12 | Superseded: Claude writes the sheet prompt. |
| slice-2.md:458-468 | "Task 2.09 — Panel crops … CropEditor" | W10 | Hold (owner). |
| slice-3.md:166 | "Autopilot: `autopilot.start {sceneId}` requires an approved scene…" (and 33 autopilot mentions) | W21 | Superseded banner; slice 3 must be re-planned without autopilot. |
| slice-3.md:13, 67, 127, 329 | "on the scene shots canvas…", "`SceneCanvas.tsx`" | W22 | Superseded banner. |
| slice-6.md:13, 61 | "a shot card on the scene shots canvas has `keyframe_start`…" | W22, W24 | Hold (keyframe decision). |
| slice-7.md:71, 93, 334; group-B.md:97, 161, 388 | Skill pickers mounted on `canvas/SceneCanvas.tsx` | W22 | Re-target pickers to the new Shots node / sheet panel when re-planned. |
| slice-5.md:21, slice-B.md:24 | "DL-15: Style block is a node in the Scenes-and-sheets stage" | W1 | Quote the amended DL-15. |

### 1.10 Status and migration docs

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| PHASE-2-STATUS.md:107-112 | "Unaffected, and kept as is: … `packages/core` … every command and query. Migrations…" | W1, W17–W22, domain invariants | "Core commands, queries and migrations change where `workflow-requirements.md` requires (see `docs/redesign/ANALYSIS.md`)." |
| PHASE-2-STATUS.md:118 | "`nodes/*` (Script, Scenes, Sheet, Style, Shots, ShotCard)" listed for restyle | W1, W22 | Note Style and ShotCard are removed or rebuilt, not restyled. |
| MIGRATION.md:24 | "The app uses the sub-canvas. Moving it is a data-flow change: not done (§6)" | W22 | "Superseded by W22: Shots nodes move to the root canvas (redesign plan)." |
| MIGRATION.md:26 | "App approves the list; design approves each scene (R3). See §6" | W19 | "Superseded: per-scene approval is required (W19)." |
| MIGRATION.md:30 | "`nodes/StyleNode.tsx` \| none \| No design exists" | W1 (stronger: no other node types) | "Not in the approved workflow (W1); remove." |
| MIGRATION.md:109-113 | "The prompt forbids changing IPC, stores, persisted formats and business logic." | PROMPT-2 §2, §6 | "Superseded by PROMPT-2: data-model, IPC and logic changes happen in planned tasks with a tested migration." |
| MIGRATION.md:169 | "The Style node gets no edges (no design)." | W1 | Remove the Style node. |
| MIGRATION.md:174 | "The Duplicate-as-new-version and Open buttons and the counts chips are not rendered (no feature or data)." | W6, `canvas-nodes.md:23` | "Required by W6; built in the redesign." |
| MIGRATION.md:175 | "list approval stays (§6); … 'Create videos' keeps its wording." | W19, W20 | "Per-scene approval; button reads Generate videos." |
| MIGRATION.md:176 | "The add-variant menu (Generate with AI / Upload) is not built" | W12, W13 | "Required by W12–W13; built in the redesign." |
| MIGRATION.md:177 | "No reference avatars or quality label" | W2, W24 | "Required (W2, W24)." |
| MIGRATION.md:199 | "C11 … the references … draw no lock on a chained card … The owner should decide." | W23 ("shows waiting with a lock") | "Decided by W23: waiting badge with a lock." (The Lock icon key exists in SCREEN-MAP.) |
| ScenesNode.tsx:4 (code comment acting as doc) | "The app approves the list, not each scene (MIGRATION.md §6)." | W19 | Update with the code change. |
| StyleNode.tsx:1, core `commands/style/update.ts:1`, `domain/style.ts:54`, `domain/layout.ts:11` (comments) | "Style node (13 §4 `style`, DL-15)…" | W1 | Removed with the code. |
| `store/types.ts:22`, core `queries/project-snapshot/nodes.ts:4` (comments) | "`sceneId`: the open scene shots canvas"; "scene sub-canvases are served by `scene.snapshot`" | W22 | Update with the code change. |
| `schema/src/entities.ts:102` (comment) | "`scene.autopilot_json`: `{stage, status, updatedAt}`." | W21 | Remove with the column. |

### 1.11 Design-system and process docs

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| review-checklists.md:41 | "…instead of a 13 §14 token (DL-38, typography amendment)" | DL-48 | "…instead of a `design/tokens/tokens.css` token or `bundle.css` class (DL-48)". |
| review-checklists.md:42 | "any light-theme / `prefers-color-scheme` / theme-toggle code (DL-38)" | DL-48, G7 | Delete; light theme is required. |
| README.md:70 (DL-38 row) | still describes Geist, CSS Modules, dark only | DL-48 | Already marked "Superseded by DL-48"; no change beyond that marker. |
| PHASE-2-STATUS.md:52 | "dark tokens (DL-38) and bundled Geist" | DL-48 | Historical; add "(replaced by DL-48)". |

### 1.12 Sources of truth and agent rules

| Where | Statement | Conflicts with | Replacement |
|---|---|---|---|
| AGENTS.md:7 | "`docs/spec/README.md` decision log (DL-xx) — overrides everything below it." | `workflow-requirements.md:3`, PROMPT-2 §6 | Insert above it: "For UI, workflow and behavior: `docs/kine-system-design-handoff/` (reference HTML → bundle.css/tokens.css → behavior-and-motion.md + workflow-requirements.md → other docs → PNG). A DL that disagrees is amended through `kine-spec-change`." |
| AGENTS.md:10 | "`docs/PRD.md` — product intent" | W-IDs | "…the PRD defers to `workflow-requirements.md` for the canvas workflow." |
| AGENTS.md:15-18 | Work moves through `kine-plan-all` / `kine-build-slice` / `kine-verify-slice` and `docs/plans/slice-<N>.md` | PROMPT-2 (briefs in `agents/`, plan `docs/redesign/PLAN.final.md`) | Add: "The redesign runs from `docs/kine-system-design-handoff/PROMPT-2-canvas-and-home.md` with outputs in `docs/redesign/`." (LEDGER already records that the prompt wins.) |
| AGENTS.md (no verification rule for UI) | Gates are `pnpm verify` + `scripts/guard.sh` only | PROMPT-2 §6 | Add: "UI tasks also pass `shot.mjs` + `diff.mjs` ≤ 2 %, `lint-tokens.mjs`, `lint-motion.mjs`, one behavior test per ID." |
| docs/process/README.md:22 | Phase 3 "Studio (unit H): Home prompt box + history" | PROMPT-2 order | Point to the redesign plan. |
| `.claude/skills/kine-*`, `.claude/agents/kine-*` | Sources-of-truth order without the handoff | as AGENTS.md:7 | Same insertion (docs-sync step 3). |
| kine-system-design-handoff/AGENT-GUIDE.md:41 | "Changes logic while 'fixing' markup … Presentation only" | PROMPT-2 §2 (read-only file) | Read-only: report only. The rule fits PROMPT.md, not PROMPT-2. |
| kine-system-design-handoff/PROMPT.md:37, 90 | "Do not change data flow, IPC, stores, persisted formats or business logic." | PROMPT-2 §2 (read-only file) | Read-only: report only. PROMPT-2 supersedes it for this run. |
| `docs/behavior-and-motion.md` (untracked copy) | Duplicate of the handoff file | docs-sync rule 1 (no parallel copies) | Owner decides: delete the untracked copy (LEDGER left it untouched). |
| LEDGER.md (no issue) | — | — | Correct. |

## 2. Conflicts inside the read-only handoff (report to the owner; do not edit)

| Where | Statement | Conflicts with | Resolution by authority order |
|---|---|---|---|
| design/docs/canvas-and-nodes.md:11 | "Scene Shots sub-canvas: each scene opens its own canvas of GenerationCards" | W22, `canvas-nodes.md:28`, `canvas-full-pipeline.html` | Reference HTML + W22 win: Shots node on the root canvas. |
| design/docs/canvas-and-nodes.md:7 | "pipeline nodes are `node-width` (320px); scene and shot nodes `node-width-sm` (264px)" | `canvas-nodes.md:20-30` widths (300/340/280/360/828/440/300) | Reference HTML wins; widths come from the reference markup. |
| design/docs/canvas-and-nodes.md:3 | "Idea, Script, Scenes and sheets, Shots" | W1 (adds Film, Video editor) | W1 wins. |
| design/docs/canvas-and-nodes.md:9 vs behavior-and-motion.md C3 | "The edge from the selected node" vs `canvas-nodes.md:15` "An edge touching a selected or running node" | — | C3 (higher) wins: leaving edge (MIGRATION.md:170 already applies it). |
| design/docs/app-shell.md:6 | "settings and help pinned to the bottom" | reference sidebars | Reference wins (MIGRATION.md:195). |
| design/docs/motion-and-performance.md:11 | "editor: J K L, I O, S split" | W7 (no editor behavior in V1) | W7 wins; do not build editor keys. |

Already reported by MIGRATION.md and still open: `home-spec.html` model menu lists Kling while the shell shows "Kling: no key" (H3); `Toast.md` 6 s auto-dismiss vs B&M §6; `NavItem.md` icon vs reference; `bundle.css` lacks chip transition (M1) and low-detail no-shadow class (C7).

## 3. Home generation: existing plan vs `home-generation.md` + `home-*` screens

Existing plan = `docs/spec/16-studio.md`, DL-40…DL-46 (`docs/spec/README.md:72-78`), PLAN H.01–H.15 (`docs/spec/PLAN.md:446-460`). Variant A is chosen (LEDGER). Every difference:

| # | Topic | Existing plan (file:line) | Approved design | Action |
|---|---|---|---|---|
| 1 | Prompt after send | "Cleared on submit and never re-filled automatically" (16:60; PLAN:455 "cleared on submit") | "Prompt and references stay in the composer for the next run" (H7) | Replace with H7. |
| 2 | Placeholder | "Describe an image or video…" (16:60) | `placeholder="Describe what to generate"` (home-a-*.html) | Use the reference string. |
| 3 | Claude step name and default | "Enhance with Claude … Toggle, default on, remembered" (16:67; DL-42 README:74) | "Refine with Claude: optional" (home-generation.md:11); icon button `aria-label="Refine prompt with Claude"`, no pressed state drawn | Rename to Refine; default state **Unspecified** (owner); keep "remembered" only if owner agrees. |
| 4 | Card label for Claude step | "Enhancing prompt" / "Claude is writing the final prompt" (16:136) | "Refining prompt" / "Claude is rewriting your prompt" (home-spec.html) | Use reference copy. |
| 5 | Lifecycle order | enhancing → waiting → submitting → generating (16:118-131) | "Refining prompt, then Submitting, Waiting, Generating…" (H8) | Owner confirms display order; engine order (waiting before submitting, 04 §3) may differ from the H8 list. Flag. |
| 6 | Waiting copy | "Waiting for a <provider> slot" / "Blocked: offline" (16:137) | "Waiting for a free slot" | Use reference copy. |
| 7 | Generating copy | "Queued at <Provider>", "Rendering · 1:12", "<Provider>: <status>" (16:139-141) | "Generating" + elapsed "0:42" | Use reference; provider status passthrough is not drawn (**Unspecified** for the card; overlay only). |
| 8 | Submitting copy | badge "Submitting", detail "—" (16:138) | "Submitting" / "Sending to provider" | Add detail line. |
| 9 | Paused copy | "Paused · <reason>" (16:144) | "Paused" / "Offline. Resumes when you reconnect." (H15) | Use reference copy. |
| 10 | Unknown copy | "Needs check" (16:145; 13:96) | "Unknown" / "Submit not confirmed. Check status before retrying." + Retry (H14) | Replace. |
| 11 | Failed copy | "Failed · <one-line reason>" + Retry (16:146) | "Failed", reason line, Retry, red border (H13) | Align layout to reference. |
| 12 | Cancelled / Lost | "Cancelled / Lost · Re-run" (16:147) | Not drawn | **Unspecified**; keep engine states, no design. |
| 13 | Favorites filter | Segmented "All · Images · Videos · Favorites" (16:76; DL-45 README:77; PLAN:453) | Type filter All/Images/Videos plus a **separate Favorites toggle that combines** (H12, home-spec.html) | Replace; query takes `{type, favorites: boolean}`. |
| 14 | History header | "Title 'History', … count" (16:76) | "History" + "128 generations · saved on this computer" | Use reference copy; count reflects filtered set (H12). |
| 15 | Card contents | "status badge …; model chip; first line of the user's prompt; ☆ favorite; ⋯ menu" (16:78) | poster + badge, star on ready only (H11), duration or "Image", prompt 2 lines, "model · option", relative time | Replace; star only on ready cards; star filled uses `warning`. |
| 16 | Card menu | "Re-run · Edit & resubmit · Download · Reveal · Delete" (16:79) | None drawn; card context menu is **Unspecified** (B&M §6) | Owner decision; do not build until decided. |
| 17 | Card click | "Opens the detail overlay in studio mode" (16:80; 16 §3.4; PLAN:457 H.12) | Click/double-click **Unspecified** (B&M §6) | Owner decision. |
| 18 | Empty state | "Empty state per filter ('No favorites yet')" (16:81) | No history: "Nothing generated yet" + 3 steps + "Making a full film? New project" (H16) | Replace; per-filter empty states **Unspecified**. |
| 19 | No usable model | Empty state replaces controls: "Add a provider key to start generating" (16:70) | Model chip shows "No model"; click opens Manage providers (H1) | Replace with H1. |
| 20 | Model menu | grouped by provider, display name + hint "4–30 s · up to 4K · draft" (16:62) | grouped by provider, saved-key providers only, selected checked, hint "Video · 15 s · 1080p", **Manage providers last** (H3) | Add Manage providers row; hint format per reference. Hints come from manifests (DL-07), not from home-spec's illustrative values. |
| 21 | Type switch | Segmented Image · Video (16:61) | Same, plus "if selected model is not of that type, select the first configured model of the new type" (H1, tag A) | Add H1 rule; list as assumption A. |
| 22 | Unsupported option on model change | "drops chips the new model lacks and re-validates the rest" (16:63) | "falls back to its default and a toast says so" (H2) | Add fallback + toast. |
| 23 | Advanced options | "Params marked `advanced` go under More ▾" (16:63) | A "More options" chip exists (`aria-label="More options"`), behavior not described | Keep More; its menu contents **Unspecified**. |
| 24 | Draft chip | "Draft … chip only for native models" (16:64) | Not drawn on the composer; Seedance options listed: aspect, duration, resolution 480p/720p/1080p, audio, seed | Owner: draft as a resolution choice or a chip. |
| 25 | Variants | "`×n` chip when `variants.max > 1`" (16:65) | Image models show "Images 1 to 4" option; no ×n for video | Map to the manifest's image-count option; no video variants chip. |
| 26 | References | "Attach: paperclip button … images only, roles first_frame, last_frame, reference_image" (16:66; DL-43 README:75) | Horizontal strip above the prompt with **image, video (poster + play), audio (waveform)** tiles, tag menu First frame / Last frame / Reference / Remove, Add tile, drag-drop, counter "4 of 9 images · 1 of 3 videos · 1 of 3 audio" (H4–H6) | Replace DL-43: video and audio references; tag menu; first/last once each, moved on reuse; never in Image mode; over-limit blocked with counter in `warning-text`. Paperclip has no SCREEN-MAP key (do not use). |
| 27 | "Use as input" | Studio image reusable as input (16:66, 16:92; DL-43) | Not drawn | **Unspecified**. |
| 28 | Send key | "Button + ⌘/Ctrl+Enter" (16:68; PLAN:455) | Send key **Unspecified** (B&M §6) | Owner decision; spec answer must be confirmed. |
| 29 | Detail overlay studio mode | Full spec (16 §3.4; PLAN:457) | No reference screen | **Unspecified**; hold H.12. |
| 30 | Sidebar projects row | "Approved/total shown as a small muted counter" (16:51); "New project (+) and Import folder icons" (16:49) | Reference shows percentage or "Done", film icon; "Import project" (`aria-label`) and New project | Use reference (also MIGRATION.md:194). |
| 31 | Timing | "Built after Phase 2 (DL-46)"; "UI against fixtures only until unit H's backend exists" (DL-48, MIGRATION.md D2) | PROMPT-2: home generation is step 5 of this run, with real backend (adapters, capability metadata, lifecycle, history) | Amend DL-46 / D2. |

Consistent with the design (no change): Home is not a project, results saved on this computer (H17 ↔ DL-41, 16 §4); node-first card at send (H7 ↔ 16:82, 16:186); status coalescing ~250 ms and one card re-render (H9 ↔ 16:245, 13:176); hover muted proxy with a player cap (H10 ↔ 16:78, 13:168); content filter never auto-retried (H13 ↔ 09); unknown reconciled before retry (H14 ↔ 07); offline is a pause that resumes (H15 ↔ 09); projects in the sidebar, Home has no project grid (DL-40 ↔ home-a-*.html); audio *generation* out of scope (16:11; design generates image or video only).

## 4. Documents that are correct and need no change

- `docs/spec/05-provider-layer.md`, `06-model-manifests.md`, `07-generation-tracker.md` (line 102 card-kind ordering follows the keyframe decision, nothing else), `10-storage-media.md` (sheet folders per look match "variant"), `11-skills.md`, `12-security.md`, `14-testing.md` (shots-canvas budget at 126 follows 13:181), `15-build-release.md`.
- `docs/spec/09-offline-errors.md` except line 185; `01-architecture.md` except line 146.
- `docs/plans/slice-F.md`, `slice-S.md`, `slice-4.md` (export engine; only the entry point moves to the Film node), `slice-5.md` (voices per look match W15; only the DL-15 quote at :21), `slice-8.md` (Idea + Skip match W5), `slice-9.md`.
- `docs/process/parallel-work.md`, `question-protocol.md`, `slice-plan-template.md`.
- `docs/verification/*.md`, `docs/spikes/*.md`, `docs/research/**`: dated historical records; leave as is.
- `apps/desktop/tests/visual/README.md`, `tooling/ffmpeg/README.md`, `apps/desktop/resources/ffmpeg/README.md`, `spikes/package/README.md`, `CLAUDE.md` (imports AGENTS.md only).
- `docs/redesign/LEDGER.md`.
- PRD sections that already match: sheets one image with three views / prop angles / location wide (PRD.md:141-147 ↔ W11), lock while used (PRD.md:151, 477 ↔ W14), Verify for Seedance per look (PRD.md:152 ↔ W15), node-first rules (PRD.md:116-122 ↔ W3/W4), chaining wait (PRD.md:182 ↔ W23), batch Generate drafts / Finalize (PRD.md:185 ↔ W22), video editor v1.1 (PRD.md:224-251 ↔ W7), Idea skip (PRD.md:128 ↔ W5).

## 5. Agent guidelines already in the repo

Files: `AGENTS.md` (via `CLAUDE.md`), `docs/process/{README,parallel-work,question-protocol,review-checklists,slice-plan-template}.md`, `.claude/agents/kine-{planner,builder,reviewer,verifier,researcher}.md`, `.claude/skills/kine-{plan-all,slice-plan,build-slice,task,verify-slice,spec-change,external-facts}/SKILL.md`, `scripts/guard.sh`, `.githooks/commit-msg`. For this run, the handoff `agents/*.md` briefs and PROMPT-2 override the `kine-*` flow (LEDGER decisions log).

Rules in 10 lines (those that still apply):

1. Source order: decision log → spec → PLAN task row → PRD → repo; the higher wins and the conflict is reported (AGENTS.md:5-13). For this run the handoff order sits on top (PROMPT-2 §6).
2. One task = one Conventional Commit, build green (`pnpm verify`) and `bash scripts/guard.sh` passing; no AI attribution (`.githooks/commit-msg` enforces).
3. Spec wrong or blocking → `kine-spec-change`: propose, owner decides, update spec + DL, then code. Drift test: a reviewer reading only the spec predicts the build.
4. No invented external facts: provider/model/CLI/platform values come from the spec with a source URL or an official doc; unconfirmed = UNVERIFIED; only the researcher browses the web.
5. Model IDs, limits and params live only in manifests (`packages/core/src/providers/*/models/`); UI reads them from there (guard fails otherwise).
6. Fixed architecture: `schema` (zod) · `core` (no electron/react) · `desktop`; engine in a utilityProcess; renderer talks only via KineClient; media only via `app-media://`; keys only in the main-process vault.
7. Node-first: create and persist the node/card before its work starts; idem keys prevent duplicates.
8. Questions are classed A sourced / B ruling / C external fact / D human; D questions are batched; every answer is recorded before anyone acts on it (question-protocol.md).
9. Parallel builders only on disjoint owned files, one worktree each, one DB-schema owner per wave, integration one merge at a time with gates re-run (parallel-work.md).
10. Ideas outside the task go to PLAN.md Open items; tests and lint configs are never weakened (guard G8); "done" needs command + output evidence (verification-before-completion).

## 6. Owner questions raised by this analysis

- Q-A2-1: Keyframes (PRD.md:181, PLAN 6.01/6.05, 02:159): keep in V1, and where in the UI? The design shows none.
- Q-A2-2: Style block (DL-15): keep the data (film look in the scene panel), and where is it edited? No Style node.
- Q-A2-3: "Duplicate as new version" (W6): new script version or new project? DL-11 says no project duplicate.
- Q-A2-4: Draft then final (W25) for models without a native draft (DL-04)?
- Q-A2-5: Node `paused` state (02:148, 04:14) removed per W4?
- Q-A2-6: Refine with Claude default on or off; remembered?
- Q-A2-7: Panel crop editor (PLAN 2.09) vs W10 "never split a variant".
- Plus OPEN-1 (prop four angles) and OPEN-2 (no unapprove) from `workflow-requirements.md`, and every B&M §6 item the spec already decided (⌘Enter send 16:68, card menu 16:79, card click 16:80).
