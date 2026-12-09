# FB3 advisory findings (DL-128: never fail the slice, never fix rows)

`docs/film-brain/DESIGN-CHECKS.md` does not exist; rules are numbered from `docs/ui-kit/DESIGN-CHECKS.md`.

| # | Rule | Screen / place | Measured | Note |
|---|---|---|---|---|
| A1 | 3 (truncation) / 6 (children take the card's width) | Film settings node, Brain row (`FB3-T02b-shots/brain-row-dark.png`) | row text "Claude Code · Opus · medium · Rebuilt: guide changed" runs to x≈627 and the Brain button to x≈684, card right edge x≈599 (≈85 px overflow) | Pre-existing (FB2); the FB3 suffix " · Not available: film steps are paused" makes it longer in the unavailable state. Wrap or truncate with a tooltip. |
| A2 | n/a (coverage) | Brain row / Provider select, unavailable state | unit tests only (`BrainDialog.test.tsx`, `FilmSettingsNode.test.tsx`); no fixture or shot | No handoff design for this state (A-FB3-T02b-2). |
| A3 | n/a (test strength) | `packages/core/src/llm/runner-switch.test.ts` | the film has no guide/preferences, so the preamble (pack) is empty and the test never asserts "contains the pack text" | Behaviour is correct: verifier scratch probe (guide written before the switch) asserted the switched request's `user` starts with `# Film guide\n\nPACKPROBE guide text` → `Tests 3 passed (3)`. Add that assertion to the repo test in a later row. |
| A4 | n/a (test strength) | same test | `brain_session` row "unchanged" is asserted by equality with the pre-switch rows, not by an explicit `state: 'warm'` | Equivalent in practice. |
| A5 | n/a (wording) | DL-136 (3) "on rebuild or switch" vs 18 §5 / runner (switch only) | — | Covered by A-FB3-T03-2 (a replay backend has no session to rebuild); 18 §5 states the built rule. Not drift. |
| A6 | n/a (flake) | `packages/core/src/llm/brain/pack.test.ts` "a change to each part changes hash…" | timed out at 5000 ms (9555 ms) once in a 22-file targeted run; passes alone (6/6) and in `pnpm verify` | Pre-FB3 file (99b45831); load-sensitive timeout. |
| A7 | n/a | `FB3-T03` card lists `session.test.ts`; not changed | `reasonFor` 'provider changed' is covered through `runner-switch.test.ts` | Acceptance does not require it. |
