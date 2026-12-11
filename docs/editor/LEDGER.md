# Editor ledger

Plan: [`README.md`](README.md) · BRANCH = `feature/video-editor`

| Phase | Status | Output |
|---|---|---|
| Spec change DL-134 | done, `d98bc69f` | `docs/spec/README.md` |
| E0 | cut: 5 cards; order T01 → {T02 ∥ (T03 → T04)} → T05 (A-E0-2…A-E0-11) | verifier PASS |
| E1 | cut: 6 cards (T02 split into T02a engine / T02b renderer); order T01 → T02a → T02b → {T03 ∥ T04} → T05 (A-E1-2…A-E1-9) | |
| E2 | cut: 5 cards (T03 split into T03a engine / T03b renderer); order T01 → T02 → T03a → T03b → T04, all sequential (A-E2-2…A-E2-11) | |
| E3 | cut: 8 cards (T01 split engine/renderer, T02 and T03 split logic/UI); order {T01a ∥ T01b} → T02a → {T02b ∥ T03a} → T03b → T04 → T05 (A-E3-1…A-E3-17; questions A-E3-5, A-E3-16 on defaults) | |
| E4 | cut: 6 cards (T03 split into T03a engine / T03b main / T03c renderer); lane B beside E3: T01 → T02 → T03a → {T03b ∥ T03c} → T04 (T04 also after E3-T05) (A-E4-1…A-E4-7; question A-E4-4 on defaults) | |
| E5 | cut: 10 cards (T02 split into T02a doc v5 / T02b mix / T02c UI; T03 into T03a engine / T03b renderer; T04 into T04a retime / T04b import; T05 into T05a main+engine / T05b panel); T01 any time before T05a; T02a (may run beside E6-T04) → {T02b ∥ T03a} → after E6-T04: T02c → T03b → T04a → T04b → T05a → T05b (A-E5-1…A-E5-12; question A-E5-7 on defaults) | |
| E6 | cut: 7 cards (T01 split into T01a schema / T01b render core / T01c text, sticker, graphic nodes / T01d preview and export wiring); lane B beside E3-T04/T05: T01a → T01b → T01c, then after E3-T05: T01d → T02 → T03 → T04, all sequential (A-E6-1…A-E6-11; question A-E6-6 on defaults) | |
| E7 | cut: 9 cards (T01 split into T01a research / T01b probe spike; T02 into T02a doc v6 / T02b render / T02c UI; T03 into T03a render / T03b UI; T04 into T04a core / T04b UI); T01a → T01b beside E5, stop for the Q-E7-1 ruling; after E5-T05b: T02a → T02b → {T02c ∥ T03a} → {T03b ∥ T04a} → T04b (A-E7-1…A-E7-11; questions A-E7-2, A-E7-7, A-E7-8, A-E7-10 on defaults) | |
| E8 | cut: 6 cards (T01 split into T01a research / T01b model store / T01c runner / T01d UI; T02 into T02a logic / T02b UI); third lane: T01a → stop for the Q-E8-1 ruling → T01b → T01c → T01d (after E5-T05b) → T02b, with T02a beside T01b/T01c; closes after E5 (A-E8-1…A-E8-9; questions A-E8-1 (Q-E8-1), A-E8-3 on defaults) | |

## Tasks

