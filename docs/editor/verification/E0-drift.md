# E0 drift sweep

Checked the E0 spec text (02 `editor_project`, 03 `editor.get`/`editor.save`/`editor.updated`, 13 §3 Editor view and §8 `editor` node) against `packages/schema/src/editor.ts`, `packages/core/src/editor/store.ts`, `packages/core/src/commands/editor/save.ts` and the renderer. 02 and 03 already match and use symbol names.

Changes:
- `docs/spec/13-ui.md` §8 `editor` row: Open editor is enabled once the film has a clip (`EditorNode` `canOpen`), not "once a take is ready".
- Same row: auto-assembly and sync marked "(not built; E1)"; the editor data cell now names `editor.get`, `editor.save`, `editor.updated` (E0) instead of "`editor.*` defined in E1".
- `docs/spec/PLAN.md` Open items: added the auto-assembly line.
