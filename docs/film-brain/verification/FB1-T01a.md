# FB1-T01a review
Non-UI card; desktop-UX pass n/a; no shots. Gate: summary.txt `PASS gate` (verify ok).

- Goal (1)-(7): met. brain.ts:3-12; llm.ts:14; schema.ts:90-91; 0024_workable_zaran.sql:1 + journal idx 24; models.ts:12-26 (exact 8 ids, 5 efforts, defaults); claude-cli/index.ts:32-34; registry.ts:17; film-brain.ts:6-19 (no vendor name).
- Acceptance: brain.test.ts, migrate-0024.test.ts (0023 cut `slice(0,24)`, '{}' → DEFAULT_BRAIN, FK check, v3), film-brain.test.ts, models.test.ts all present. Model literals only in models.ts and tests.
- Docs: 08-llm-backends.md:54 gains `modelLabels?` same commit. A-FB1-T01a-1/-2 exist in OPEN.md:29-30.
- Out-of-Files edits (migrate-0002/0003 counts 24→25, schema.test.ts, entities.ts/test `brain_json`) are required by the migration; acceptable.
- Data/IPC: only brain_json + modelLabels. No behavior specs affected.

Advisory (minor)
- migrate-0024.test.ts:1 header comment is copy-paste stale ("nullable look.references_json"); should describe brain_json.
- models.ts `source` for aliases is two URLs space-joined; fine.

RESULT: PASS