| ID | Status | Builder | Verifier | Commit | Attempts |
|---|---|---|---|---|---|
| E0-T01 | done | kine-builder | kine-reviewer | 77e05b3b | 1 |
| E0-T02 | done | kine-builder | kine-reviewer | 32059bb5 | 1 |
| E0-T03 | done | kine-builder | kine-reviewer | d7010062 | 1 |
| E0-T04 | done | kine-builder | kine-reviewer | 4e9e2bc1 | 1 |
| E0-T05 | done | kine-builder | kine-reviewer | a1b6e79c | 2 |
| E0-F02 | done | kine-builder | kine-reviewer | 1afd72a0 | 2 |
| E0-F03 | done | kine-builder | kine-reviewer | 6f6181a1 | 1 |
| E1-T01 | done | kine-builder | kine-reviewer | 711e665d | 1 |
| E1-T02a | done | kine-builder | kine-reviewer | a173cac0 | 1 |
| E1-T02b | done | kine-builder | kine-reviewer | c8999f1e | 1 |
| E1-T03 | done | kine-builder | kine-reviewer | 84df13aa | 1 |
| E1-T04 | done | kine-builder | kine-reviewer | f6e71252 | 1 |
| E1-T05 | done | kine-builder | kine-reviewer | c7e2d258 | 1 |
| E2-T01 | done | kine-builder | kine-reviewer | 8ece3e7a | 1 |
| E2-T02 | done | kine-builder | kine-reviewer | d2eefde7 | 2 |
| E2-T03a | done | kine-builder | kine-reviewer | 61b24e16 | 2 |
| E2-T03b | done | kine-builder | kine-reviewer | 959125d8 | 1 |
| E2-T04 | done | kine-builder | kine-reviewer | 902d06cb | 2 |
| E3-T01a | done | kine-builder | kine-reviewer | db3fba79 | 1 |
| E3-T01b | done | kine-builder | kine-reviewer | 52dff4a0 | 1 |
| E3-T02a | done | kine-builder | kine-reviewer | b5ecf55f | 1 |
| E3-T02b | done | kine-builder | kine-reviewer | 967b226a | 2 |
| E3-T03a | done | kine-builder | kine-reviewer | 6d590430 | 2 |
| E3-T03b | done | kine-builder | kine-reviewer | 64392c6e | 1 |
| E3-T04 | done | kine-builder | kine-reviewer | 10232f73 | 2 |
| E3-T05 | done | kine-builder | kine-reviewer | 1a39e90d | 1 |
| E3-F01 | done | kine-builder | kine-reviewer | 95ef5924 | 1 |
| E4-T01 | done | kine-builder | kine-reviewer | 71dc4023 | 1 |
| E4-T02 | done | kine-builder | kine-reviewer | c591cb1d | 1 |
| E4-T03a | done | kine-builder | kine-reviewer | 3c81b97e | 1 |
| E4-T03b | done | kine-builder | kine-reviewer | 154c21a4 | 1 |
| E4-T03c | done | kine-builder | kine-reviewer | 03f7312a | 2 |
| E4-T04 | done | kine-builder | kine-reviewer | b327dfeb | 2 |
| E4-F01 | done | kine-builder | kine-reviewer | 0b2f9ef3 | 1 |
| E6-T01a | done | kine-builder | kine-reviewer | 42032506 | 1 |
| E6-T01b | done | kine-builder | kine-reviewer | 22fab386 | 2 |
| E6-T01c | done | kine-builder | kine-reviewer | 64147a4f | 1 |
| E6-T01d | done | kine-builder | kine-reviewer | 6db9a0cc | 2 |
| E6-T02 | done | kine-builder | kine-reviewer | a7a62421 | 1 |
| E6-T03 | done | kine-builder | kine-reviewer | baee0349 | 2 |
| E6-T04 | done | kine-builder | kine-reviewer | 28368977 | 2 |
| E5-T01 | done | kine-researcher (parent-dispatched) | parent | research | 1 |
| E5-T02a | done | kine-builder | kine-reviewer | 60019cae | 1 |
| E5-T02b | done | kine-builder | kine-reviewer | 5891a21d | 2 |
| E5-T03a | done | kine-builder | kine-reviewer | 1e40ee9c | 1 |
| E5-T02c | done | kine-builder | kine-reviewer | f1245559 | 1 |
| E5-T03b | done | kine-builder | kine-reviewer | 139e3aa6 | 1 |
| E5-T04a | done | kine-builder | kine-reviewer | 12d6633f | 1 |
| E5-T04b | done | kine-builder | kine-reviewer | ec5cca22 | 1 |
| E5-T04c | done | kine-builder | kine-reviewer | 5f31a3e3 | 1 |
| E5-T05a | done | kine-builder | kine-reviewer | 9aedbff2 | 1 |
| E5-T05b | done | kine-builder | kine-reviewer | 5e2d2426 | 1 |
| E7-T01a | done | kine-builder | kine-reviewer | 47759725 | 1 |
| E7-T01b | done | kine-builder | kine-reviewer | b9c8d5a3 | 1 |
| E7-T02a | done | kine-builder | kine-reviewer | a9233afe | 1 |
| E7-T02b | done | kine-builder | kine-reviewer | a767b94c | 2 |
| E7-T02c | done | kine-builder | kine-reviewer | 2022ba62 | 1 |
| E7-T03a | done | kine-builder | kine-reviewer | d4a30c1f | 2 |
| E7-T03b | done | kine-builder | kine-reviewer | a5d53e85 | 1 |
| E7-T04a | done | kine-builder | kine-reviewer | f773aa43 | 1 |
| E7-T04b | done | kine-builder | kine-reviewer | e58da647 | 1 |
| E8-T01a | done | kine-researcher (parent-dispatched) | parent | research | 1 |
| E8-T01b | done | kine-builder | kine-reviewer | 7d823d2b | 1 |
| E8-T01c | done | kine-builder | kine-reviewer | 4d29b6d6 | 1 |
| E8-T02a | done | kine-builder | kine-reviewer | 4ada70bc | 2 |
| E8-T01d | done | kine-builder | kine-reviewer | 84f44dd1 | 2 |
| E8-T02b | done | kine-builder | kine-reviewer | 5382e622 | 1 |
| E8-F01 | done | kine-builder | kine-reviewer | 8100c8ce | 3 |
| EX-F01 | done | kine-builder | kine-reviewer | e94caaf6 | 1 |
