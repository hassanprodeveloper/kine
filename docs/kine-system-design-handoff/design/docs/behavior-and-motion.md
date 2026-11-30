# Behavior and motion

Matching the feel means matching what moves, how fast, and what each interaction does. This file is the checklist. Every row is a requirement with an ID. The agent writes one automated interaction test per ID.

Source tags: **S** stated in the design docs, **D** read from the approved artboard, **A** a designer assumption that the product owner has not confirmed. Build S and D as written. Build A as written and list it in the report so the owner can confirm. Anything not in this file is **Unspecified**: stop and ask, do not invent.

## 1. Motion

| ID | Rule | Src |
| --- | --- | --- |
| M1 | Hover, press and switch changes: 120 ms, `ease-out`. Color and background only. | S |
| M2 | Nothing animates longer than 200 ms except indeterminate progress. | S |
| M3 | Allowed: color and background transitions, switch thumb translate, menu and tooltip fade-in (use 120 ms ease-out), indeterminate progress (`k-slide`, 1.2 s ease-in-out, infinite), loader rotation (`k-spin`, 1 s linear, infinite). Both keyframes are already in `bundle.css`. | S |
| M4 | Not allowed: animating node position or size, parallax, bounce or spring easing, anything running while the canvas pans, per-node drop shadows during pan. | S |
| M5 | `prefers-reduced-motion: reduce` removes all animation and transition. Already handled by `bundle.css`; do not override it. | S |
| M6 | No animation libraries (framer-motion, react-spring, gsap, motion). CSS only. | D |
| M7 | Hover raises a border from `border` to `border-strong` and a surface to `surface-hover`. No scale, lift or glow. | S |
| M8 | Page and panel changes are instant: no slide-in for the scene panel, sidebar, dialogs or inspector. Only the menu and tooltip fade. | A |

## 2. Home: generate

| ID | Trigger | Result | Src |
| --- | --- | --- | --- |
| H1 | Choose Image or Video | Model list is filtered to that type. If the selected model is not of that type, select the first configured model of the new type. If none is configured, show the model chip as "No model" and open Manage providers on click. | A |
| H2 | Choose a model | Option chips (A) or rows (B) are replaced by that model's options. A value the new model does not support falls back to its default and a toast says so. | S |
| H3 | Open the model menu | Grouped by provider, only providers with a saved key, only the selected type, selected item checked, Manage providers last. | S |
| H4 | Add reference | Opens the file picker. Drag and drop onto the strip also adds. Counter shows model limits. Adding beyond a limit is blocked with the counter in `warning-text`. | S |
| H5 | Click a reference tile tag | Tag menu: First frame, Last frame, Reference, Remove. First and Last appear only if the model supports them, and each may be used once (choosing it again moves the tag). Never shown in Image mode. | S |
| H6 | Remove (x) on a tile | Removes it immediately. | D |
| H7 | Press send | A history card appears at once at the top, before anything is sent. Prompt and references stay in the composer for the next run. | S |
| H8 | Card lifecycle | Refining prompt (only when Refine with Claude is on), then Submitting, Waiting, Generating (elapsed time), Downloading (percent), Ready. Exits: Failed, Paused, Unknown. The card updates in place; it does not move or re-mount. | S |
| H9 | Status updates | Coalesced to about every 250 ms. Only the affected card re-renders. | S |
| H10 | Ready card hover (video) | Plays a muted proxy; a cap on simultaneous players. Leaving stops it. | S |
| H11 | Star on a ready card | Toggles favorite, `aria-pressed` reflects it, the filled star uses `warning`. | S |
| H12 | Filter | All, Images, Videos set the type. Favorites is a separate toggle that combines with the type. The count text reflects the filtered set. | S |
| H13 | Failed card | Red border, one-line reason, Retry. Content filter failures are never auto-retried. | S |
| H14 | Unknown card | Shows "Submit not confirmed". Retry first checks status; never resubmit blindly. | S |
| H15 | Paused card | Offline is a pause, not an error. Resumes automatically when back online. | S |
| H16 | No history | Empty "how it works" state with New project button replaces the grid. First submit swaps it for the grid. | S |
| H17 | Home is not a project | Results are saved to History on this computer, not to any project. | S |

## 3. Canvas

