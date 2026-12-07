# Vendored UI kit (DL-126, P0-T01, U0-T02)

- Source: https://github.com/adobe/react-spectrum, folder `starters/docs/src/` (the React Aria Vanilla CSS starter; the label "Vanilla" is inferred, A-P0-2)
- Commit SHA: 944367b885a082ad63b680f5152724af54f12dc0
- Licence: Apache-2.0, `LICENSE` in this folder (copied from the repo root of the source)
- Runtime deps: `react-aria-components` 1.23.0 (exact), `clsx` 2.1.1 (exact, imported by the starter), `lucide-react` (already in the app)

## Copied files (`X.tsx` + `X.css` unless noted)

Breadcrumbs, Button, Checkbox, ComboBox, Content (css), Dialog, Disclosure, DropZone, Form, GridList, ListBox, Menu, Meter, Modal, NumberField, Popover, ProgressBar, ProgressCircle (tsx only), RadioGroup, SearchField, Select, Separator, Slider, Switch, Table, Tabs, TagGroup, TextField, ToggleButton, ToggleButtonGroup, Toolbar, Tooltip, Tree, `utilities.css`, `theme.css`.

U0-T02 added the same-SHA starter files Breadcrumbs, Disclosure, DropZone, Meter, NumberField, SearchField, Separator, Table, TagGroup, Toolbar, Tree. TextArea is the starter's `TextArea` export in `TextField.tsx` (no separate file upstream). The starter has no FileTrigger and no `DisclosureGroup` wrapper: `FileTrigger.tsx` and `DisclosureGroup` (in `Disclosure.tsx`) re-export the React Aria components (A-U0-T02-2). ColorSwatch is not copied (A-U0-T02-1).

## Local changes

