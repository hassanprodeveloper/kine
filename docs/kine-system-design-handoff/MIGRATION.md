# Kine design-system migration

Status file for the migration of `apps/desktop` to the approved design handoff. Decision: **DL-48** (`docs/spec/README.md`). Home variant: **A**.

> **Superseded in part (2026-12-01).** This file is the audit of the first migration. Where it conflicts with `design/docs/workflow-requirements.md` or `PROMPT-2-canvas-and-home.md`, those win; the plan is `docs/redesign/PLAN.final.md`. Rows marked "Superseded" below say so.

This is the only file the migration writes inside `docs/kine-system-design-handoff/`. Everything else in the folder is read-only.

## 1. Owner decisions (2026-11-28)

| # | Question | Decision |
|---|---|---|
| D1 | DL-38 (dark only, Geist, CSS Modules) vs the handoff | DL-48 adopts the handoff and supersedes DL-38 and 13 §14 |
| D2 | Home Studio has no backend (unit H not built) | Build Home A UI against fixtures only. Live Home keeps its current data until unit H lands. H rows that need a backend are blocked |
| D3 | Reference inline literals vs the token rules | Use a token or type class when it matches exactly. Otherwise copy the literal with `kine-allow: ref <file>` and list it in §7. Poster colours live only in `fixtures/`. Traffic lights are not drawn: macOS draws them (`hiddenInset`) |

## 2. Screen mapping (audit, before migration)

| Current renderer code | Design source | Notes |
|---|---|---|
| `ui/AppFrame.tsx` (sidebar, 36px top bar, status bar) | Shell in every `reference/*.html`; `app-shell.md`; `TitleTab.md`, `Sidebar.md`, `NavItem.md`, `StatusBar.md` | Title bar becomes 44px with tabs; on project tabs the reference shows a 240px Outline panel instead of the sidebar |
| `home/HomeScreen.tsx` (project list page) | `home-a-history.html`, `home-a-empty.html` | Design Home is Studio generation (D2). Project list moves to the sidebar `Projects` section |
| `home/ProjectList.tsx` (rename, trash, create form) | Sidebar Projects rows (`k-nav` + `k-nav__meta`) | Row menu (rename, trash), inline create form, take-over prompt: **no design exists** |
| `canvas/ProjectScreen.tsx` | `canvas-app-view.html` (shell + Outline + canvas + inspector) | |
| `canvas/RootCanvas.tsx` | `canvas-app-view.html` `k-canvas`; `CanvasSurface.md`, `CanvasToolbar.md`, `ZoomControl.md`, `Minimap.md` | Toolbar, zoom control, minimap don't exist yet |
| `canvas/SceneCanvas.tsx` (separate scene shots canvas) | `k-node--shots` on the root canvas (`canvas-full-pipeline.html`) | **Conflict:** the reference puts Shots nodes on the root canvas. `canvas-and-nodes.md` describes a per-scene sub-canvas. Superseded by W22: Shots nodes move to the root canvas (redesign plan). |
| `nodes/ScriptNode.tsx` + `script/ScriptEditor.tsx` | `k-node--script` | Editor and paste mode: no design for the editing state |
| `nodes/ScenesNode.tsx` | `k-node--scenes` + `k-srow` | Superseded: per-scene approval is required (W19). |
| `nodes/SheetNode.tsx`, `sheets/LookList.tsx`, `sheets/IdentityBadge.tsx` | `k-node--sheet`, `k-mini`, `k-well` | |
| `sheets/SheetGenerateDialog.tsx`, `sheets/SubjectFieldsForm.tsx` | R7 "Generate with AI" side panel (text only in `canvas-nodes.md`) | **No reference HTML** for the panel |
| `sheets/LockDialog.tsx`, `sheets/Dialog.tsx` | `k-dialog` + `k-scrim` (`Dialog.md`, `scene-approve-confirm.html`) | |
| `nodes/StyleNode.tsx` | none | Not in the approved workflow (W1); remove. The design has "Film look" inside the scene panel. |
| `nodes/ShotsNode.tsx`, `nodes/ShotCardNode.tsx`, `cards/GenerationCard.tsx` | `k-vcard`, `k-vstrip` (`canvas-node-spec.html`); `GenerationCard.md` | |
| `cards/player-pool.ts` | H10 / video cap | Behavior kept |
| `overlay/Overlay.tsx` | C12 detail overlay; `Inspector.md`, `TakeStrip.md` | **No reference HTML** for the overlay layout |
| `onboarding/*` (6 wizard steps, `BytePlusAssetLibrary`) | none | **No design exists** |
| `ui/Button`, `IconButton`, `Input`, `TextArea`, `Badge`, `EmptyState`, `NavRow`, `SectionHeader`, `Panel`, `Tooltip` | `k-btn`, `k-iconbtn`, `k-input`, `k-input--area`, `k-badge`, `k-empty`, `k-nav`, `k-overline`, none, `k-tooltip` | `Panel` has no design counterpart |
| `ui/Gallery.tsx` (test-only `#ui-gallery`) | none | Test fixture; superseded by `?fixture=` |
| Settings, Providers page, Skills page | Sidebar destinations only | **No design exists** for the pages |

