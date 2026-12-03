# Accessibility

- **Contrast**: text is 4.5:1 and meaning-carrying marks are 3:1 against the surface named in each token's usage note, in both themes. Use `text-muted` for captions and `text-disabled` only for disabled controls.
- **Focus**: 2px `focus-ring` outline, 2px offset, on every focusable element. Never remove it.
- **Color is never alone**: statuses carry a word and a dot or icon; success and danger are not distinguished by green and red alone.
- **Keyboard**: every control is a real `button`, `a` or `input`. Canvas nodes are focusable; Enter opens, Delete removes after confirmation, arrow keys move focus between connected nodes. Dialogs trap focus and close on Esc. Menus support arrow keys.
- **Labels**: icon-only buttons have an `aria-label`; inputs have a visible `label` (search may use `aria-label`).
- **Touch and pointer**: this is a desktop app; controls are 28 to 38px high. Keep hit areas at least 28px.
