Single-line input, search and multi-line textarea. Wrapper `k-field` (label, `k-input`, help text); error state `k-field--error`; search is `k-input--search` with a leading icon; textarea is `k-input--area`.

**You provide:** a visible `<label>` (search may use `aria-label`), the `<input>` or `<textarea>`, and help or error text. The control border is `border-control` and the focus ring is `focus-ring`.

**Do** write errors as what happened and what to do: "Key rejected by BytePlus. Paste it again." **Don't** show the full API key: show only its last 4 characters.
