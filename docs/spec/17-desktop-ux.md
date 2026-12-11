# 17 — Desktop UX checklist

Decision: **DL-127**, DL-129. One list of the desktop rules every UI change must keep. It joins Kine's own overlay and window rules (§1) with the 75-item ship audit from `native-feel` (§2), adapted to Kine's fixed Electron architecture.

## 0. How to use it

**Precedence.** The design handoff (`docs/kine-system-design-handoff/`, level 0 in AGENTS.md) outranks this file. This file outranks the advice of the two review skills. When the handoff draws something a row below argues against, the row says **Handoff wins** and nothing changes.

**Check column.** Each row names how it is enforced:

| Check | Meaning |
|---|---|
| `guard G<n>` | Static rule in `scripts/guard.sh`, run by `pnpm verify` on every gate |
| `spec <ID>` | Behavior spec `apps/desktop/tests/behavior/<ID>-*.spec.ts`. `scripts/task-gate.sh` runs it when the card lists `<ID>` on its `- IDs:` line |
| `unit` | Renderer or main unit test named in the row |
| `review` | `kine-reviewer` desktop-UX pass (below) |
| `eye` | Owner or `kine-verifier` checks the running app; gates launch no Electron window |
| `—` | Not applicable to Kine; the reason is in the row |

**Cards.** A card that changes renderer UI or window behavior lists, on its `- IDs:` line, the IDs of the rows it touches. Use the handoff ID when the row has one (for example `G1`), because the spec files are named by it. Use the `DUX` ID only for rows without one.

**Desktop-UX review pass.** `kine-reviewer` runs it when the diff touches `apps/desktop/src/renderer/**` (`.tsx`, `.css`) or window code in `apps/desktop/src/main/`. It checks the rows of this file that match the diff, then reads `.claude/skills/apple-design/SKILL.md` (Lenses 1, 2 and 4; at most six reference pages, chosen by what the diff shows) and `.claude/skills/native-feel/references/06-native-conventions.md`. Skill findings that this file or the handoff rule out are dropped. A skill finding with no row here is reported as **advisory** and never fails a row on its own; the owner decides whether it becomes a row. Builders never load the skills.

## 1. Overlay and window rules (Kine)

Sources: handoff `behavior-and-motion.md` §1 and §5, `accessibility.md`, `electron-implementation.md`; `docs/film-workflow/DECISIONS.md` 2026-12-03 (owner bugs V13-T11 and V13-T12); owner reports of modals and progress bars that overflowed the window.

