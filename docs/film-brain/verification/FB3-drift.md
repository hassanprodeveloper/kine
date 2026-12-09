# FB3 drift sweep

Checked 18 §5, 08, 03, 13 against registry.ts, transcript.ts, runner.ts, BrainDialog.tsx. No path:line citations found; names, payloads and errors match.

Change: docs/spec/18-film-brain.md §5 "Declared capabilities": said registration fails; code throws `internal` from `checkCapabilities`, run by `LlmRegistry.verify()` at engine start (`register` is synchronous). Reworded.

No "(not built)" items; no PLAN.md change.
