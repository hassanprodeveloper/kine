# Kine design handoff (2026-11-30)

See `CHANGELOG.md` for what changed. Reference screens: 24 (home, canvas, scene review, first-run setup, Providers, Skills).

- `PROMPT.md`: whole-app design migration (single agent). Set HOME_VARIANT first.
- `PROMPT-2-canvas-and-home.md`: orchestrator prompt for the canvas rework, doc sync, remaining canvas features, then home generation. Uses planner, reviewer, builder and verifier sub-agents.
- `agents/`: role briefs the orchestrator hands to sub-agents (analysts, planner, reviewer, builder, verifier, docs-sync).
- `AGENT-GUIDE.md`: why this works and how to run it.
- `design/`: the design system and approved screens. Read-only in the app repo.
  - `SCREEN-MAP.md` screen to file map, class list, icon map
  - `tokens/` tokens.css, tokens.json, fonts
  - `components/` bundle.css plus one README per component
  - `docs/` workflow-requirements.md (canonical workflow, W-IDs), behavior-and-motion.md (behavior checklist), onboarding-setup.md and providers-and-skills.md (O, PV, SK IDs), foundations, shell, canvas, states, home generation, accessibility, motion, Electron notes
  - `reference/` approved screens as HTML and PNG
- `scripts/`: `shot.mjs`, `diff.mjs`, `lint-tokens.mjs`, `lint-motion.mjs`. Install dev deps in the app repo: `npm i -D playwright pngjs pixelmatch`, then `npx playwright install chromium`.

Unzip the contents into `docs/kine-system-design-handoff/` in the app repo (the folder that holds this README), then paste `PROMPT.md` into the agent.
