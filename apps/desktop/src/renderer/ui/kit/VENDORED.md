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

## Starter variable → Kine token (theme.css)

| Starter variable | Kine token |
|---|---|
| `--tint`, `--indigo`, `--blue`, `--purple`, `--pink`, `--cyan`, `--turquoise` | `--brand` |
| `--red` / `--orange`, `--yellow` / `--green` | `--danger` / `--warning` / `--success` |
| `--gray` | mix of `--text` and `--bg` |
| `--tint-100…200` | `--brand-subtle` |
| `--tint-300…800` | `--brand` mixed into `--brand-subtle` (15%…90%) |
| `--tint-900` / `-1000` / `-1100` / `-1200…1600` | `--brand` / `--brand-mark` / `--brand-hover` / `--brand-text` |
| `--gray-50` / `-100` / `-200` | `--surface-card` / `--surface-field` / `--surface-hover` |
| `--gray-300` / `-400` / `-500` / `-600` | `--border` / `--border-strong` / `--border-control` / `--text-disabled` |
| `--gray-700` | mix of `--text-disabled` and `--text-muted` |
| `--gray-800…1000` / `-1100…1300` / `-1400…1600` | `--text-muted` / `--text-secondary` / `--text` |
| `--background-color` | `--bg` |
| `--focus-ring-color` | `--focus-ring` |
| `--text-color`, `--text-color-hover` / `-disabled` / `-placeholder` | `--text` / `--text-disabled` / `--text-muted` |
| `--link-color` / `-secondary` / `-pressed` | `--brand-text` / `--text-secondary` / `--brand-hover` |
| `--border-color` / `-hover` / `-disabled` | `--border-control` / `--text-muted` / `--border` |
| `--field-background`, `--field-text-color` | `--surface-field`, `--text` |
| `--button-background` / `-pressed` | `--surface-field` / `--surface-hover` |
| `--highlight-background` / `-pressed` / `-invalid` / `-foreground` / `-overlay` | `--brand` / `--brand-hover` / `--danger` / `--on-brand` / `--brand-subtle` |
| `--highlight-hover` / `-pressed` | `--text` at 8% / 16% |
| `--invalid-color` | `--danger-text` |
| `--overlay-background` / `-border`, `--popover-shadow` | `--surface-card` / `--border-strong`, `--shadow-popover` |
| `--radius`, `--kit-radius-sm` / `-lg` / `-xl` | `--radius-sm`, `--radius-xs` / `--radius-md` / `--radius-lg` |
| `--spacing`, `--spacing-1…6,8,10` | `--space-1`, `--space-1…6,8,10` (7 and 9 stay multiples of `--space-1`) |
| `--font-size`, `--kit-font-size-sm` / `-lg` | ratios of the inherited body size (no size tokens exist) |
| `--lightness-*`, `--chroma-*` | kept as derivation helpers for the kit's `oklch(from …)` expressions |

## Not themed

- Primary buttons and other `.button-base` faces derive by `oklch` from `--tint`, so they are dimmer than Kine's brand fill.
- The forced-colors override block of the starter theme is dropped; the component files keep their own.
- Tab and switch indicator slides and modal and progress animations are gone (motion lint).
