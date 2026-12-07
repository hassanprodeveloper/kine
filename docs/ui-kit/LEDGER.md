# UI kit ledger

Plan: [`README.md`](README.md) · BRANCH = `feature/ui-redesign-using-react-aria`

## Phases

| Phase | Status | Output |
|---|---|---|
| P0 Spike | done, owner go 2026-12-05 | owner go/no-go in `DECISIONS.md` |
| U0 | cut: 7 cards; order T01 → T02 → T03 → {T04 ∥ T05 ∥ T06} → T07 (after T04) | verifier PASS (DL-125) |
| U1 | cut: 8 cards; order T01 → {T02 ∥ T03 ∥ T04} → {T05 ∥ T08} → T07 → T06 | verifier PASS (DL-125) |
| U2 | cut: 4 cards; order T01 → T02 → T03 → T04 (all touch setup rows of `baseline.tsv`, A-U2-1) | verifier PASS (DL-125) |
| U3 | cut: 6 cards; order T01 → {T02 ∥ T06} → T03 → {T04 ∥ T05} (A-U3-1, A-U3-2) | verifier PASS (DL-125) |
| U4 | cut: 5 cards; order T01 → {T02 ∥ T05} → {T03 ∥ T04} (A-U4-1) | verifier PASS (DL-125) |
| U5 | cut: 7 cards; order T01 → {T02 ∥ T03 ∥ T04 ∥ T05 ∥ T07} → T06 (A-U5-2, A-U5-3) | verifier PASS (DL-125) |
| U6 | cut: 6 cards; order {T05 ∥ T02} → {T01 ∥ T03 ∥ T04 ∥ T06} (A-U6-1, A-U6-5) | verifier PASS (DL-125) |
| U7 | cut: 7 cards; order lane S T01 → {T02 ∥ T07 ∥ T03}, lane E T04 → T05 → T06 (A-U7-1, A-U7-2) | verifier PASS (DL-125) |
| U8 | rows (cut after P0 go) | owner-approved shots |
| U9 | cut: 6 cards; order T01 → {T02 ∥ T03 ∥ T04 ∥ T05 ∥ T06}, at most two at once (A-U9-1…A-U9-7) | verifier PASS (DL-125) |
| U11 | rows (cut after U9 closes; DL-130) | verifier PASS (DL-125) |
| U12 | cut: 3 cards; order T01 → T02 → T03, no parallel group (A-U12-1…A-U12-7; A-U12-1 renderer-only node, owner to confirm) | verifier PASS (DL-125) |
| U13 | cut: 3 cards; order T01 → T02 → T03, no parallel group (A-U13-1…A-U13-7) | verifier PASS (DL-125) |
| U10 | cut: 12 cards; order {T06 ∥ T01} → {T08 ∥ T09} → T07 → T02 → {T05 ∥ T11} → {T03 ∥ T12 ∥ T10, at most two} → T04 (A-U10-1…A-U10-9) | owner-approved shots |

## Tasks

