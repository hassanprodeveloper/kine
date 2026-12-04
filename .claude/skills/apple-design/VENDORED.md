# Vendored: apple-design

- Source: https://github.com/dickwu/apple-design-skill @ `f3379ac` (2026-12-04), MIT (`LICENSE`).
- Kept: `SKILL.md`, `LICENSE`, `references/`. Dropped: plugin manifests, `scripts/pull-hig.mjs`, README, logo, editor rule files.
- Local change: `disable-model-invocation: true` in the frontmatter, so builders never load it. Only `kine-reviewer` reads it, by path, in its desktop-UX pass (DL-123).
- Kine rules win: `docs/spec/17-desktop-ux.md` says which advice applies; the design handoff outranks the HIG.
- Update: re-clone, copy the same files, re-add the frontmatter line, bump the commit above.
