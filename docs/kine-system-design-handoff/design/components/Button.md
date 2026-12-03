One action the user can take. Use `k-btn` with a variant modifier: `--primary` (one per view), `--secondary`, `--outline`, default ghost, `--danger`. Sizes: `--sm` (28px), default (32px), `--lg` (38px).

**You provide:** a `<button>` with a text label, and an optional leading icon (15px). Icon-only actions use IconButton.

**Do**
- Keep one primary button per view or dialog: "New project", "Generate drafts", "Approve script".
- Use verb-first labels in sentence case: "Retry as is", "Submit with changes".
- Use `--danger` only for actions that delete or cancel running work, and confirm them in a Dialog.

**Don't**
- Put two primary buttons side by side.
- Disable a button without saying why nearby. A disabled button is `text-disabled` on `surface-field`.