| ID | Status | Builder | Verifier | Commit | Attempts |
|---|---|---|---|---|---|
| P0-T01 | done | kine-builder | kine-reviewer | 53d51cab | 3 |
| U0-T01 | done | kine-builder | kine-reviewer | e72ae8bb | 1 |
| U0-T02 | done | kine-builder | kine-reviewer | 55f299eb | 2 |
| U0-T03 | done | kine-builder | kine-reviewer | 9d92eb6f | 3 |
| U0-T04 | done | kine-builder | kine-reviewer | 9f9a13dd | 3 |
| U0-T05 | done | kine-builder | kine-reviewer | 25e8485a | 1 |
| U0-T06 | done | kine-builder | kine-reviewer | f1ca110b | 1 |
| U0-T07 | done | kine-builder | kine-reviewer | 0bdd625a | 1 |
| U1-T01 | done | kine-builder | kine-reviewer | 5c406f42 | 2 |
| U1-T02 | done | kine-builder | kine-reviewer | 55734ea5 | 1 |
| U1-T03 | done | kine-builder | kine-reviewer | ce646fa2 | 1 |
| U1-T04 | done | kine-builder | kine-reviewer | acf703d0 | 1 |
| U1-T05 | done | kine-builder | kine-reviewer | a8b269f0 | 2 |
| U1-T08 | done | kine-builder | kine-reviewer | b01ff158 | 2 |
| U1-T07 | done | kine-builder | kine-reviewer | d0b14c8d | 1 |
| U1-T06 | done | kine-builder | kine-reviewer | 54caa3ab | 3 |
| U2-T01 | done | kine-builder | kine-reviewer | a87e1c75 | 2 |
| U2-T02 | done | kine-builder | kine-reviewer | 60cceec4 | 3 |
| U2-T03 | done | kine-builder | kine-reviewer | a0236ec6 | 3 |
| U2-T04 | done | kine-builder | kine-reviewer | bfbf63f1 | 2 |
| U3-T01 | done | kine-builder | kine-reviewer | 1fc02166 | 2 |
| U3-T02 | done | kine-builder | kine-reviewer | f62d02cb | 3 |
| U3-T06 | done | kine-builder | kine-reviewer | f1e98eb1 | 2 |
| U3-T03 | done | kine-builder | kine-reviewer | a81388fd | 2 |
| U3-T04 | done | kine-builder | kine-reviewer | c136aa26 | 2 |
| U3-T05 | done | kine-builder | kine-reviewer | d68c7b0d | 2 |
| U4-T01 | done | kine-builder | kine-reviewer | daa1360f | 3 |
| U4-T02 | done | kine-builder | kine-reviewer | fd40f8ff | 2 |
| U4-T05 | done | kine-builder | kine-reviewer | de9cfd58 | 2 |
| U4-T03 | done | kine-builder | kine-reviewer | cafb8f04 | 2 |
| U4-T04 | done | kine-builder | kine-reviewer | 9f44c33d | 1 |
| U4-T06 | done | kine-builder | kine-reviewer | 655aa701 | 2 |
| U4-T07 | done | kine-builder | kine-reviewer | fb2ca123 | 2 |
| U4-T08 | done | kine-builder | kine-reviewer | 4e82112a | 1 |
| U4-T09 | done | kine-builder | kine-reviewer | 3a24139f | 1 |
| U4-T10 | dropped: advisory (DL-128) | kine-builder | kine-reviewer | | 0 |
| U5-T01 | done | kine-builder | kine-reviewer | 30c25955 | 2 |
| U5-T02 | done | kine-builder | kine-reviewer | 8f51a540 | 2 |
| U5-T03 | done | kine-builder | kine-reviewer | 633c5745 | 3 |
| U5-T04 | done | kine-builder | kine-reviewer | 2bce8cb5 | 2 |
| U5-T05 | done | kine-builder | kine-reviewer | d6e59746 | 2 |
| U5-T07 | done | kine-builder | kine-reviewer | 4521cee4 | 2 |
| U5-T06 | done | kine-builder | kine-reviewer | 2182e368 | 1 |
| U5-T08 | done | kine-builder | kine-reviewer | 575a1724 | 1 |
| U5-T09 | done | kine-builder | kine-reviewer | b2906b4f | 1 |
| U5-T10 | done | kine-builder | kine-reviewer | c82e8de4 | 1 |
| U5-T11 | done | kine-builder | kine-reviewer | 1234f1ce | 2 |
| U5-T12 | done | kine-builder | kine-reviewer | 1e3a984c | 2 |
| U5-T13 | done | kine-builder | kine-reviewer | e3a550e5 | 3 |
| U5-T14 | done | kine-builder | kine-reviewer | 0522291c | 1 |
| U6-T05 | done | kine-builder | kine-reviewer | 3849a293 | 2 |
| U6-T02 | done | kine-builder | kine-reviewer | 7040921c | 2 |
| U6-T01 | done | kine-builder | kine-reviewer | ed1db370 | 1 |
| U6-T03 | done | kine-builder | kine-reviewer | bbf6203c | 2 |
| U6-T04 | done | kine-builder | kine-reviewer | 1f4d1c58 | 2 |
| U6-T06 | done | kine-builder | kine-reviewer | f13869e6 | 1 |
| U7-T01 | done | kine-builder | kine-reviewer | 7da9f50e | 1 |
| U7-T04 | done | kine-builder | kine-reviewer | c7848411 | 1 |
| U7-T02 | done | kine-builder | kine-reviewer | 06035e27 | 1 |
| U7-T07 | done | kine-builder | kine-reviewer | 9a34189d | 1 |
| U7-T03 | done | kine-builder | kine-reviewer | 299b8589 | 1 |
| U7-T05 | done | kine-builder | kine-reviewer | e48e28d8 | 3 |
| U7-T06 | done | kine-builder | kine-reviewer | 235f2193 | 1 |
| U8-T02 | done | kine-builder | kine-reviewer | f0741561 | 1 |
| U8-T05 | done | kine-builder | kine-reviewer | 49a303b2 | 1 |
| U8-T06 | done | kine-builder | kine-reviewer | c29ef301 | 1 |
| U8-T07 | done | kine-builder | kine-reviewer | 5b0d532b | 1 |
| U8-T03 | done | kine-builder | kine-reviewer | 30887335 | 1 |
| U8-T08 | done | kine-builder | kine-reviewer | 244403cf | 2 |
| U8-T04 | done | kine-builder | kine-reviewer | eee2708a | 2 |
| U9-T01 | done | kine-builder | kine-reviewer | f9e98e53 | 1 |
| U9-T02 | done | kine-builder | kine-reviewer | fddd8a98 | 1 |
| U9-T03 | done | kine-builder | kine-reviewer | 5fda08f4 | 1 |
| U9-T04 | done | kine-builder | kine-reviewer | aff46a07 | 1 |
| U9-T05 | done | kine-builder | kine-reviewer | 4536465e | 1 |
| U9-T06 | done | kine-builder | kine-reviewer | 5af635bc | 1 |
| U10-T01 | done | kine-builder | kine-reviewer | e59f6d10 | 1 |
| U10-T02 | done | kine-builder | kine-reviewer | 66590bb1 | 1 |
| U10-T03 | done | kine-builder | kine-reviewer | 6ca63626 | 1 |
| U10-T04 | done | kine-builder | kine-reviewer | 89329951 | 1 |
| U10-T05 | done | kine-builder | kine-reviewer | 3fb2f332 | 1 |
| U10-T06 | done | kine-builder | kine-reviewer | b3cc790f | 2 |
| U10-T07 | done | kine-builder | kine-reviewer | 85e4598b | 2 |
| U10-T08 | done | kine-builder | kine-reviewer | cd00892d | 2 |
| U10-T09 | done | kine-builder | kine-reviewer | c90b320a | 2 |
| U10-T10 | done | kine-builder | kine-reviewer | ba14d1d8 | 1 |
| U10-T11 | done | kine-builder | kine-reviewer | 2e473415 | 1 |
| U10-T12 | done | kine-builder | kine-reviewer | ceaad577 | 1 |
| U10-T13 | done | kine-builder | kine-reviewer | c103445e | 1 |
| U12-T01 | done | kine-builder | kine-reviewer | 12a9b861 | 1 |
| U12-T02 | done | kine-builder | kine-reviewer | 063953fa | 1 |
| U12-T03 | done | kine-builder | kine-reviewer | 495bb9d0 | 1 |
| U13-T01 | done | kine-builder | kine-reviewer | c45c97e5 | 1 |
| U13-T02 | done | kine-builder | kine-reviewer | bf8ca872 | 1 |
| U13-T03 | done | kine-builder | kine-reviewer | ea1a906c | 1 |
| U13-T04 | done | kine-builder | kine-reviewer | 94b3ce44 | 1 |