| ID | Handoff | Rule | Check |
|---|---|---|---|
| DUX1 | G2, G10 | Every menu, drop-down, popover and tooltip closes on a pointer-down outside it and on Escape, through one shared path: the kit overlays (Menu, Popover, Select, ComboBox, Tooltip, Modal; DL-126) dismiss through React Aria, and `R/ui/useDismiss.ts` stays for surfaces not yet on the kit. No component adds its own document-level `mousedown` or `pointerdown` listener. | guard G11; unit `useDismiss.test.tsx`; review |
| DUX2 | — | A modal closes on a backdrop click unless it holds unsaved input. Cancel always closes it. The kit `Modal` takes `isDirty` and sets `isDismissable` to its negation; the New film / Edit brief dialog passes `isDirty` when any value differs from its opening state (`NewFilmDialog`). Slice U6 dialogs pass it too: `AddElementDialog` (name not empty), `StyleDialog` (`styleDirty`: description or an axis differs from the loaded state) and `CreditsDialog` (`creditsDirty`: an entry form is open). | unit `useDismiss.test.tsx`; spec DUX2 |
| DUX3 | G1 | Dialogs (kit `Dialog` in a kit `Modal`) trap focus, close on Esc and return focus to the opener. | spec G1 |
| DUX4 | G2 | Menus (kit `Menu`) open on click, support arrow keys, select on Enter and close on Esc. | spec G2 |
| DUX5 | G8 | Every overlay fits the window at the 1100 by 700 minimum: never cut by the window edge; a long body scrolls inside the overlay while its header and actions stay visible. Progress bars and other fixed-width marks stay inside their container at every window size. | spec DUX5; review |
| DUX6 | — | Escape closes the topmost overlay first; with no overlay open it closes the Element panel (13 §11). One press closes one layer. | spec G1, G2; review |
| DUX7 | M3, M8 | Only menus and tooltips fade (120 ms ease-out). Dialogs, panels and page changes are instant. | spec M3, M8 |
| DUX8 | G1 | No `alert()`, `confirm()` or `prompt()` in the renderer. A confirmation is a kit `Dialog` in a kit `Modal`, directly or through the `Dialog` wrapper in `R/sheets/Dialog.tsx` (`role="alertdialog"` for destructive ones). | guard G12 |
| DUX9 | G8 | Window minimum 1100 by 700 (`MIN_WINDOW_SIZE`, `main/window-state.ts`); size and position are remembered and clamped to an attached display. | spec G8; guard G14 |
| DUX10 | G7 | The window background matches the theme from the first frame, and moving between Home and a film shows no white flash (V13-T11). | unit `main/window-background`; eye |
| DUX11 | — | Scrolling done by code jumps; it never uses `behavior: 'smooth'` or `scroll-behavior: smooth`. | guard G13 |
| DUX12 | G5 | The focus ring is never removed. An `outline: none` or `outline: 0` is allowed only where the ring is drawn on a wrapping element instead (the `base.css` composer pattern, A-76). | spec G5; review |
| DUX13 | — | An Enter handler on a text field does nothing while an IME composition is open (`event.nativeEvent.isComposing`). | review |
| DUX14 | — | Fields holding keys, IDs, URLs or model names set `spellCheck={false}`. Prose fields (prompts, script, notes) keep spell check. | review |
| DUX15 | G1 | Initial focus: Home focuses the composer Prompt field when it mounts (with `preventScroll`, so the Home scroll restore of DUX18 holds); opening a film focuses the first canvas node; each setup step focuses its primary action (U2-T04). Focus never moves while a dialog is open; dialogs return focus to the opener (DUX3). | spec DUX15; spec G1 |
| DUX16 | — | Chrome is not selectable: `user-select: none` on controls, labels, headings, navigation, title bar, status bar and toolbars. Text fields, text areas, script, prompts, logs, card and panel body text stay selectable. | spec DUX16 |
| DUX17 | — | Lists built on kit ListBox, GridList, Menu, Select, ComboBox and Tree get React Aria type-ahead; no custom type-ahead code elsewhere. | review |
| DUX18 | — | Home keeps its scroll position after a film closes (built, U3-T03). | spec F6 |
| DUX19 | — | A loading placeholder or spinner for a request-driven wait shows only after 200 ms (`useDelayedFlag`); a job's generating state is not a loading wait and shows at once. | unit useDelayedFlag.test.ts; spec DUX19 |
| DUX20 | — | ⌘, on macOS and Ctrl+, on Windows open Settings from Home, a film or a destination screen; ignored during setup and while a dialog is open. The standard window, edit and app menu roles stay Electron's default menu. | spec DUX20; eye |
| DUX21 | — | The tray icon on macOS is a monochrome template image; other platforms keep the colour icon. | unit tray.test.ts; eye |

## 2. Ship audit, adapted

Source: `.claude/skills/native-feel/checklists/ship-readiness.md` (yetone/native-feel-skill @ `9bd88c6`, MIT). The item number is the audit's. The audit assumes a native shell (Swift/C#) around a system WebView, and a launcher-style app. Kine is a document-style Electron app with a fixed architecture (AGENTS.md), so items about that shell or about launchers do not apply.

