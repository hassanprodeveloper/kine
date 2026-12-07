# V5 drift sweep

Checked spec 02, 03, 04, 08, 13 sentences for V5 (DL-121) against core, schema and renderer code. Mostly in sync (V5-T08 synced it). No DL rows edited; no code touched; no `(not built)` marks needed.

Changes:
- 02 `sequence`: cited nonexistent `SequenceSchema` in `packages/schema/src/sequence.ts` → `SequenceUpsertedSchema` in `packages/schema/src/events/sequence.ts`.
- 03 `sequence` row: same missing file → `SequenceSplitPayloadSchema` etc. in `packages/schema/src/commands/sequence.ts`.
- 08 `treatment.write` row: `TreatmentOutputSchema` → `TreatmentWriteOutputSchema`.
- 13 Treatment dialog: path `renderer/nodes/TreatmentDialog.tsx` → `renderer/treatment/TreatmentDialog.tsx`.
