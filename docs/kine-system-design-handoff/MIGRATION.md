# Kine design-system migration

Status file for the migration of `apps/desktop` to the approved design handoff. Decision: **DL-48** (`docs/spec/README.md`). Home variant: **A**.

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
| `canvas/SceneCanvas.tsx` (separate scene shots canvas) | `k-node--shots` on the root canvas (`canvas-full-pipeline.html`) | **Conflict:** the reference puts Shots nodes on the root canvas. `canvas-and-nodes.md` describes a per-scene sub-canvas. The app uses the sub-canvas. Moving it is a data-flow change: not done (§6) |
| `nodes/ScriptNode.tsx` + `script/ScriptEditor.tsx` | `k-node--script` | Editor and paste mode: no design for the editing state |
| `nodes/ScenesNode.tsx` | `k-node--scenes` + `k-srow` | App approves the **list**; design approves **each scene** (R3). See §6 |
| `nodes/SheetNode.tsx`, `sheets/LookList.tsx`, `sheets/IdentityBadge.tsx` | `k-node--sheet`, `k-mini`, `k-well` | |
| `sheets/SheetGenerateDialog.tsx`, `sheets/SubjectFieldsForm.tsx` | R7 "Generate with AI" side panel (text only in `canvas-nodes.md`) | **No reference HTML** for the panel |
| `sheets/LockDialog.tsx`, `sheets/Dialog.tsx` | `k-dialog` + `k-scrim` (`Dialog.md`, `scene-approve-confirm.html`) | |
| `nodes/StyleNode.tsx` | none | **No design exists** (the design has "Film look" inside the scene panel, no Style node) |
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

The prompt forbids changing IPC, stores, persisted formats and business logic. These rows need that, so they are built as UI only (fixture), or not at all:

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

Conflicts in the handoff tooling (reported, not edited):

- `scripts/lint-tokens.mjs`: `font-family\s*:\s*(?!var\()` and `box-shadow\s*:\s*(?!none|var\()` backtrack over the space, so `font-family: var(--font-mono)` and `box-shadow: none` are false positives. App CSS writes these declarations without the space after the colon.
- `components/NavItem.md` says project rows use the folder icon and show approved/total; the reference shows the film icon and a percentage or "Done". The reference wins.
- `components/Sidebar.md` lists settings and help pinned to the bottom; the reference sidebars don't show them. The reference wins.
- `components/TitleTab.md` says the project-tab close is an IconButton; the reference draws a bare 13px x. It is built as the bare glyph with `role="button"`, `tabIndex`, `aria-label` and Enter/Space handling, to keep the reference footprint.

Reference literals copied under D3 (`kine-allow: ref <file>`):

- `shell/TitleBar.tsx`: app name `font: 600 14px/20px var(--font-sans)` (home-a-history.html; no type class is 600 at 14/20).

## 8. Progress

| Slice | Status | Evidence |
|---|---|---|
| 0 | done | Commits 05c247c…f7c6575. `pnpm test` 286 pass; e2e `ui.spec`, `smoke.spec` pass; token lint clean (was 35); motion lint clean (was 1) |
| 1 | in progress | Shell regions vs `home-a-empty.png`: title 0.83 %, sidebar 0.21 %, status 0.13 % (`tests/visual/regions.sh`). Behavior G4, G5, G6, G7 pass. G8 window in progress |
| 2 | not started | |
| 3 | not started | |
| 4 | not started | |
| 5 | not started | |
| 6 | not started | |