Ruling: **Adopt** (kept as written), **Adapt** (kept in Kine's terms), **Handoff wins** (the handoff draws otherwise), **—** (not applicable), **Open** (needs an owner decision; listed in Open items).

### A. Cold launch

| # | Item | Ruling | Check |
|---|---|---|---|
| 1 | Hotkey to visible window under 200 ms warm, 600 ms cold | Adapt: Kine has no global hotkey; launch and open budgets live in 13 §10 | per 13 §10 |
| 2 | No white or black flash before content | Adopt: DUX10 | DUX10 |
| 3 | Window opens at the remembered position, multi-monitor aware | Adopt: DUX9 | spec G8 |
| 4 | Initial focus in the most likely input | Adopt: DUX15 (Home Prompt, first canvas node, each setup step's primary action) | spec DUX15 |
| 5 | No "loading…" placeholder in a normal launch | Adapt: loading follows `states-and-feedback.md` | review |
| 6 | Dock and taskbar show the app icon, not Electron's | Adopt: 13 §13, DL-76 | eye |
| 7 | Menu-bar or tray icon is monochrome on macOS | Adopt: DUX21 | unit tray.test.ts; eye |
| 8 | Global hotkey works on first launch | —: no global hotkey | — |
| 9 | Login item only on opt-in | Adopt: Kine never registers a login item; adding one needs an opt-in setting | review |
| 10 | Quit leaves no process behind | Adapt: DL-18 keeps the engine while jobs run and Quit asks first; after Quit no engine, ffmpeg or `claude` child remains | eye |

### B. Window and focus

| # | Item | Ruling | Check |
|---|---|---|---|
| 11 | ⌘W / Ctrl+W closes the window | Adopt: the standard window, edit and app roles (close, minimize, quit, copy, paste, select all, undo in text) keep working; a custom app menu keeps those roles | eye |
| 12 | ⌘M minimizes | Adopt: as 11 | eye |
| 13 | Green button zooms, not fullscreen | Adopt: OS default, never overridden | — |
| 14 | Click outside the launcher dismisses it | —: not a launcher; overlays follow DUX1 | — |
| 15 | Window remembers size and position | Adopt: DUX9 | spec G8 |
| 16 | Opens on the active screen | Adapt: DUX9 restores the remembered display and clamps to an attached one | spec G8 |
| 17 | Fullscreen is native fullscreen | Adopt: no maximize-as-fullscreen | review |
| 18 | Settings in a separate window, ⌘, | Adapt: Settings stays a screen in the main window (DL-102); ⌘, opens it (DUX20) | spec DUX20; eye |
| 19 | No DOM overlays posing as modal dialogs | Adopt: dialogs are kit `Dialog` in kit `Modal` (DUX3). File pickers are native: Electron `dialog` through main, or `<input type="file">`, which opens the OS panel | review |
| 20 | Launcher hides when focus is lost | —: not a launcher | — |

### C. Input and cursor

| # | Item | Ruling | Check |
|---|---|---|---|
| 21 | No `cursor: pointer` on rows, buttons, tabs | Adopt (OPEN F1): kit default cursor, arrow on buttons, tabs and rows; `pointer` only on real links (DL-126) | review |
| 22 | Labels, headings and button text not selectable | Adopt: DUX16 | spec DUX16 |
| 23 | No WebKit context menu | Adopt: Electron shows none by default; any context menu is a handoff `k-menu` (16, project row actions); the editor timeline's four menus (clip, track, marker, empty lane) are kit `Menu`s in a `Popover`, and `contextmenu` is always prevented there (13, E3-T05) | review |
| 24 | No link previews on force touch | —: no link previews in Electron; external links open through `shell.openExternal` (12) | — |
| 25 | No spell-check underlines on chrome | Adapt: DUX14 | review |
| 26 | IME composition works | Adopt: DUX13 | review |
| 27 | Every action reachable with Tab and Enter | Adopt: handoff `accessibility.md` Keyboard | spec G5 |
| 28 | Focus rings visible, platform-styled | Adopt: kit focus ring via `data-focus-visible` on the `--focus-ring` token, 2 px (G5); DUX12 keeps it visible | spec G5 |
| 29 | Escape always does something | Adopt: DUX6 | spec G1, G2 |
| 30 | Type-ahead in lists | Adopt: DUX17 | review |

### D. Visual and material

| # | Item | Ruling | Check |
|---|---|---|---|
| 31 | Platform material behind the window | Handoff wins: opaque token surfaces | — |
| 32 | Dark mode follows the system, no flicker | Adopt: G7 and DUX10 | spec G7 |
| 33 | Accent color is the system accent | Handoff wins: brand tokens | — |
| 34 | System font for chrome | Handoff wins: bundled Inter (13 §14) | — |
| 35 | No CSS shadow for the window | Adopt: the OS draws the frame (`hiddenInset`); the root element has no window shadow | review |
| 36 | No CSS radius for window corners | Adopt: as 35 | review |
| 37 | Translucency shows blur | —: no translucent windows | — |
| 38 | No `cursor: pointer` (repeat of 21) | Handoff wins: as 21 | — |
| 39 | Animations honor reduced motion | Adopt: M5 | spec M5 |
| 40 | No page transitions or route fades | Adopt: M8, DUX7 | spec M8 |

### E. Scrolling

| # | Item | Ruling | Check |
|---|---|---|---|
| 41 | Overlay scrollbars on macOS | Adopt: the renderer draws no custom scrollbars (no `::-webkit-scrollbar` rules) unless the handoff draws one | review |
| 42 | Thin scrollbars on Windows 11 | Adopt: as 41 | review |
| 43 | No smooth programmatic scroll | Adopt: DUX11 | guard G13 |
| 44 | Native scroll inertia | Adopt: no wheel handler re-implements scrolling; canvas pan and zoom (React Flow) is the exception | review |
| 45 | Scroll position kept across navigation | Adopt: DUX18 | spec F6 |

### F. Performance

| # | Item | Ruling | Check |
|---|---|---|---|
| 46 | Idle memory under 500 MB | Adapt: 13 §10 owns memory budgets | per 13 §10 |
| 47 | No hitch expanding results | Adapt: 13 §10 (open detail overlay < 150 ms) | per 13 §10 |
| 48 | No dropped frames while typing | Adapt: 13 §10 (input latency < 50 ms with 100 in flight) | per 13 §10 |
| 49 | Background CPU under 0.5 % when hidden | Adapt: work runs in the engine utilityProcess; the renderer runs no polling timers for jobs (events only, 03) | review |
| 50 | Battery impact low after an idle hour | Adopt | eye |
| 51 | Hidden window not throttled into stale UI | Adapt: state comes from engine events and the seq stream (03), so a throttled renderer catches up on show | review |
| 52 | Indexer does not pin a core | Adapt: heavy work (ffmpeg, downloads, LLM) stays in the engine, never the renderer (01) | review |
| 53 | A plugin crash does not take the app down | Adapt: an engine or skill failure surfaces as a Banner or a failed card (09); the window survives | review |
| 54 | Network timeouts shown within 10 s | Adapt: 09 owns timeout values and copy; this file sets none | per 09 |
| 55 | Loading state over 200 ms, none under | Adopt: DUX19 | unit useDelayedFlag.test.ts; spec DUX19 |

### G. System integration

| # | Item | Ruling | Check |
|---|---|---|---|
| 56 | URL scheme registered | —: Kine registers none; `app-media://` is internal (03 §7) | — |
| 57 | File associations | —: none in V1 | — |
| 58 | Drag and drop with real files | Adapt: where a drop target exists, files from Finder or Explorer are accepted; reorder by drag is Unspecified in the handoff §6 | review |
| 59 | Clipboard writes all expected types | Adopt for copy actions Kine offers | review |
| 60 | Native save and open panels | Adopt: as 19 | review |
| 61 | Native notifications | Adopt: 13 §12 | eye |
| 62 | Real auto-update | Adapt: DL-30 ships notify plus download link (15 §4) | per 15 |
| 63 | Crash reporter with symbols | Open: not in 15 | — |
| 64 | Single instance; a second launch focuses the first | Adopt: built (`requestSingleInstanceLock`, `second-instance`) | eye |
| 65 | Bundle identifier, version, icon correct | Adopt: 15, 13 §13, DL-76 | per 15 |

### H. Accessibility

| # | Item | Ruling | Check |
|---|---|---|---|
| 66 | Screen reader can reach the whole UI | Adopt: handoff `accessibility.md` | spec G5 (axe audit); eye |
| 67 | Focus moves are announced | Adopt: real controls and roles only (`accessibility.md`) | review |
| 68 | Contrast WCAG AA | Adopt: handoff `accessibility.md` | spec G5 |
| 69 | Survives a large system font size | Open: Electron does not follow the macOS text-size setting; app zoom at the minimum window is the closest test | — |
| 70 | Every action reachable without a mouse | Adopt: as 27 | spec G5 |

### I. Cross-platform parity

| # | Item | Ruling | Check |
|---|---|---|---|
| 71 | Same features on macOS and Windows | Adopt: one renderer; Ctrl replaces ⌘ and words replace symbols on Windows (C2) | review |
| 72 | Both shells on the same IPC schema | —: one Electron shell, one schema (03) | — |
| 73 | Extensions behave the same on both OSes | Adopt: skills (11) | review |
| 74 | OS differences follow platform conventions only | Adopt: today `hiddenInset` title bar and key labels | review |
| 75 | One fix reaches both OSes | —: one codebase | — |

## Open items

Owner decisions the checklist needs before these become rows (also in `PLAN.md` → Open items):

- **DUX-O1** Initial focus on launch and after opening a film (audit 4); the setup steps are built (U2-T04), launch and film are not built. → DUX15. **Done.**
- **DUX-O2** App-wide `user-select: none` on chrome labels and headings (audit 22). → DUX16. **Done.**
- **DUX-O3** Type-ahead in lists outside React Aria components (audit 30). → DUX17. **Done.**
- **DUX-O4** Home keeps its scroll position after a film closes (audit 45). → DUX18. **Done.**
- **DUX-O5** A 200 ms threshold before any loading state shows (audit 55). → DUX19. **Done.**
- **DUX-O6** Crash reporting (audit 63).
- **DUX-O7** A text-size or zoom test at the minimum window (audit 69).
- **DUX-O8** ⌘, (Ctrl+,) opens Settings (audit 18). → DUX20. **Done.**
- **DUX-O9** Template (monochrome) tray icon on macOS (audit 7). → DUX21. **Done.**
- **DUX-O10** Behavior specs `DUX2` (dirty modal stays open on backdrop click) and `DUX5` (overlays fit at 1100 by 700), each a builder card; U0-T07 writes DUX2 and DUX5. **Done.**
