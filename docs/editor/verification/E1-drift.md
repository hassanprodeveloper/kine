# E1 drift sweep
Checked 02 §editor_project, 03 (`editor.updated`, `editor.save`/`editor.assemble`, `editor.get`), 13 §8 `editor` row against `packages/core/src/{editor,commands/editor}`, `packages/schema/src`, and the renderer editor/node files. Spec already matched the code (names, payloads, error prefixes, clip/marker ids and labels, no path:line citations).
Changes:
- `docs/spec/PLAN.md` Open items: the editor auto-assembly line said "not built; E1"; now states first-open `editor.assemble` is built (E1) and sync while takes generate is not built (E2).
- `docs/spec/13-ui.md` §8 `editor` row: bindings now list `editor.assemble`.
