# FB2-T04a review

Core-only diff (no renderer/main files): desktop-UX pass, shots and probe do not apply. Gate: `out/gate/FB2-T04a/summary.txt` PASS. `bash scripts/guard.sh`: PASS. No baseline.tsv change.

## Checks
- summary.ts (`summary.ts:12-26`): heading, newest first, one line per step, ≤2000, over-long line truncated with `…`. OK; tests `summary.test.ts:24,34`.
- session.ts: lock FIFO + abort (`session.ts:80-107`); reason order matches card (`session.ts:127-145`); new-session transaction + `brain.rebuild` turn + event (`session.ts:176-198`); `recordTurn`/`markStale` (`session.ts:200-224`). OK. A-FB2-T04a-5 records the signature deviations.
- runner.ts: film lock before limiter, released after row close (`runner.ts:415-442`); fresh/replay/chunks skip it; system = pack, user = summary + step message, resume set (`runner.ts:512-545,596`); markStale on stopped/timed out/failed, `session_missing` → one new session without an attempt (`runner.ts:655-666`); success → `recordTurn` (`runner.ts:686`); second invalid does not stale (`runner-session.test.ts:253`). OK.
- Docs: 18 §4.4 and §4.5 updated in the same commit; OPEN A-FB2-T04a-5 added. OK.
- Boundaries: core imports neither electron nor react; vendor-neutral. No new table, command or query.
- Behavior specs: no user-visible copy or shared component changed; the reason strings are not yet shown in the UI.

## Findings
- Important: the acceptance line "lessons appear in the step message, never in `system`" has no test. `grep -i lesson runner-session.test.ts` returns nothing. `runner-session.test.ts:235` only checks that instructions are absent from `system`.

## Advisory
- Test names for the same-session retry-via-`continue` and the "gate closed sends today's requests" check are not distinct in `runner-session.test.ts`. The existing `runner.test.ts` covers the gate-closed case.

## Fix list
1. Add a test in `runner-session.test.ts`: with an applicable lesson, the lesson text is in the `user` step message (under `LESSONS_HEADING`) and never in `system`.

RESULT: FAIL
