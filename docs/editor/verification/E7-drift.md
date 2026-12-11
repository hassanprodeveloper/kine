# E7 drift sweep

Checked the cards E7-T01a..T04b (they cite spec 03, spec 13, DL-128, DL-134) against `packages/schema/src/editor.ts`, `packages/core/src/editor/export-plan.ts` and the renderer `editor/{panels,effects,masks,animation,timeline,shortcuts}`.

Changed:
- `docs/spec/03-api-contract.md` (`editor` row, export plan): the reasons list now names every reason `planEditorExport` can return, in its `ORDER` (`retime`, `volume`, `effect`, `mask`, `animation`, `background` added to the earlier list; `transform` scoped to a `main` video or image). It had omitted `retime` and `volume`, which the E7 sentence ("after `volume`") already presupposed.

Checked, no change: v6 document fields (effects, masks, animations, `effect` element, `background`), mask types and shared params, Effects tab, Properties Effects, Mask and Film groups (labels, ranges, defaults), keyframe toggle, lane, key menu and key K. The sentences carry no `path:line` citations, so none were converted. Nothing promised but unbuilt, so no `(not built)` marks or PLAN.md lines.
