# Vendored UI kit (DL-124, P0-T01)

- Source: https://github.com/adobe/react-spectrum, folder `starters/docs/src/` (the React Aria Vanilla CSS starter; the label "Vanilla" is inferred, A-P0-2)
- Commit SHA: 944367b885a082ad63b680f5152724af54f12dc0
- Licence: Apache-2.0, `LICENSE` in this folder (copied from the repo root of the source)
- Runtime deps: `react-aria-components` 1.23.0 (exact), `clsx` 2.1.1 (exact, imported by the starter), `lucide-react` (already in the app)

## Copied files (`X.tsx` + `X.css` unless noted)

Button, Checkbox, ComboBox, Content (css), Dialog, Form, GridList, ListBox, Menu, Modal, Popover, ProgressBar, ProgressCircle (tsx only), RadioGroup, Select, Slider, Switch, Tabs, TextField, ToggleButton, ToggleButtonGroup, Tooltip, `utilities.css`, `theme.css`.

## Local changes

- `theme.css` rewritten: every starter variable maps to a Kine token; `[data-theme]` replaces `prefers-color-scheme`; the `min-resolution` size bump is dropped.
- Starter `--font-size-sm/-lg` renamed `--kit-font-size-sm/-lg` (guard G10 bans that spelling); `--radius-sm/-lg/-xl` renamed `--kit-radius-*` (Kine owns those names).
- `@media (prefers-color-scheme: dark|light)` blocks became `:root[data-theme="…"] &`.
- Colour literals became `color-mix()` of `--kit-white` / `--kit-ink`; multi-layer `box-shadow` lists moved into `--kit-shadow` and `box-shadow:var(--kit-shadow)` (no space: lint-tokens flags `box-shadow: var(`).
- `font: … system-ui` and `font-family: system-ui` now use `var(--font-sans)`; `9999px` radii use `--radius-full`.
- Motion: `modal-fade`, `modal-zoom`, `progress-fill` keyframes removed; `transition: all` limited to colour properties; Tabs/Switch indicator translate/width transitions dropped; tab panel height transition dropped.