## 3. Violations found (audit, before migration)

Command: `node docs/kine-system-design-handoff/scripts/lint-tokens.mjs apps/desktop/src/renderer` → **35 violations** (19 hex colours in the old `styles/tokens.css`, 10 font families, 5 shadows, 1 font size).
Command: `node docs/kine-system-design-handoff/scripts/lint-motion.mjs apps/desktop/src/renderer` → **1 violation** (`@keyframes pulse`, 1.6 s infinite, `cards/GenerationCard.module.css:71`).

| Kind | Found |
|---|---|
| Competing styling | 31 CSS Modules files over the old DL-38 token set (`styles/tokens.css`, `styles/base.css`); React Flow default theme `@xyflow/react/dist/style.css` (RootCanvas, SceneCanvas) |
| Fonts | `@fontsource-variable/geist` (Geist) instead of Inter and JetBrains Mono; mono is a system stack |
| Icons | `lucide-react` everywhere, but `strokeWidth` 1.5 (`ui/icon.ts` + inline) instead of 1.75. Icons outside the SCREEN-MAP table: `Clapperboard`, `Pencil`, `Palette`, `Users`, `Terminal`, `ShieldCheck`, `Save`, `RotateCcw`, `Network`, `LockOpen`, `Inbox`, `House`, `ArrowLeft`, `ArrowDown`, `FolderOpen`, `Loader` (map says `Loader2`) |
| Animation | One custom keyframe (`pulse`). No animation libraries. No transitions |
| Theme | Dark only (`color-scheme: dark`), no `data-theme` |
| Window | 1280×800, no minimum, no `titleBarStyle`, bounds not remembered |

## 4. Behavior status (audit, before migration)

✓ correct · ✗ wrong · – missing · ⛔ blocked (needs a backend or data-flow change, §6)

| ID | Status | Note |
|---|---|---|
| M1 | – | No hover transitions |
| M2 | ✗ | `pulse` 1.6 s |
| M3 | ✗ | `pulse` not allowed |
| M4 | ✓ | No node animation, no node shadows |
| M5 | – | `bundle.css` not imported |
| M6 | ✓ | No animation libraries |
| M7 | – | |
| M8 | ✓ | No panel animation found |
| H1–H17 | – / ⛔ | No Home generation UI. Backend missing (D2) |
| C1 | ✗ | React Flow default zoom range; no zoom value control |
| C2 | – | |
| C3 | ✗ | Old selection style |
| C4 | – | No marquee |
| C5 | ✓ (engine) | Node-first in engine; UI to re-check |
| C6 | ✓ (partial) | Retry exists on cards |
| C7 | – | No level of detail |
| C8 | – | No outline |
| C9 | – | No minimap |
| C10 | – | |
| C11 | ✓ (partial) | "Blocked by the previous shot" text; no lock icon |
| C12 | ✓ | Card opens overlay (layout unspecified) |
| C13 | ✓ (engine) | |
| R1–R7 | – / ⛔ | No scene panel; per-scene approval, Edit with Claude and variant flows don't exist in the engine |
| G1 | ✗ | `sheets/Dialog.tsx` closes on Esc; no focus trap or focus return |
| G2 | – | No menus |
| G3 | ✓ | No toasts |
| G4 | – | No banner slot |
| G5 | ✗ | 1px accent outline |
| G6 | – | No tabs |
| G7 | – | Dark only |
| G8 | – | No minimum, bounds not remembered |
| G9 | ✓ (partial) | Engine messages; not audited per string |
| G10 | ✓ | |

## 5. Slice plan

Each slice ends with fixture diffs (`shot.mjs` + `diff.mjs`, threshold 2), both lints clean, and `tests/behavior/<ID>-*.spec.ts` passing.

