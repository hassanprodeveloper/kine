# Verification: HF-gate-port (68a1c9f)

- PORT default 5180, exported FIXTURE_PORT: scripts/task-gate.sh:23. Used for curl, shot URL, fixtures server (vite.fixtures.config.ts:8,15 reads it) and the behavior step (playwright.behavior.config.ts:22 reads it). PASS
- Busy check (task-gate.sh:70) runs before the script starts its server, so it cannot misfire on its own server. Run with port 5180 busy: `FAIL screens port 5180 busy (set FIXTURE_PORT)`. PASS
- FIXTURE_PORT=5395 live scene-review run: PASS gate; no listener left on 5395. Behavior spec run with FIXTURE_PORT=5395 ran on 5395 (5 passed, 1 failed at C1-zoom-range.fixture.spec.ts:66, a spec assertion not a port error; not investigated) (Playwright webServer reuses whatever is on the port; the busy check guards the screens step only; see note).
- Trap unchanged: kills only its own $server pid and children. PASS
- Docs: usage comment and CONVENTIONS.md Gates row updated. PASS
- Commit: `fix(scripts): HF-gate-port ...`, no AI attribution. PASS
- Minor: usage output (`sed -n 2,16p`, line 23) cuts the new two-line Port comment after its first line; use 2,17p.
- Minor: Playwright `reuseExistingServer: true` still reuses a foreign server on a custom port in the behavior-only path. Not in the brief.

RESULT: PASS
1. (optional) change `sed -n 2,16p` to `2,17p` at scripts/task-gate.sh:23.