| ID | Trigger | Result | Src |
| --- | --- | --- | --- |
| C1 | Pan and zoom | Transforms only. Zoom 10% to 400%. Click the zoom value to reset to 100%. | S |
| C2 | Keys | ⌘K Command, V select, H hand, N add node, ⇧1 fit, Space held to pan. On Windows, Ctrl replaces ⌘. Shown in tooltips and menus with Kbd. | S |
| C3 | Select node | 2px `brand-mark` outline, no fill change. The edge leaving the selected node turns `brand-mark`. | S |
| C4 | Drag on empty canvas with select tool | Dashed `brand-mark` marquee multi-select. | S |
| C5 | Continue on a node | Creates the next node in the preparing state, saved before any work starts. A second press focuses the existing node. | S |
| C6 | Failed or interrupted node | Keeps its place, shows Retry. | S |
| C7 | Zoom below 40% | Nodes render as flat blocks: header only (icon, title, badge), no video, thumbnails or shadow. | S |
| C8 | Click an outline row | Pans the canvas to that node. | S |
| C9 | Drag in the minimap | Pans the viewport. Minimap hidden below 1100 px window width. | S |
| C10 | Keyboard | Nodes are focusable. Enter opens. Delete removes after a confirmation dialog. Arrow keys move focus between connected nodes. | S |
| C11 | Chained shot card | Shows a lock until the previous shot is approved. | S |
| C12 | Click a video card | Opens the detail overlay (preview, inspector, take strip). | S |
| C13 | Generation buttons | Nothing generates until the user presses a Generate button on a card or Generate drafts. Creating a node, opening a panel or approving a scene never starts generation. | S |

## 4. Sheets and scenes

| ID | Trigger | Result | Src |
| --- | --- | --- | --- |
| R1 | Click a row in the Scenes node | Opens the 420 px right panel with that scene. | S |
| R2 | Edit with Claude (before approval) | Request and Claude's reply stay in the panel, changed fields show as chips, Undo is available. | S |
| R3 | Approve scene | Opens the confirmation dialog stating approval cannot be undone. Confirm approves; cancel changes nothing. | S |
| R4 | After approval | Edit section is replaced by a lock note. Generate videos unlocks. | S |
| R5 | Generate videos | Creates the Shots node only. No video is generated until a card's Generate button is pressed. | S |
| R6 | Before approval | Generate videos is locked and the reason is shown beside it. | S |
| R7 | Add variant | Two paths: Generate with AI (name, description, any number of references, skills, model; Claude writes the prompt, editable before Generate sheet) or Upload from the computer. One image per variant. | S |

## 5. Global

| ID | Rule | Src |
| --- | --- | --- |
| G1 | Dialogs trap focus, close on Esc, return focus to the opener. | S |
| G2 | Menus open on click, support arrow keys, Enter selects, Esc closes. | S |
| G3 | Toasts confirm results only; never carry an error that needs a decision. | S |
| G4 | One app-wide Banner at a time under the title bar; the most severe wins. | S |
| G5 | Focus ring is 2px `focus-ring`, 2px offset, on every focusable element. | S |
| G6 | Home tab cannot be closed; every project is a closable tab. | S |
| G7 | Theme defaults to the OS setting; the user's override is stored. | S |
| G8 | Window minimum 1100 by 700; size and position are remembered. | S |
| G9 | Failure copy names the provider and the reason, then the next step. | S |
| G10 | Tooltips never carry information that appears nowhere else. | S |

## 5b. Setup, Providers and Skills

The behavior IDs O1 to O8 are in `onboarding-setup.md`. PV1 to PV7 and SK1 to SK5 are in `providers-and-skills.md`. They follow the same source tags and the same rule: build S and D rows as written, build A rows as written and list them in the report, and treat what those files list as Unspecified as off limits. Motion rules M1 to M8 apply to those screens too: step changes in setup are instant.

## 6. Unspecified: stop and ask the owner

The design does not define these. Do not pick a behavior.

- Composer keyboard: whether Enter or ⌘Enter sends, and whether Shift+Enter inserts a newline.
- Whether the references strip scrolls with the mouse wheel, and any drag-to-reorder.
- Click or double-click on a history card (detail view, preview, or open folder), and any card context menu.
- Toast duration, tooltip show delay, and exact menu fade duration.
- History grid pagination or virtualization thresholds.
- Search inside the model menu.
- Undo for favorite and remove-reference actions.
- Any animation on opening dialogs, panels or the model menu beyond fade.