| Slice | Content | Files expected to change |
|---|---|---|
| 0 Foundations | Import `tokens.css` + `bundle.css` once; old tokens become aliases of design tokens (no literals); Inter + JetBrains Mono; drop Geist; `data-theme` theme switch (OS default, stored override); fixture route `?fixture=`; behavior harness `tests/behavior/` (Playwright on the renderer dev server); React Flow `base.css` instead of `style.css`; remove `pulse` | `renderer/main.tsx`, `renderer/styles/*`, `renderer/theme.ts`, `renderer/fixtures/*`, `renderer/App.tsx`, `apps/desktop/package.json`, `apps/desktop/tests/behavior/*`, `apps/desktop/playwright.behavior.config.ts`, `electron.vite.config.ts` (fixture dev server), `cards/GenerationCard.module.css`, canvas files (css import) |
| 1 Shell | 44px title bar (drag region, `k-tab`, Home tab not closable), 280px sidebar (`k-sidebar`, `k-nav`), 28px status bar (`k-statusbar`), banner slot, window min 1100×700 + remembered bounds, `hiddenInset`; G1, G4, G5, G6, G8 | `ui/AppFrame.*`, new `shell/*`, `home/HomeScreen.tsx`, `canvas/ProjectScreen.tsx`, `main/index.ts` (+ window-state file) |
| 2 Home A | Composer, refs strip, model menu, option chips, history grid, filters, favorites, card states, empty state, as fixture-backed components (D2) | new `home/studio/*`, fixtures |
| 3 Canvas | Surface, toolbar, minimap, zoom, node types, handles, edges, video cards, LOD | `canvas/*`, `nodes/*`, `cards/*` |
| 4 Scene review | Right panel, dialogs | blocked in part (§6) |
| 5 Everything else | Onboarding, dialogs, overlay | mostly unspecified (§7) |
| 6 Polish | Light theme diffs, accessibility, motion audit, perf | |

## 6. Blocked by missing backend or data-flow changes

Superseded by PROMPT-2: data-model, IPC and logic changes happen in planned tasks with a tested migration. The first migration was built under the older rule, so these rows were built as UI only (fixture), or not at all:

- **H1–H17** (Home Studio): no `studio.*` commands, queries or events (unit H, PLAN Phase 3). UI is built against fixtures (D2).
- **R1–R7**: the engine has list-level approval (`scenes.approve`), not per-scene approval. It has no scene-scoped Edit with Claude, no "Generate videos" that creates a Shots node from a scene, and no variant "Upload sheet" path.
- **Shots on the root canvas** (`k-node--shots`, Film node, Video editor node, Idea node): the app has a per-scene shots canvas and no Film or Idea node types.
- **Outline tree (C8)** and **minimap (C9)** can be built from the existing store (presentation only).

## 7. Unspecified (stop items)

From `behavior-and-motion.md` §6, not chosen; existing behavior unchanged:

- Composer send key (Enter or ⌘Enter, Shift+Enter newline).
- Wheel scroll and drag-to-reorder on the references strip.
- Click or double-click on a history card; card context menu.
- Toast duration, tooltip show delay, exact menu fade duration. Conflict: `components/Toast.md` says "Auto-dismiss after 6 seconds"; `behavior-and-motion.md` (higher authority) lists it as unspecified.
- History pagination and virtualization thresholds.
- Search inside the model menu.
- Undo for favorite and remove-reference.
- Any open animation on dialogs, panels or the model menu beyond fade.

Found during the audit:

- Icons in the references with no SCREEN-MAP key: paperclip, scissors, map-pin, package (box), shield-check, minus, mouse-pointer (select tool), hand (hand tool), square-plus (add node), corners/fit (fit view). Canvas and scene panel items that need them stop on this.
- Screens with no design: onboarding wizard (6 steps, BytePlus asset library); Settings, Providers and Skills pages; project row menu (rename, trash, export, locate); new-project name entry; project take-over prompt; Style node; script editing state; sheet "Generate with AI" side panel; detail overlay layout; loading states ("Loading projects"); project load error state.
- Theme override UI: G7 requires a stored override but no control exists in the design. The mechanism is built; no UI.
- Window traffic-light cell on Windows (caption buttons on the right): no reference.
- The project tab reference (`canvas-app-view.html`) replaces the 280px sidebar with a 240px Outline/Assets panel and a 240px title cell. `app-shell.md` says project tabs use the full sidebar. The reference wins; the Assets tab content is unspecified.

