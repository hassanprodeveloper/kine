# Docs sync: slice E4

- **DL renumbering:** none needed. `docs/spec/README.md` has no row named `DL-E4*` (or any `DL-<TaskID>`); rows end at DL-134, all numeric. Grep for `DL-E[0-9]` across `docs/spec`, `packages/` and `apps/` finds no old ids. `A-E4-<n>` ids unchanged.
- **Files changed:** this report only.
- **Statements replaced:** none. The builders already put E4 in the spec: 03 §3 `export.editor`, `planEditorExport` and the render-path host RPC; 03 preload `exportRender`; 10 §6 fast and render paths; 12 render-path sink; 13 §3 export dialog editor mode and toolbar Export. I did not re-check those lines against the code in this sync.
- **Left deliberately:** other plans' ids (ui-kit `DL-U5-T09`, film-workflow history notes).
- **Open owner question:** the two rows numbered DL-130 in `docs/spec/README.md` (from the E0 sync) remain.
