# UI kit conventions (every task)


Abbreviations `R/`, `K/`, `H/`, `UK/` are defined in `README.md`.
Derived from `docs/film-workflow/CONVENTIONS.md`; where this file is silent, that file applies.

## Authority (DL-126)

- Components: the kit in `K/` (React Aria Components + the Vanilla CSS starter, themed with `H/design/tokens/tokens.css`) outranks `bundle.css` `k-*` classes and the component look in `H/design/reference/*.html`.
- Everything else stays with the handoff: screen layout, workflow (W-IDs), copy, which elements a screen shows, lucide icons, tokens, motion M1–M8, theme (dark default, light supported via `data-theme`).
- Screens combine kit components. A control the kit lacks is built from React Aria Components inside `K/`, in the kit's file and CSS pattern, and gets an `A-<TaskID>-<n>` row in `UK/OPEN.md`.
- Kit components everywhere (DL-128): no custom components, no new styled controls. A design problem is solved with kit components, their props and slots, and tokens. If the kit cannot do it, stop with NEEDS_CONTEXT and the parent adds a lane K card.
- Custom layout is allowed (canvas, node placement, timeline lanes, crop handles, `<video>`); custom controls are not.

## Styling

- Kit CSS uses Kine tokens only: `lint-tokens.mjs` and `lint-motion.mjs` run on `R/` including `K/` (no hex/rgb/hsl, literal font sizes, radii, shadows or font families; transitions ≤ 200 ms; keyframes only `k-spin`, `k-slide`). A `kine-allow: <reason>` escape needs the reason and a line in the report.
- Guard G10 (no colour literals, no literal font-size/line-height in `R/`) applies to `K/` as well.
- Theming goes through one file, `K/theme.css`, mapping the kit's custom properties to Kine tokens. Kit component CSS is not edited for colour or type except to point at those properties.

## Spacing (the starter's scale, DL-126)

Every gap, padding and margin on a screen comes from one 4 px scale, the starter's `--spacing-N` in `K/theme.css` (`--spacing-N` = N × 4 px, mapped to the `--space-*` tokens). Not a literal, not a one-off value. Spacing between components is decided by the *relationship* of the two things, not by taste:

| Relationship | Token | Starter source |
|---|---|---|
| Icon ↔ its label, items in a toolbar or tab list, button row | `--spacing-2` (8) | `Tabs.css`, `Dialog.css` footer |
| Label ↔ its field, field ↔ its description or error | `--spacing-1` / `--spacing-2` (4 / 8) | `Form.css` |
| Field ↔ next field (a form, a settings list) | `--spacing-6` (24) | `Form.css` `gap` |
| Control inline padding (field, button, menu item) | `--spacing-3` (12), block `--spacing-1`/`--spacing-2` | `TextField.css`, `Menu.css`, `ListBox.css` |
| Inside a card or panel | `--spacing-4` (16) | |
| Inside a dialog; heading ↔ body | `--spacing-10` (40) padding; `1em` heading margin | `Dialog.css` |
| Body ↔ footer actions | `--spacing-4` above the row, `--spacing-2` between buttons | `Dialog.css` |
| Section ↔ section on a page | `--spacing-6` or `--spacing-8` | |

Rules:

1. **Scale only.** Allowed: `--spacing` (4), `--spacing-1`…`--spacing-10`, `0`, `auto`, `calc()` of those. A `px`/`rem` literal in `gap`, `padding`, `margin` or `inset` is a finding; the exception is a 1 px hairline offset, with a `kine-allow: <reason>` line.
2. **One owner per gap.** The parent spaces its children with `gap` on a flex or grid container (`display: flex; flex-direction: column; gap: …`). Children never carry `margin-top`/`margin-bottom` to push a sibling away, and no spacer `<div>`.
3. **Same relationship, same token.** Two label+field pairs, two cards in a row or two button rows on any screen use the same value. Before writing a gap, grep the kit and the neighbouring screens for the same relationship and reuse its token.
4. **Spacing tightens with grouping.** Gaps inside a group are smaller than the gap between groups (4 < 8 < 16 < 24). If two gaps look equal, the grouping is lost.
5. **Do not restyle a kit component's own spacing.** Use its props and slots; space *between* kit components with the parent's `gap`. Kit CSS spacing changes go to lane K.
6. **Measure.** The report's per-page contract lists the gap in px between each pair of neighbouring elements (`getBoundingClientRect` differences) and the token it maps to; every value is a multiple of 4.

## Lanes and the kit

- After U0 only lane K edits `K/`. A row in lane A or B that needs a kit component, variant or fix stops and asks (`docs/process/question-protocol.md`); it never adds styling for a control outside `K/`.
- `R/ui/*` are shims over `K/` from U1 until U10 deletes them; new code imports from `K/`.

## Feel (every UI row)

- `docs/spec/17-desktop-ux.md` DUX rows hold on every changed screen; `OPEN.md` F-rows are the defaults until the owner rules.
- Overlays come from the kit (Dialog, Modal, Popover, Menu, Tooltip); no hand-made dismissal. One Escape closes one layer.
- Motion: menus and tooltips fade 120 ms; dialogs, panels and page changes are instant; reduced motion removes fades.
- Keyboard: every action reachable by Tab, Enter, Space, arrows and Escape; lists use kit selection and type-ahead.

## Tests

- Behavior specs and unit tests select by role and accessible name (`getByRole`), not by `k-*` class. A row moves every spec that covers its files, using `apps/desktop/tests/behavior/helpers/kit.ts` (U0-T05): `openMenu`, `pickMenuItem`, `openSelect`, `pickOption`, `fillField`, `closeDialog`.
- Visual: a restyled screen's static diff rows are dropped by the row; its new shots go to `out/gate/<ID>/`, and the slice close turns the owner-approved ones into `baseline.tsv` rows.
- Never launch Electron; no e2e (owner rule). Screens are checked on the fixtures server (`pnpm fixtures`) with `H/scripts/shot.mjs`.

## Commits

- One Conventional Commit per card: `<type>(ui-kit): <task-id> <title>`. Stage only your files. No AI attribution.

## Shots (every card that names shots)

- `task-gate.sh` deletes `out/gate/<ID>/` when it starts. Take the card's shots after the gate is green: full page (height = measured `document.documentElement.scrollHeight` at the card's width, reported), dark and light, with `H/scripts/shot.mjs`. Copy them into `UK/verification/<ID>-shots/`, commit them with the card, and list the paths in the report. A row whose report has no shots fails review.
- **Report:** the builder writes and commits `docs/ui-kit/verification/<ID>.report.md` in its row commit. The report holds the keyboard check, the G15 counts before and after, the commands it ran with their output, and a reason for every `baseline.tsv` change. The reviewer reads only committed files, so a report left only in the final message counts as missing.