Found while building the shell:

- Sidebar search: no behavior is specified (filter projects? global search?). The field is rendered and inert.
- Sidebar Skills and Providers destinations: no pages exist in the design or the app. They are rendered with no action.
- Sidebar "Import project": the engine has no import command (blocked, not unspecified). Rendered disabled.
- Sidebar Projects header chevron: collapse behavior is unspecified. Static.
- Project tab "Share" button (`canvas-app-view.html`): no share feature exists. Not rendered.
- Several open projects at once, and switching to Home without closing the project: the app opens one project at a time (store `ui.projectId`). The Home tab and a project tab's close both leave the project (existing behavior). Multi-project tabs need a store change.
- Status bar copy for a provider key that is not valid (invalid, quota, untested): only "<Provider>: no key" exists in the reference. Such items show the name with a warning dot and no reason.
- Status bar "free disk space" and "generations running": the store has no such data. Not shown.
- Banner copy for provider paused, Claude Code signed out and disk full: none in the design. The slot exists (G4), but live sources are not wired; connectivity is `null` in the app snapshot until PLAN slice 3.
- The old status-bar text "Loading projects" / "N projects" is gone: the design status bar has no such item.
- Windows and Linux title-bar chrome (caption buttons on the right): no reference.
- Menu and tooltip fade: allowed by M3, but `bundle.css` has no fade, and §6 leaves the duration unspecified. Not implemented.

Found while building Home A, the scene panel, the primitives and the canvas components:

- Menu placement, outside-click close and initial focus are not specified. The menus open under their trigger, close on Esc, on a selection or on clicking the trigger again, and open with focus on the checked item.
- Model chip with no configured model: the dot state is not specified (none drawn). "1 generation" singular is not specified.
- Approve dialog initial focus: not specified. Focus goes to Cancel, the first button and the safe action.
- Scene panel Send, Undo, Close and Generate videos: no engine (§6). Inert in fixtures.
- The R6 reason sits under the button row in the reference rather than beside it. The test checks that it sits directly below and is linked with `aria-describedby`.
- Tooltip placement and show/hide: `k-tooltip` only draws the tooltip. The existing placement logic is kept (no delay, no fade).
- TextArea size: `k-input--area` has one 72px height, so `size="lg"` (script paste and edit, sheet prompt) now renders 72px.
- SectionHeader with actions: no `k-*` class lays it out. It uses a plain flex wrapper.
- EmptyState: `k-empty` does not fill its container, so the old full-height centering is gone.
- Dialog sizing: the old 90vh max-height with scrolling is gone. A tall body may overflow.
- Sheet generate dialog: the real-person notice lost its warning colour (no warning text class for dialogs). `k-sel` and `k-check` are used on native controls in ways the reference does not show.
- Unmapped icons in rendered output (nothing drawn): map-pin (location sheets), package (prop sheets), shield-check ("Verified for Seedance"), paperclip (Film node), scissors (Video editor node).

Found while wiring the live canvas, nodes and cards:

- Edges: the engine stores none. They are derived from the pipeline in `canvas-nodes.md` (Idea → Script → Scenes and each Sheet; newest Scenes → each Shots). The Style node is removed (W1).
- C3 conflict: `canvas-nodes.md` says an edge touching a selected node is active; `behavior-and-motion.md` (higher) says leaving. Leaving is built.
- C4 marquee: drag on empty canvas now selects, and Space held pans. `bundle.css` has no React Flow selection style, so the marquee uses React Flow's default dotted box, not dashed `brand-mark`.
- Ports: the visible `k-handle` is drawn by the node frame on the 22 px header line. React Flow handles are invisible anchors.
- Initial `fitView` runs once on mount, so a node created later (e.g. a new sheet) can sit under the title bar until the next fit. This is existing behavior.
- Script node: the paste/edit editor, version picker (`k-seg`), lock note and busy states have no design (kept, restyled). The Duplicate-as-new-version and Open buttons and the counts chips: required by W6; built in the redesign.
- Scenes node: per-scene approval (W19); the row status shows "Has shots" / "No shots"; the button reads Generate videos (W20). Move down and Edit scene are text buttons (arrow-down and pencil have no key). Rows show S01 numbering.
- Sheet node: the fields form sits above the image. The add-variant menu (Generate with AI / Upload): required by W12-W13; built in the redesign. The first-migration live flow is a name field plus the dashed chip. "Generate" now reads "Generate with AI". Identity Pending, Registering and Failed have no design. lock-open (Unlock) has no key.
- Shot cards: the badge words follow the design (Submitting, Unknown, Not generated, Generating, Downloading, Failed, Paused, Ready, Waiting); Cancelled and Lost keep the app words. The reference draws Ready grey, but `StatusBadge.md` says green (green used). The reference uses info for Unknown, `states-and-feedback.md` says alert (info used). Elapsed time keeps `00:42`. Reference avatars and quality label: required (W2, W24). The shot editor under each card has no design. The root Shots node uses the default width, not 828 px (the per-scene canvas stays).
- Toolbar (`canvas-app-view.html`): the last button is labelled Redo with a refresh glyph and there is no Undo. Zoom step size, outline landing position and minimap clamping are unspecified. Inspector buttons and the Assets/List switches are inert.

