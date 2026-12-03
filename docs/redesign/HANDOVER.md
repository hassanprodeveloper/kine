# Redesign handover (2026-12-01)

> **Superseded in part by DL-66 (later on 2026-12-01).** The redesign no longer runs from a parent session: use `bash scripts/redesign-run.sh <IDs>` (`RUNBOOK.md`). Ignore §3 "How to work" (parent loop, chains, SendMessage) and §6 step 2; §2 progress, §4 owner items and §5 gaps still hold.

For the next parent (orchestrator) session. Read this file, then `RUNBOOK.md`, then the LEDGER status table. Do not re-read the plan history in `docs/archive/` (reads are denied) or finished verification reports.

## 1. Where things are

- Repo: `/Users/hassanprodeveloper/Projects/kine`. Branch `feature/app-design-system-update` (never commit to `main`, never push unless the owner asks).
- HOME_VARIANT = A, SETUP_VARIANT = A.
- Process: `docs/redesign/RUNBOOK.md` (lean workflow, DL-65, since 2026-12-01). Shared builder rules: `docs/redesign/CONVENTIONS.md`. One card per task: `docs/redesign/tasks/<ID>.md`; slice notes `tasks/S<n>.md`.
- Status: `docs/redesign/LEDGER.md` (task table). Rulings: `docs/redesign/DECISIONS.md` (append-only; never re-read in full, grep it). Unspecified items, owner questions and A-tagged assumptions: `docs/redesign/UNSPECIFIED.md` (U1–U49, Q1–Q31, C-1…C-7, A-1…A-30). Doc-sync record: `docs/redesign/DOC-SYNC.md`. Verification reports: `docs/redesign/verification/<ID>.md`, slice reports `S2.md`, `S3.md`.
- Design authority (read-only): `docs/kine-system-design-handoff/` (2026-11-30 update: setup, Providers, Skills; reference CSS now under `design/reference/ds/kine/`).

## 2. Progress

| Slice | Cards | Done | State |
|---|---|---|---|
| S1 Foundation | 4 | 4 | Verified |
| S2 Rework the canvas | 31 | 31 | **PASS** after 3 fixes (`17610e6`, `ce4d576`, `d539bd5`; behavior 88/88). **Owner sign-off pending** (§4). |
| S3 Docs sweep | 10 | 10 | **PASS** after fixes (`4f70635`, `ecd12d3`, `00a844d`). Nit left: the Esc row in `13-ui.md` §11 omits that Esc also closes dialogs. |
| S4 Remaining canvas features | 22 | 0 | **Next.** S4-T21 blocked on Q3. |
| S5 Home generation | 20 | 0 | After S4. Adapter rows S5-T16…T20 need fact files (§5). |
| S6 Setup, Providers, Skills | 20 | 6 (T01, T02, T03, T04, T08, T10) | Rest after S5 (RUNBOOK order). T07, T09, T15–T17 blocked on Q20, Q21, Q23, Q28, Q29. |
| S7 Polish | 5 | 0 | Last. |

Tip at handover: the commit that adds this file (after `00a844d`).

## 3. How to work (essentials of RUNBOOK + CONVENTIONS)

- Parent dispatches, never builds. Agents (fixed by `.claude/agents/`): `kine-builder` (Sonnet; one card or a chain of up to 4 dependent cards, one commit each, own worktree), `kine-reviewer` (Sonnet; reviews diff vs card, writes `verification/<ID>.md`), `kine-verifier` (Opus; once per slice), `kine-researcher` (Sonnet; only web access, official docs).
- Worktree per chain: `git worktree add .worktrees/<chain> -b task/<chain> feature/app-design-system-update`.
- Gate: `bash scripts/task-gate.sh <ID> [--static <screen>]... [--live <screen>]...` — runs `pnpm verify` (lint incl. design lints, typecheck, tests, build, guard), the card's behavior specs (headless Chromium), static screen + region diffs (gated ≤ 2 % or the `baseline.tsv` row), live-seeded diffs (recorded only).
- **Port 5180 is held by another session's worktree (`.worktrees/workflow-refine`) — not ours, do not kill it.** Always set a distinct free `FIXTURE_PORT` (e.g. 5391–5399) per concurrent gate; the gate refuses a busy port (HF-gate-port, `68a1c9f`). Tell every builder and verifier this.
- Per row: builder reports → parent re-runs the gate in the builder's worktree (exit code is the result) → `kine-reviewer` → PASS: rebase task branch onto the feature branch, `git merge --ff-only`, update LEDGER row, append to DECISIONS, commit only `docs/redesign/LEDGER.md docs/redesign/DECISIONS.md docs/redesign/verification/<ID>.md`; FAIL: send the fix list to the same builder (`SendMessage`), max 3 attempts, then mark blocked.
- Plan gaps (not builder defects): decide under DL-65 (nearest pattern, new `A-xx` row in UNSPECIFIED.md), log in DECISIONS, continue. No plan amendments for measurement mechanics.
- Owner test rules (still in force): **never launch Electron**, no e2e (`apps/desktop/e2e`) and no app-launching specs; headless fixture behavior specs ARE run (and gated). Where a card asks for e2e, the builder writes a headless replacement or reports "not covered (owner rule: e2e skipped)".
- Core tests time out under heavy parallel load; a failing file that passes alone is a flake.
- Parallel builders: the `A-xx` number can collide — the later merge renumbers.
- Slice close: docs-sync builder (`H/agents/docs-sync.md`) → `kine-verifier` (`task-gate.sh S<n>` over every screen, all behavior specs, every card, drift) → owner sign-off on live screenshots + new A-rows → `python3 -I scripts/token-report.py --since <date>` into LEDGER → Traject log (project "kine", id `bab61c3d-417a-4e36-bf92-37c316a64b57`) → new session for the next slice.
- Stop and ask the owner only for: data deletion/rewrite, force-push/history rewrite, an unspecified item blocking a whole slice, a row failing 3× and blocking others, an authority conflict the order does not settle. Batch owner questions once per slice.

