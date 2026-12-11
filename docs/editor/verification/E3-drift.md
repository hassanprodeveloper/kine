# E3 drift sweep

Cards read: E3-T01a, T01b, T02a, T02b, T03a, T03b, T04, T05 (spec 03, 13, 17; DL-128, DL-134).

Changes:
- `docs/spec/03-api-contract.md` `editor.get` row: `version: 3` → `version: 4` (`EDITOR_PROJECT_VERSION` in `packages/schema/src/editor.ts`; the `editor` row already said 4).

Checked, no change: `excluded` rules, `stale_rev:` rebase and "Changes not saved" (`editor-store.ts`), the keymap table (`editor/shortcuts/keymap.ts`), context menus, tracks and markers, spec 17 row 23.
No `path:line` citations in E3 sentences; no "(not built)" items; PLAN.md unchanged.