Performance (`pnpm e2e:perf`, 500-node seed; budgets are warnings in 13 §10):

| Metric | Before (c549a5e, min zoom 0.5) | Now (min zoom 0.1, C1) |
|---|---|---|
| Open | 920 ms | 627–882 ms |
| Pan rAF p95 | 18.6 ms | 34.8–35.0 ms |
| Zoom rAF p95 | 18.6 ms | 49.9–66.7 ms |
| Renders per update | 1 | 1 |

The cost comes from C1's 10 % floor: the first fit (zoom ≈ 0.18) shows every node. With min zoom set back to 0.5, zoom p95 measured 18.4 ms. Cards and nodes render as flat blocks below 40 % (C7); this brought zoom down from 183 ms and pan from 52 ms. Zoom spikes are the 40 % crossing, which re-mounts 378 shot editors. Open item: pan still repaints. Making the React Flow viewport its own compositor layer did not help (tried and reverted).

Conflicts in the handoff tooling (reported, not edited):

- `scripts/lint-tokens.mjs`: `font-family\s*:\s*(?!var\()` and `box-shadow\s*:\s*(?!none|var\()` backtrack over the space, so `font-family: var(--font-mono)` and `box-shadow: none` are false positives. App CSS writes these declarations without the space after the colon.
- `components/NavItem.md` says project rows use the folder icon and show approved/total; the reference shows the film icon and a percentage or "Done". The reference wins.
- `components/Sidebar.md` lists settings and help pinned to the bottom; the reference sidebars don't show them. The reference wins.
- `components/TitleTab.md` says the project-tab close is an IconButton; the reference draws a bare 13px x. It is built as the bare glyph with `role="button"`, `tabIndex`, `aria-label` and Enter/Space handling, to keep the reference footprint.

- `behavior-and-motion.md` M1 says chip hover is a 120 ms ease-out transition, but `bundle.css` gives `.k-chip` no transition. Fixing it would mean overriding `bundle.css`, so it is not done. `tests/behavior/M1-hover-transition.spec.ts` marks the chip case `test.fail` with this reason; the `k-btn` case passes.
- C11 ("chained shot card shows a lock") vs the references: `canvas-full-pipeline.html` and `canvas-node-spec.html` draw no lock on a chained card. They show a clock "Waiting" badge and a link glyph between cards. Decided by W23: waiting badge with a lock (the Lock icon key exists in SCREEN-MAP).
- C7 asks for "no shadow" below 40% zoom, but `bundle.css` has no low-detail node class. Removing `--shadow-node` would need an inline override of `.k-node`, so the shadow stays.
- `scene-approve-confirm.html` sets `width:460px` inline on `.k-dialog` (the class says 440). This is copied as the reference's own inline style through the shared Dialog's `width` prop.
- Guard G10 (no colour literal in the renderer outside `fixtures/`) has no escape hatch. The poster shade `rgba(0,0,0,.28)` from the references is therefore fixture data and reaches components as a prop or `var(--poster-shade)`.
- `home-spec.html`'s model menu lists Kling, while the shell status says "Kling: no key". The two references disagree about H3 ("only providers with a saved key").
- `README.md` (handoff) says to run `shot.mjs` per screen. The reference HTML links `ds/kine/*.css`, but the files sit at `ds/*`, so the reference HTML does not render standalone. Region rectangles were measured with the styles routed in.

Reference literals copied under D3 (`kine-allow: ref <file>`):

