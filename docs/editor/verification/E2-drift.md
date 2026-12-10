# E2 drift sweep

Checked `editor.sync`, `reconcile`/`rebuildDiff`, live sync, offers banner and rebuild dialog in spec 03 §3, 13 §8, PLAN.md against code.

Changes:
- `docs/spec/03-api-contract.md` (`editor` row): "`swap` and the like" now names the offer kinds `swap`, `move`, `remove` and the `move:`/`remove:` ids; removed a duplicated "Meta as `editor.save`. Code:" tail; the code list now includes `commands/editor/sync.ts` and `editor/reconcile.ts` (`reconcile`, `rebuildDiff`).
- `docs/spec/PLAN.md` Open items: the editor auto-assembly line said sync was "not built; E2"; now "built, E2".

No path:line citations in the slice's spec sentences; no "(not built)" gaps found. `bash scripts/guard.sh`: PASS.
