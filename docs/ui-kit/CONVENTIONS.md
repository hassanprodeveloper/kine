# UI kit conventions (every task)


Abbreviations `R/`, `K/`, `H/`, `UK/` are defined in `README.md`.
Derived from `docs/film-workflow/CONVENTIONS.md`; where this file is silent, that file applies.

## Authority (DL-124)

- Components: the kit in `K/` (React Aria Components + the Vanilla CSS starter, themed with `H/design/tokens/tokens.css`) outranks `bundle.css` `k-*` classes and the component look in `H/design/reference/*.html`.
- Everything else stays with the handoff: screen layout, workflow (W-IDs), copy, which elements a screen shows, lucide icons, tokens, motion M1–M8, theme (dark default, light supported via `data-theme`).
- Screens combine kit components. A control the kit lacks is built from React Aria Components inside `K/`, in the kit's file and CSS pattern, and gets an `A-<TaskID>-<n>` row in `UK/OPEN.md`.
- Custom layout is allowed (canvas, node placement, timeline lanes, crop handles, `<video>`); custom controls are not.

## Styling

- Kit CSS uses Kine tokens only: `lint-tokens.mjs` and `lint-motion.mjs` run on `R/` including `K/` (no hex/rgb/hsl, literal font sizes, radii, shadows or font families; transitions ≤ 200 ms; keyframes only `k-spin`, `k-slide`). A `kine-allow: <reason>` escape needs the reason and a line in the report.
- Guard G10 (no colour literals, no literal font-size/line-height in `R/`) applies to `K/` as well.
- Theming goes through one file, `K/theme.css`, mapping the kit's custom properties to Kine tokens. Kit component CSS is not edited for colour or type except to point at those properties.

## Tests

- Behavior specs and unit tests select by role and accessible name (`getByRole`), not by `k-*` class.
- Never launch Electron; no e2e (owner rule). Screens are checked on the fixtures server (`pnpm fixtures`) with `H/scripts/shot.mjs`.

## Commits

- One Conventional Commit per card: `<type>(ui-kit): <task-id> <title>`. Stage only your files. No AI attribution.