- `shell/TitleBar.tsx`: app name `font: 600 14px/20px var(--font-sans)` (home-a-history.html; no type class is 600 at 14/20).
- `home/studio/GenCard.tsx` and `canvas/design/VideoCard.tsx`: elapsed time and percent `font: 500 13px/16px var(--font-mono)`.
- `home/studio/HowItWorks.tsx`: step titles `font: 600 14px/20px`.
- `scenes/design/ScenePanel.tsx`: asset names `500 13px/18px`; summary `400 13px/19px`; request bubble and reply card `borderRadius: 12` (no 12px radius token).
- `fixtures/CanvasNodeSpec.tsx`: spec-sheet text `600 12px/16px`, `400 11px/15px`, `400 11px/14px`, `400 13px/22px`, `fontSize: 12`.
- `cards/GenerationCard.tsx` (`POSTER_MONO`): `500 13px/16px var(--font-mono)` (canvas-node-spec.html).
- Fixture data (`fixtures/home-a-data.ts`, `fixtures/canvas-data.ts`): placeholder poster colours and the poster shade.
- `canvas/design/Inspector.tsx`: take label `font: 500 10px/14px var(--font-mono)` (canvas-app-view.html; no type class).
- `fixtures/CanvasAppView.tsx`: Canvas/List switch frame `border-radius: 11px` (canvas-app-view.html; no radius token is 11).
- `fixtures/canvas-app-view-data.ts`: take placeholder colours `#3d3b30`, `#33404a` (canvas-app-view.html).

Found while building the canvas app view (`?fixture=canvas-app-view`):

- Glyphs with no SCREEN-MAP key, rendered as no icon: mouse-pointer (Select), hand (Hand), square-plus (Add node), corners (Fit to screen), minus (Zoom out), paperclip (Film outline row), scissors (Video editor outline row).
- Toolbar tooltips and shortcut `k-kbd` (C2, CanvasToolbar.md): the reference shows no tooltip, so none is rendered. C2 key bindings not built.
- The toolbar's last button is labelled "Redo" but draws the refresh glyph; undo is absent although CanvasToolbar.md says "undo/redo". Copied as drawn.
- Zoom in/out step size: unspecified. Only the reset to 100% (C1) is wired in the fixture.
- Outline row click (C8): where the panned-to node lands in the viewport is unspecified. The fixture records the request (`data-pan-to`) and selects the node.
- Outline chevrons (expand/collapse of sheets and scenes): no behavior specified. Static.
- Outline/Assets switch and the canvas Canvas/List switch: no behavior or content for Assets and List. Rendered inert.
- Inspector buttons (Re-roll, Compare, Approve take, Finalize): no behavior in this reference. Rendered inert.
- Minimap drag clamping at the canvas edges: unspecified. Not clamped.

## 8. Progress

| Slice | Status | Evidence |
|---|---|---|
| 0 | done | Commits 05c247c…f7c6575. `pnpm test` 286 pass; e2e `ui.spec`, `smoke.spec` pass; token lint clean (was 35); motion lint clean (was 1) |
| 1 | done | Shell regions vs `home-a-empty.png`: title 0.83 %, sidebar 0.21 %, status 0.13 % (`tests/visual/regions.sh`). G4–G8 pass |
| 2 | fixture UI done (D2) | `home-a-history` 0.27 %, `home-a-empty` 0.29 %. H1, H3, H5, H6, H11–H16 (fixture parts), G2, M7 pass; M1 chip expected-fail (bundle) |
| 3 | done (fixtures + live restyle) | `canvas-full-pipeline` 0.14 %, `canvas-node-spec` 0.47 %, `canvas-app-view` 0.40 %. C1, C3, C4, C7 (live), C8, C9 (fixture), M4 pass. C2, C10 not built; C5, C6, C13 engine-side; C11 conflict; perf open (above) |
| 4 | fixture UI done | Regions (panel / title / status / dialog): review 0.35/0.93/0.12; confirm 0.09/0.56/0.00/0.71; approved 0.26/0.93/0.12. R2, R3, R4, R6, G1, M8 pass; R1, R5, R7 blocked |
| 5 | partial | `ui/*` primitives and dialogs on `k-*`; G1, M7 pass. Onboarding, overlay, settings, Providers and Skills pages have no design (unchanged CSS Modules over the legacy aliases) |
| 6 | partial | Light theme renders from tokens (no light reference PNG to diff); accessibility G1, G5 pass; motion lint clean; perf open. `styles/legacy-aliases.css` stays while unmigrated modules read it |
