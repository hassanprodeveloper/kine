# Film brain decisions (append-only)

- 2026-12-07 Owner: add a per-film brain and persistent context (DL-134 to DL-137). One film is one canvas, one provider, one session. No chat UI, no worktrees, no multiple sessions per film for now; more sessions may come later.
- 2026-12-07 Owner: the workflow, the director and the step order are enforced by Kine; the brain executes steps and never improvises the workflow. Token use must be reduced and measured, not open-ended.
- 2026-12-07 Owner: default brain is Claude Opus at medium effort; provider is chosen when the film is created or in the Film settings node; later providers (Codex, Droid, GLM, Pi, Codebuff, Antigravity, others) are added one plan each.
- 2026-12-07 Owner: import the user's Claude skills from the home folder (not project-level) only if no permission is needed; filter them for relevance with a low-effort model; Kine-made skills also show; other agents' skills follow with their backends.
- 2026-12-07 Owner: this work lives in a separate plan directory (`docs/film-brain/`) on its own branch (`feature/film-brain`).
- 2026-12-07 Owner: take the recommended defaults for the open questions: `kine-researcher` verifies ACP and CLI facts before provider design; models are manifest-first with live discovery later; a new plan directory on its own branch.
- 2026-12-07 Parent: Orca (`stablyai/orca`) was studied read-only for its structure (terminal wrapper plus structured layer with ACP, capability declarations, app-owned transcript journal, home-root skill scan). Nothing was copied. Summary in `FB/README.md`.

- 2026-12-07 Parent (research applied): `kine-researcher` wrote `RF/`. Changes to the plan: cache lifetime is 1 h on a subscription (5 min on usage credits), so the idle-resume rule reads the reported lifetime; the CLI records the system prompt on the first request, so the context pack is passed identically on every turn; the CLI auto-compacts near 367K tokens, so Kine's cap sits below it and a compaction rebuilds the session; resumed runs report cumulative cost, so the meter differences consecutive totals; ACP has no structured-output field, so ACP backends run `prompt-only`; no CLI lists models, so the model list is manifest-first.

## Results recorded by owner-run rows

(FB0-T02 and FB0-T03 outputs are pasted here with date, CLI version and command.)
- 2026-12-08 Owner (A-FB-2 ruled): the per-node queue was never committed or pushed (origin/feature/ui-redesign-using-react-aria is in main and has no queue; no stash or tree holds it). Build the FB2-T04a per-film lock on the existing FIFO limiter in `packages/core/src/llm/runner.ts`. If the queue turns up later it merges as its own change.
- 2026-12-08 FB2-T06: kept replay: FB0-T02 not recorded.
