# FB2 drift sweep

Checked docs/spec/18, 08, 02, 03, 12, 13 against `packages/core/src/llm/brain`, runner, claude-cli backend, commands and queries. No path:line citations existed in the FB2 sentences.

Changes:
- 18 §2 Change: session rebuild on backend/model change is built (was "not built until FB2").
- 18 §3 Delivery: states `--append-system-prompt-file` (`buildArgs`); first-user-message fallback marked (not built).
- 18 §4.2: `brain_turn.session_id` NULL for a replay turn (matches 02).
- 18 §4.4: `BRAIN_TOKEN_CAP` is null (rule inert); compaction detection (not built).
- 18 §5: replay transcript and `brain.switch` (not built); today's rebuild sends `journalSummary`.
- 03 `brain.updated`: states now emitted by the session, not "always none, 0, 0".
- PLAN.md Open items: one FB2 drift line.
