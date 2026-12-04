# Vendored: native-feel

- Source: https://github.com/yetone/native-feel-skill @ `9bd88c6` (2026-05-30), MIT (`LICENSE`).
- Kept: `SKILL.md`, `LICENSE`, `references/`, `checklists/`. Dropped: README, `.gitignore`.
- Local change: `disable-model-invocation: true` in the frontmatter, so builders never load it. Only `kine-reviewer` reads it, by path, in its desktop-UX pass (DL-123).
- The skill argues for a native shell over Electron; Kine's architecture is fixed (AGENTS.md), so its architecture advice does not apply. Its 75-item ship audit (`checklists/ship-readiness.md`) is adapted, item by item, in `docs/spec/17-desktop-ux.md`.
- Update: re-clone, copy the same files, re-add the frontmatter line, bump the commit above.
