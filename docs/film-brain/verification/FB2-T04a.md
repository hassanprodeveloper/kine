# FB2-T04a verification

Core-only diff (no renderer/main window code): no desktop-UX pass, no shots, no probe.txt (none produced). Gate: `out/gate/FB2-T04a/summary.txt` = ok verify, PASS gate (guards PASS in verify.log).

## Checks
- summary.ts: heading, newest-first, one line per step, brain.* skipped, whole-line drop, single-line `…` truncation (`summary.ts:14-26`); tests incl. 50-turn ≤2000 (`summary.test.ts:24`).
- session.ts: FIFO per-film lock with abort (`session.ts:80-110`); reason order matches card/spec (`session.ts:140-160`); new session in one tx: old row `reset`, insert, `brain.rebuild` turn, `brain.updated` (rebuildReason omitted for first step) (`session.ts:186-208`); `recordTurn` est_tokens sum, CLI updated → stale (`session.ts:211-221`); `markStale` writes `brain.stale` turn (`session.ts:223-231`).
- runner.ts: lock taken before limiter slot, released after row close, only for `session` mode (`runner.ts:415-441`); system = pack.text, user = summary (new only) + step message, resume = native id (`runner.ts:512-545`, `:596`); session_missing → markStale + one new session without counting an attempt (`runner.ts:655-665`); cancel/timeout/failure → stopped/timed out/failed; second invalid output leaves the session warm (`runner.ts:700-716`, test `runner-session.test.ts:266`); journal turns carry session id (`runner.ts:633`); `warmMode?`/`tokenCap?` deps (`runner.ts:131-134`).
- Gate closed: default `WARM_MODE_ON` keeps today's requests (`runner.ts:282`, `warm-gate.test.ts:16`); the existing runner tests ran inside `pnpm verify`.
- Acceptance tests present for every listed case (`runner-session.test.ts:101-271`).
- Docs: 18 §4.4 reason strings and §4.5 lock-before-slot updated in the same commit. A-FB2-T04a-5 added to OPEN.md for the `cacheLifetimeMs` storage and the `prepareTurn` signature deviation; it names no reference pattern, but it is a documented code-level assumption, so I note it as minor.
- Files: all inside the card's Files, plus OPEN.md (A-row). No data-model, IPC or persistence change beyond `brain_session`/`brain_turn` writes and the existing `brain.updated`.
- Grounding: no new external values. Behavior specs: copy and shared components unchanged, so none apply.

## Advisory
- `markStale` is a no-op unless the row is `warm`. This is fine, but a `reset` row is never re-marked.
- The `context reset` string is used as a fallback when a stale row has no `brain.stale` turn. FB2-T04b should set it explicitly.

RESULT: PASS