- `theme.css` rewritten: every starter variable maps to a Kine token; `[data-theme]` replaces `prefers-color-scheme`; the `min-resolution` size bump is dropped.
- Starter `--font-size-sm/-lg` renamed `--kit-font-size-sm/-lg` (guard G10 bans that spelling); `--radius-sm/-lg/-xl` renamed `--kit-radius-*` (Kine owns those names).
- `@media (prefers-color-scheme: dark|light)` blocks became `:root[data-theme="…"] &`.
- Colour literals became `color-mix()` of `--kit-white` / `--kit-ink`; multi-layer `box-shadow` lists moved into `--kit-shadow` and `box-shadow:var(--kit-shadow)` (no space: lint-tokens flags `box-shadow: var(`).
- `font: … system-ui` and `font-family: system-ui` now use `var(--font-sans)`; `9999px` radii use `--radius-full`.
- U0-T02 files: `9999px`/`4px`/`1px` radii → `--radius-full`/`--kit-radius-sm`/`--radius-xs`; `rgb(255 255 255 / n)` → `color-mix()` of `--kit-white`; literal `12px`/`1rem` sizes → `--kit-font-size-sm`/`--font-size`; `--font-size-sm/-lg` → `--kit-font-size-*`; `system-ui` → `--font-sans`; `box-shadow: none` written `box-shadow:none` (lint-tokens regex); Meter and NumberField shadows moved into `--kit-shadow`; the Disclosure panel `height` transition (250 ms) removed.
- ComboBox (P0-3): `.field-Button` inside `.react-aria-ComboBox` is transparent with a muted chevron and a hover highlight (the starter's filled tint square is dropped); the spike passes a placeholder.
- Motion: `modal-fade`, `modal-zoom`, `progress-fill` keyframes removed; `transition: all` limited to colour properties; Tabs/Switch indicator translate/width transitions dropped; tab panel height transition dropped.

- U0-T03: `Button` takes `variant` primary|secondary|quiet|danger (default secondary) and `size` sm|md; `Button.css` no longer uses `.button-base` and sets faces from tokens (brand, surface-field, danger). `.button-base` (ToggleButton, Tag, Table column) is rewritten onto tokens: field surface, selected = `--highlight-background` / `--highlight-foreground`. Per-component accent overrides removed (Table sort `--tint-200`, TagGroup `--button-color`, Switch handle `oklch(from var(--tint)…)`). New files `IconButton.tsx` (not upstream) and `index.ts`.
- U0-T04 motion: Popover (Menu/Submenu/Select/ComboBox triggers) and Tooltip fade `opacity` 120 ms ease-out on `[data-entering]`, leave instantly; translate/scale entry transforms removed; Modal and Dialog stay instant (M3, M8).
- U0-T04 transitions: every other kit transition is background-color/color/border-color at ≤ 200 ms; scale, rotate, opacity and box-shadow transitions and pressed-scale shrink removed.
- U0-T04 `theme.css`: one `@media (prefers-reduced-motion: reduce)` block sets `transition: none; animation: none` under `[class*='react-aria-']` and `.button-base` (M5).
- U0-T04 focus (G5): fields (Input, TextArea, ComboBox trigger, Slider input, DropZone, Breadcrumb, Disclosure, SearchField clear) ring on `[data-focus-visible]` only, 2 px solid, offset 2 px; NumberField draws it on its group (`:has(input focus-visible)`). Collection items (ListBox, GridList, Table, Tree, Tab, Tag) draw the ring inset, offset -2 px (A-U0-T04-1).
- U0-T04 cursor/select: every `cursor: pointer` removed except `Breadcrumbs.css` link; `user-select: none` on control chrome in `theme.css` (F1, F2); no `::-webkit-scrollbar` rule exists.
- U0-T04 `.inset` (P0-5): flat field surface with a 1 px `--field-border-color`; inner shadow and the light track grey fill removed. `theme.css` maps light fields (`--field-background`, `--field-border-color`) to `--surface-card` / `--border-strong`; the Select trigger uses them too; dark unchanged.
- U0-T09 D1: danger Button in dark = `--danger-subtle` fill, `--danger-text` text (handoff pair); light unchanged.
- U0-T09 D2: Button face/edge read `--button-background` / `--button-border-color`; `theme.css` maps light to `--surface-card` / `--border` (secondary, IconButton, NumberField steppers); dark unchanged.
- U0-T09 review fix: dark danger pair applies `:not([data-disabled])` so disabled stays transparent; `utilities.css` `.button-base` (toggle, tag, column) reads `--button-background` / `-pressed` / `--button-border-color` so the light toggle is card white.
- U0-T09 D3: `DropZone.css` gets `gap: var(--spacing-2)` and wraps.
- U0-T09 D4: `Separator.css` is a 1 px `--border` hairline, both orientations.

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

- The forced-colors override block of the starter theme is dropped; the component files keep their own.
- Tab and switch indicator slides and modal and progress animations are gone (motion lint).
- `PlayerBar` (U8-T01) is a Kine addition, not vendored: a video transport bar built from kit `IconButton` and `Slider`; keys per OPEN.md F7.
- `Button` appends a caller's string `className` after `react-aria-Button` (A-U1-T05-1; React Flow `nodrag`) and forwards `title` and `aria-busy` to the DOM button through the `render` prop, because React Aria drops both (U1-T05 Q1-Q3).
- `Button.css`: the `[data-hovered]`/`[data-pressed]` face rule moves after the variant blocks; before, each variant's rest `--button-face` outranked it and primary never changed on hover (M7).
- `ProgressBar` (A-U1-T08-1): bare form (no `label` and `showValue={false}` draws no Label or value, full width), `tone="success"`, `fillColor` (token on the fill) and `fillTestId`; DL-94 kept: the track clips (`overflow: clip`) and an indeterminate bar slides a 35 % fill with `transform` (`k-progress-slide`, 1.2 s, still under reduced motion).
- `FieldInput` and `FieldTextArea` (A-U1-T07-1): bare React Aria `Input`/`TextArea` with the kit classes, exported from `TextField.tsx` for the `R/ui` shims; they forward native props and `onChange(e)`.
- `FormMessage` (A-U10-3, `Form.tsx`/`Form.css`): standalone `Text` with `tone` `'error'` (default, `role="alert"`) or `'help'`; the starter's boxed `[role='alert']` rule is scoped `:not(.react-aria-FormMessage)`.
- `theme.css` Switch rules (U4 F6/F7): off and disabled-off looks read scope properties (`--switch-off-knob` etc.), one rule each, so nested `[data-theme]` scopes work both ways; disabled-off is an empty track with a `--border` edge and `--border-strong` knob in both themes.
- `Menu.css`: separator is a 1 px `--border` hairline.
- `Disclosure.css` (A-U6-T01-1): width 100 % of its container; the panel (not nested divs) is padded; header font set on the header; focus ring inset (`outline-offset: -2px`).
- `NumberField.css` (A-U6-T01-2): Group `width: 100%`, Input `flex: 1` with `min-width: 0`.
- `Button.css`: disabled primary keeps a muted brand fill (`--brand` 40 %) with `--on-brand` 70 % text and no edge, distinct from disabled secondary.
