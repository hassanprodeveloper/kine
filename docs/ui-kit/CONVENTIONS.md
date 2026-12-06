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
