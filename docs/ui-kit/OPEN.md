# UI kit open questions

## 1. Questions (defaults apply until the owner rules)

| ID | Question | Default |
|---|---|---|
| Q-P0-1 | Vanilla CSS or Tailwind starter? | Vanilla CSS: the repo has no Tailwind, and the token lint already polices CSS. |
| Q-P0-2 | Kit Toast is marked UNSTABLE upstream. | Keep Kine `R/ui/Toast.tsx` logic, restyled on kit tokens (U1-T04); revisit at U10. |
| F1 | Cursor on controls (audit 21/38): kit default or `pointer`? | Kit default (arrow on buttons, tabs, rows), the native desktop convention; `pointer` only on real links. Amends the "Handoff wins" ruling (U0-T01). |
| F2 | App-wide `user-select` (DUX-O2). | `none` on chrome (controls, labels, headings, nav, toolbars); content, fields, logs, script and prompts selectable (U9-T05). |
| F3 | ⌘, / Ctrl+, opens Settings (DUX-O8). | Yes (U9-T02). |
| F4 | Initial focus (DUX-O1). | Home: composer prompt. Film: the canvas. Setup: the step's primary action (U2-T04, U9-T03). |
| F5 | Loading threshold (DUX-O5). | No spinner or skeleton for waits under 200 ms (U9-T04). |
| F6 | Home scroll restore (DUX-O4). | Yes, Home keeps its scroll after a film closes (U3-T03). |
| F7 | Player keys. | Space play/pause, ←/→ one frame when paused, J/K/L shuttle, M mute, F fullscreen, active only while the player has focus (U8-T01). |
| F8 | Template tray icon on macOS (DUX-O9). | Yes (U9-T06). |
| F9 | Density: kit sizes or handoff sizes? | Kit component sizes and padding, Kine type scale through tokens; screen layout widths stay the handoff's. |
| F10 | Crash reporting (DUX-O6), text-size test (DUX-O7). | Out of this plan; stay Open in 17. |

## 2. Assumptions

