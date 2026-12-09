# Film brain plan: per-film provider, persistent context, skills import (DL-134 to DL-137)

Owner request 2026-12-07. Branch `feature/film-brain` (cut from `main` at `eddd3635`, which contains the merged ui-kit plan; worktree `/Users/hassanprodeveloper/orca/workspaces/kine/Film-Brain-2`). Runner `scripts/plan-run.sh` (reads `docs/process/active-plan`). Same plan layout and workflow as `docs/film-workflow/` and `docs/ui-kit/` (DL-65, DL-66). Spec: [`docs/spec/18-film-brain.md`](../spec/18-film-brain.md).

Abbreviations: `C/` = `packages/core/src/`, `S/` = `packages/schema/src/`, `R/` = `apps/desktop/src/renderer/`, `FB/` = this directory, `RF/` = `docs/research/2026-12-07/film-brain.md`.

## Goal

1. A film is one canvas with one **brain**: provider, model and effort chosen per film (default Claude, Opus, medium).
2. Claude keeps the film's context in **one persistent session**, so it does not need the same guide, rules and style resent on every step, while **Kine alone drives the workflow** and the brain only returns schema-validated output (FB-R1). Token use is measured, capped and shown.
3. The provider layer is ready for more backends (Codex CLI, ACP agents such as Gemini CLI, Droid, OpenCode, Antigravity) without touching steps, schema or canvas.
4. The user's Claude Code skills are listed in Kine, sorted for relevance to a film studio by a cheap model, and added to Kine on request; skills made in Kine are listed too.

Out of scope: any chat UI or chat workflow; more than one session per film; worktrees; a second shipped vendor backend; project-level Claude skills; editing anything under `~/.claude`.

## Study behind the design (read-only, 2026-12-07)

`stablyai/orca` (Orca) was read for structure only (no code copied): a terminal wrapper table for many agents plus a structured layer (Claude through its SDK, Codex through its app-server, others through ACP with a small per-agent dialect); capabilities declared per agent and checked at registration; a session record with the provider's own session id and an app-owned transcript journal; skills discovered by scanning fixed home roots with frontmatter-only reads, depth caps, caching and no read prompt, and no relevance ranking (the triage here is new). Where it matters, spec 18 says what was taken and what was changed.

## Slices (vertical: each ends with something a user can see or a gate can prove)

| Slice | What the user gets | Rows | Spec |
|---|---|---|---|
| [FB0](tasks/FB0.md) Facts and spikes | Verified facts and measurements that decide the warm-mode gate; no product change | 3 | 18 §4.7, §8 |
| [FB1](tasks/FB1.md) Film brain | Pick provider, model and effort per film (create form and Film settings node); every film step runs with them | 3 | 18 §2 (DL-134) |
| [FB2](tasks/FB2.md) Film session | Claude remembers the film across steps; token meter, Reset context, rebuild rules | 6 | 18 §3–§4 (DL-135) |
| [FB3](tasks/FB3.md) Provider seam | Per-film backend resolution, capability checks, replay mode proven by the fake backend, ACP decision | 4 | 18 §5 (DL-136) |
| [FB4](tasks/FB4.md) Skills import | "From Claude Code" skills, relevance-sorted, Add to Kine | 5 | 18 §6 (DL-137) |

21 rows. A cut may split a row, so expect 22–28 cards.

## Order

```
FB0 ─ T01 (facts) ─┬─ T02 (warm-mode spike, owner runs) ─┐
                   └─ T03 (skills access spike) ─────────┤
FB1 (needs T01 for the model list) ── FB2 ── FB3          │
FB4 (needs T03) ─────────────────────────────────────────┘
```

- FB1 first among the product slices: FB2 and FB3 read the film's brain.
- FB2-T01/T02 (pack, journal, token columns) are safe before the FB0-T02 result. FB2-T03 onward is built behind the gate: **warm mode ships off** and the default flips only in FB2-T06 after FB0-T02 is recorded (FB-R4).
- FB4 depends only on FB0-T03 and can run in a second lane after FB1 (disjoint files: skills code and the Skills page).
- Lanes: lane A = FB1 → FB2 → FB3; lane B = FB4. At most two lanes (film-workflow README §4).

## Gates per slice

1. Each row: `bash scripts/task-gate.sh <ID>` green (`pnpm verify`, lints, guard, the card's behavior specs; new UI rows use kit controls, DL-126).
2. `packages/core` and `packages/schema` logic is test-first.
3. No test calls a real provider or reads a real key; evidence from the real CLI is a recorded fixture, or an owner-run spike script whose output is pasted into `FB/DECISIONS.md` (FB0-T02, FB0-T03).
4. Slice close: `bash scripts/plan-run.sh --close <slice>` (Opus verifier: gates, acceptance lines, drift against spec 18).
5. After each slice's PASS, the parent logs one Traject task for the slice (global instruction "Traject Task Logging"), drafted from the real commits.