## Token use per slice (owner fills from `out/run/usage.tsv` at slice close)

| Slice | Tokens | Notes |
|---|---|---|
| U0-T08 | done | kine-builder | kine-reviewer | 9800c837 | 1 |
| U0-T09 | done | kine-builder | kine-reviewer | 100bb1ed | 3 |
| U8-T01 | done | kine-builder | kine-reviewer | e8f67561 | 1 |
| U3-T07 | done | kine-builder | kine-reviewer | 08f8ee43 | 2 |
| U3-T09 | done | kine-builder | kine-reviewer | c90501a4 | 2 |
| U3-T08 | done | kine-builder | kine-reviewer | 92b99ef8 | 2 |
| U3-T11 | done | kine-builder | kine-reviewer | 6e0d9c64 | 1 |
| U3-T10 | done | kine-builder | kine-reviewer | fefff468 | 2 |
| U2-T05 | done | kine-builder | kine-reviewer | 748e6fca | 1 |
| U2-T07 | done | kine-builder | kine-reviewer | 36f33f16 | 1 |
| U2-T06 | done | kine-builder | kine-reviewer | 1dfd164f | 2 |

## Guard G15 baseline (U0-T06) and final count (U10-T04)

U0-T06 baseline, 2026-12-05: total raw 428, k-* 536 (matching lines), a warning "until U10".

Final, U10-T04, 2026-12-07: raw 0, k-* 0. `bash scripts/guard.sh` prints `  ok  G15` (no count lines, no warning). G15 has been an error since U10-T02.
