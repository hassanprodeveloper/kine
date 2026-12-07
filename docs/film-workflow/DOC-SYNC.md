# Doc sync: slice V18

- **Files changed:** this report only.
- **DL renumbering:** none. Every decision-log row in `docs/spec/README.md` (DL-01 to DL-122) already has a sequential id, and no row is named `DL-<TaskID>`. No references were rewritten. `A-<TaskID>-<n>` ids are unchanged.
- **Statements replaced:** none needed. Spec 05 §3 (line 187) already names the `adapters` registry and matches `core/src/providers/adapters.ts`.
- **Deliberately left:** references to `byteplusAdapters` (see grep in the commit step) are historical notes in the plan and open items.
- **Open owner questions:** hiding models in Settings (question (b)) is still open.