## 4. Waiting on the owner

- **S2 sign-off** (`verification/S2.md` §6): live screenshots `out/gate/S2/*.live.png` (canvas-full-pipeline 5.68 %, canvas-app-view 2.74 %, canvas-node-spec 5.11 %, scene-review 3.18 %, scene-approve-confirm 1.82 %, scene-approved 2.40 %) and A-27…A-30 plus the A-18 extension.
- Visible live issues found by the S2 verifier: Mara's Sheet look chips cut off under the Ferry deck node (overlap) — fix now or in S4; a Generating card shows elapsed `1601310:10` (seed time vs real clock; S4-T09 adds a fixture clock).
- Open questions: Q20, Q21, Q23, Q28, Q29 (Skills); Q24 (provider set: Higgsfield vs OpenAI/Google, affects S5-T18/T19); Q30, Q31; C-7 (`permission_denied` — default: fail the attempt); U48 (refused approve shows no error); `autoDraftReview` setting has no trigger; delete tracked `docs/behavior-and-motion.md` (old copy)? Earlier: Q1–Q19, OPEN-1/OPEN-2, U29, U31 (all in UNSPECIFIED.md).

## 5. Known gaps and notes for the next slices

- **S5 research must be redone**: the fact files for S5-T16…T20 lived in a session scratchpad and are gone. Summary of what they found (2026-11-30): BytePlus 7 models (Seedance 2.5-flash/2.0/2.0-fast/2.0-mini, Seedream 5.0-pro/flash/lite; lite ID conflict); Kling limits differ from spec 05 (image size 50/30 MB, prompt 26k, `element_description` required, model ID naming); OpenAI gpt-image 2.5/2.6 (quality levels disagree between guide and reference); Gemini image guide documents only `/v1beta/interactions` while spec uses `generateContent` (ruling needed at S5-T19); MiniMax 7 V2 models vs 2 in spec 06, `prompt_expansion_mode` default `balanced` vs spec `disabled`. Re-dispatch `kine-researcher` (one per provider) writing into `docs/research/<date>/` before S5-T16.
- S2-T17 gap: the snapshot has no `scene_subject` rows, so character/prop sheets show no "Used in" line.
- S2-T13: `starter.prepare` runs after commit; unreadable catalog/settings would leave a node `preparing` (robustness note).
- PL-36 (H10 spec still says "Create videos"), PL-37 (dead `style-fields.*`), PL-38 (Backspace removes canvas nodes with no confirmation — React Flow default; decide in S4-T18) parked in `docs/spec/PLAN.md` Open items.
- Stale agent worktrees under `.claude/worktrees/agent-*` (all merged or obsolete) can be removed with `git worktree remove --force <path>`; the main checkout's index must never stage them (they were once staged by accident and unstaged).

## 6. Next actions (in order)

1. Ask the owner for the S2 sign-off (§4) once; record it in LEDGER. Log Traject entries for S2 and S3 (or put the summaries in the final report if Traject is unreachable). Token report into LEDGER.
2. Start S4 in a new session: read `tasks/S4.md` and the first chain's cards; build in chains of ≤ 4 dependent cards, parallel only with disjoint files and never two schema/migration rows at once.