| ID | Assumption |
|---|---|
| A-P0-1 | `react-aria-components` **1.23.0**, Apache-2.0, peer `react ^16.8 \|\| ^17 \|\| ^18 \|\| ^19.0.0-rc.1`, so React 19.3.1 is in range (https://registry.npmjs.org/react-aria-components/latest, checked 2026-12-05). |
| A-P0-2 | The Vanilla CSS starter is `starters/docs/src/` in https://github.com/adobe/react-spectrum (paired `X.tsx` + `X.css`, shared `theme.css`); the label "Vanilla" on that folder is inferred, **UNVERIFIED**. The builder copies from a pinned commit SHA and records it in `K/VENDORED.md`. |
| A-P0-3 | Starter theme variables: `--tint` (accent), `--gray*`, `--tint-100…1600`, `--text-color*`, `--link-color*`, `--border-color*`, `--focus-ring-color`, `--field-background`, `--field-text-color`, `--background-color`, `--radius{,-sm,-lg,-xl}`, `--spacing`, `--spacing-1…10`, `--font-size{,-sm,-lg}`; no font-family variable. Dark mode is `@media (prefers-color-scheme: dark)` (https://raw.githubusercontent.com/adobe/react-spectrum/main/starters/docs/src/theme.css). Kine switches on `data-theme`, so `K/theme.css` keys the mapping on `[data-theme]` instead. |
| A-P0-4 | `@react-aria/optimize-locales-plugin` 2.1.1, Vite usage `{ ...optimizeLocales.vite({ locales: ['en-US'] }), enforce: 'pre' }` (https://react-aria.adobe.com/frameworks). Optional in P0. |
| A-P0-5 | The starter has every P0 component: Button, Menu, Popover, Modal, Dialog, Select, ComboBox, Tabs, TextField, Checkbox, Switch, RadioGroup, ToggleButtonGroup, Slider, ListBox, GridList, Table, Tooltip, ProgressBar, Meter, DropZone, Tree, DatePicker; Toast uses the `UNSTABLE_` API. |
| A-U0-T01-1 | **Decision-log collision (owner to confirm).** `docs/spec/README.md` lost the React Aria kit row (added as DL-124 in `8152cfed`) and the desktop UX checklist row (added as DL-123 in `75280eeb`); DL-123/DL-124 now hold the start/end frames and shot-issues rows, which code cites. Default: U0-T01 re-adds them as **DL-126** (kit) and **DL-127** (checklist) and moves kit/checklist references to the new numbers; code references to the frames/shot-issues rows stay. Alternative: renumber the frames/shot-issues rows instead (touches `R/cards/**`, `R/canvas/**`). |
| A-U0-T02-1 | ColorSwatch is not vendored: the renderer's only swatch (`R/home/NewFilmDialog.tsx`) is a decorative `aria-hidden` span, not a control (U0 notes: "only if used"). |
| A-U0-T02-2 | The starter has no FileTrigger and its Disclosure file has no DisclosureGroup: `K/FileTrigger.tsx` and `DisclosureGroup` in `K/Disclosure.tsx` re-export the React Aria components unstyled. |
| A-U0-T03-1 | Kit Button default `variant` is `secondary` (the starter defaults to `primary`), so a screen never gets a second primary by omission. Icon size comes from `R/ui/icon.ts` `ICON` (16, stroke 1.75): the handoff has no icon-size token. |
| A-U0-T04-1 | Collection items (ListBox, GridList, Table, Tree, Tab, Tag) draw the 2 px `--focus-ring` ring inset (offset -2 px), because their scroll containers clip an outside ring (DECISIONS 2026-12-05). Every other control keeps the 2 px outside offset. |
| A-U0-T07-1 | Kit modal overlay starts below the title bar (`--layout-titlebar`, 44 px) so the window stays draggable and the macOS traffic lights usable while a modal is open; popovers and tooltips sit at `calc(var(--z-modal) + 1)` so they show above dialogs (token `--z-popover` 40 is below `--z-modal` 50). |
| A-U0-T07-2 | `K/Dialog.tsx` also exports `DialogBody` (the scrolling middle of the Dialog column); DUX5 needs a body element to scroll between the fixed heading and `DialogFooter`. |
| A-U0-T07-3 | The kit modal overlay is `position: fixed` below the title bar (`inset: var(--layout-titlebar) 0 0`) and the Modal's max size is `100%` of it minus `2 × var(--space-6)`: React Aria's `--page-width/--page-height` are the whole scrolling page, not the window, so they cannot size a window-fit dialog. |
| A-U1-T01-1 | Title bar tabs use kit `Tabs`/`TabList`/`Tab` with no `TabPanels` (the window below is the content); a film tab's close control is a kit `IconButton` inside its `Tab`. If React Aria refuses a `TabList` without panels or the inner button selects the tab, the builder stops and asks (no hand-built `role="tab"`). |
| A-U1-T01-2 | `TitleBar` also shows a project tab a screen passes in `tabs` when the store has not opened it (deduped against `openTabs`); at HEAD the V14-T14 filter dropped it, so fixtures and the G6 specs showed no film tab. Label: store name, else the prop label, else "Film". |
| A-U1-T02-1 | Sidebar film rows are a kit `GridList`, not a `ListBox` as the U1 notes say: a paused row holds a Resume button, and a ListBox option cannot contain a control. Destinations stay a kit `ListBox`. |
| A-U1-T02-2 | The film trash confirmation moves from the inline `role="alertdialog"` block to a kit `Modal` + `Dialog` (alertdialog) with `DialogFooter`, since dialog markup outside `K/` is not allowed (U1 notes) and DUX8 wants a dialog; `K/index.ts` exports `DialogBody` and `DialogFooter` (A-U0-T07-2). |
| A-U1-T02-3 | The film row menu also opens from the keyboard with Shift+F10 and the ContextMenu key on the focused row (CONVENTIONS § Feel: every action reachable by keyboard); right-click stays. |
| A-U1-T02-4 | The fixtures do not route: a destination click or Enter leaves the sidebar on its fixed `active`, so DUX4 cannot observe "Enter opens Providers" in a browser. The spec checks arrows, type-ahead and that focus stays on Providers after Enter; `Sidebar.test.tsx` asserts `onDestination('providers')` on Enter after type-ahead. |
| A-U1-T02-5 | The kit GridList item is a card (shadow, fill, 250 px cap) and the kit ListBox is a bordered box; the sidebar needs flat rows at one 32 px pitch. `R/shell/Sidebar.css` overrides both inside `[data-shell="sidebar"]` with kit tokens only; focus and selection keep the kit ListBox look. Lane K may fold this into a kit `variant` later. |
| A-U1-T03-1 | The Claude Code usage panel is a kit `Popover` + `Dialog` (`aria-label="Claude Code usage"`), not a `Menu`: it holds progress rows and a Refresh button, no menu items. The Running generations list stays a kit `Menu`. |
| A-U1-T05-1 | U1 runs alone (README order), so its shim cards (U1-T05, T07, T08) may make small API additions in `K/` (Button `className` merge, bare field exports, ProgressBar bare form); each is one line in `K/VENDORED.md`. From U2 on, only lane K edits `K/`. |
| A-U1-T05-2 | `R/ui/Tooltip.tsx`, `Badge`, `Panel`, `SectionHeader`, `EmptyState`, `AppFrame`, `Gallery` are not re-implemented in U1: Badge/Panel/SectionHeader/EmptyState/AppFrame are surfaces with no kit counterpart, and `Tooltip` wraps disabled buttons to say why (e.g. `R/scenes/PlanTab.tsx:267`), which a kit `TooltipTrigger` may not open on (UNVERIFIED). They keep their look until their screens' slices or U10. |
| A-U1-T06-1 | "A restyled screen's static diff rows are dropped by the row" (CONVENTIONS § Tests) is read as: U1-T06 sets each static `baseline.tsv` row that fails only because of a U1 kit restyle to the measured percent, listed old → new with the reason; the verifier's PASS confirms them (DL-125). Rows not touched by U1 stay. |
| A-U1-T07-1 | The `Input`/`TextArea` shims render React Aria `Input`/`TextArea` primitives exported from `K/TextField.tsx` as `FieldInput`/`FieldTextArea` (kit classes), not the kit `TextField`, so `onChange(e)` and outside `<label htmlFor>` keep working for their 20+ call sites. |
| A-U1-T08-1 | The `Progress` shim uses a bare form of the kit `ProgressBar` (no visible label or value, full width, success tone, fill colour, fill test id) added in `K/ProgressBar.*`; DL-94's clipped track and `k-progress-slide` indeterminate fill move into `K/ProgressBar.css` unchanged. |

## 3. New UI rows (`A-<TaskID>-<n>`)

| ID | Task | What | Pattern followed |
|---|---|---|---|
