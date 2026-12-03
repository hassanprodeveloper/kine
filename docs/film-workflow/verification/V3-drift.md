# V3 drift sweep

Checked spec 02, 03, 04, 05, 08, 13 sentences for V3 (DL-111, DL-104) against core, schema and desktop code: commands, queries, meta, events, error forms, hooks, preamble blocks, `look.derive` limits. All matched.

Changes:
- `docs/spec/08-llm-backends.md` §9 "Film preferences and benchmark": named `preferencesBlock` (`project/preferences.ts`), stated the block appears only for a film that stored preferences, and the `Video type: <label>` line form.

No path:line citations in V3 sentences. Nothing marked "(not built)". `bash scripts/guard.sh`: guards: PASS.
