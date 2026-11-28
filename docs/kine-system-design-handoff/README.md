# Kine design handoff

- `PROMPT.md`: paste into the agent. Set HOME_VARIANT first.
- `AGENT-GUIDE.md`: why this works and how to run it.
- `design/`: the design system and approved screens. Read-only in the app repo.
  - `SCREEN-MAP.md` screen to file map, class list, icon map
  - `tokens/` tokens.css, tokens.json, fonts
  - `components/` bundle.css plus one README per component
  - `docs/` behavior-and-motion.md (the behavior checklist), foundations, shell, canvas, states, home generation, accessibility, motion, Electron notes
  - `reference/` approved screens as HTML and PNG
- `scripts/`: `shot.mjs`, `diff.mjs`, `lint-tokens.mjs`, `lint-motion.mjs`. Install dev deps in the app repo: `npm i -D playwright pngjs pixelmatch`, then `npx playwright install chromium`.

Unzip the contents into `docs/kine-system-design-handoff/` in the app repo (the folder that holds this README), then paste `PROMPT.md` into the agent.
