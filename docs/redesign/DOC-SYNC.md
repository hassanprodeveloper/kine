# Docs sync

One section per slice. Brief: `docs/kine-system-design-handoff/agents/docs-sync.md`. Inputs: `docs/redesign/A2-docs.md`, `docs/kine-system-design-handoff/design/docs/workflow-requirements.md`, the slice's commits. S3-T10 writes the final sweep record into this file.

## S1 Foundation check (S1-T01..S1-T04)

Commits read: `8f8a8ac` (T01), `3881161` (T02), `47d8f74` (T03), `533ec39` (T04) and their verification records `docs/redesign/verification/S1-T0{1..4}.md`. S1 is harness and one primitive; no workflow behavior changed.

### A2 rows that belong to S1

None. A2 §1 rows all concern the canvas workflow, the PRD, the spec, plans and agent rules (S2, S3). A2 §4 lists `apps/desktop/tests/visual/README.md` as correct; S1 only added sections to it.

### Doc statements S1 added, checked against the code

| Doc | Statement | Code checked | Result |
|---|---|---|---|
| `docs/spec/13-ui.md:238` | Toast: title, optional line, optional action; bottom-right via `ToastHost` in `AppShell`; 6 s auto-dismiss unless it has an action; results only, no error variant (G3); no OS notification yet | `apps/desktop/src/renderer/ui/Toast.tsx` (`TOAST_DURATION_MS = 6000`, `ToastSpec` has no tone/error field, action toasts get no timer), `ui/ToastHost.tsx`, `shell/AppShell.tsx:3,28` | matches |
| `apps/desktop/tests/visual/README.md` "Live-seeded fixtures" | stub port as `window.kine`; answers `project.snapshot` and `script.versions`, errors on other queries, records commands in `window.__kineFixtureCommands`, acks with `null`, no frames; seeds `canvas-full-pipeline`, `canvas-app-view`, `scene-review`; seed from `canvas-data.ts` + `scene-data.ts`; dev/test only | `fixtures/live/stub-client.ts`, `fixtures/live/LiveFixture.tsx`, `fixtures/live/seed.ts:5-6,124`, `fixtures/FixtureRoot.tsx:4-18` | matches |
| same, "Region boxes" | routes `ds/kine/<path>` and fonts to `REF/ds/kine/` (`design/reference/ds/kine/`), blocks other requests, exits 1 on a failed stylesheet or a non-dark `--bg`; selector list; `<class>.<index>` names; `*.icons.txt` with `glyph=<hash>`; masks `x,y,w,h` | `apps/desktop/tests/visual/measure-regions.mjs:3-7,41,47-60,120,132-134,179`, `crop.mjs`, `regions.sh` | matches |
| `docs/redesign/baseline.md:79` | "9 React Flow nodes (… four Sheets …)" | S1-T03 verification:39 (Sheet nodes in the DOM, outside the frame) | clarified in place (one sentence added) |

### Files changed by this sync

- `docs/redesign/baseline.md`: one sentence added after the live table (Sheet nodes in the DOM but outside the frame).
- `docs/redesign/DOC-SYNC.md`: this file (new).

### Statements deliberately left

| Statement | Reason |
|---|---|
| `AGENTS.md` sources of truth without the handoff (brief step 3) | S2-T01 (`4d7d77a`, verified PASS) makes exactly this change; its merge is held until the S1 slice passes (LEDGER row S2-T01). Editing it here would conflict with that merge. |
| `docs/PRD.md` has no link to `workflow-requirements.md` (brief step 2) | Assigned to S3-T01 (PLAN.final §4 S3). Other plan/agent-guideline links: S3-T06, S3-T09. |
| Old-workflow statements still in `docs/PRD.md`, `docs/spec`, `docs/plans`, `docs/process`, `AGENTS.md` (grep below) | Belong to S2-T01 and S3-T01..T09; S1 added none of them. |
| `docs/redesign/PLAN.final.md` S1-T03 Refs say the seed reuses `canvas-app-view-data.ts`; the code uses `canvas-data.ts` + `scene-data.ts` only | The plan is the approved input, not a doc to sync; the shipped doc (visual README) states what the code does. |
| `docs/redesign/LEDGER.md:62` gives "characters flag off" as the reason Sheet nodes are not seen | LEDGER is not edited by docs sync (instruction). |

### Grep check (run 2026-11-28 on this branch)

Command per phrase: `git diff 9cee78e..HEAD -- docs/spec docs/PRD.md AGENTS.md apps/desktop/tests/visual/README.md | grep '^+' | grep -ci "<phrase>"` (lines added by S1), and `grep -rli "<phrase>" docs/PRD.md docs/spec docs/plans docs/process AGENTS.md | wc -l` (files still carrying it).

| Phrase | Added by S1 | Files still carrying it (owner task) |
|---|---|---|
| Create videos | 0 | 8 (S3) |
| autopilot | 0 | 15 (S2-T01, S3) |
| sub-canvas | 0 | 6 (S3) |
| Style node | 0 | 3 (S2-T01, S3) |
| Approve list | 0 | 2 (S3) |
| three images per character | 0 | 0 |
| presentation-only | 0 | 1 (S2-T01) |

### Open owner questions

- Q13 (PLAN.final §8.1): Toast 6 s auto-dismiss (`Toast.md`) vs B&M §6 "Unspecified"; code uses 6 s.
- Q17: OS notification for a background window (`Toast.md:3`) not built; `13-ui.md:238` says so.
- `docs/behavior-and-motion.md` (untracked copy of the handoff file): left; owner decides (A2 §1.12).

## S2 Rework the implemented canvas (S2-T01..S2-T20)

Commits read: S2 task commits since 2026-11-28 on `feature/app-design-system-update` and their verification files `docs/redesign/verification/S2-*.md`; inputs: `A2-docs.md`, the `DECISIONS.md` lines tagged docs-sync. S2-T01 already carried the A2 rows for the removed Style node, autopilot and the shots sub-canvas in the spec; the rest of A2 §1 belongs to S3 (PRD, README decision log, plans, agent rules).

### Statements replaced

| Doc | Was | Now | Code checked |
|---|---|---|---|
| `docs/spec/03-api-contract.md:121` (`scene.detail`) | `number` "from the folder name"; `filmLook` without the flag | number falls back to the 1-based position by `order_key`; `filmLook.overridden` and its five nullable fields | `queries/scene-detail.ts:31-36`, `scene-detail/film-look.ts:16-27` (matches) |
| `docs/spec/08-llm-backends.md:285` | `scene.splitShots` triggered by "Generate videos" / autopilot | "Generate videos" (Shots node created) | `llm/steps/split-shots.ts` |
| `docs/spec/08-llm-backends.md` §9 split-shots row | film.md, dialogue, capability card as inputs | built inputs (slugline, summary, scene text, `maxDurationSec`) listed; the rest marked target | `split-shots.ts:83-88` |
| `docs/spec/13-ui.md:85` | cards "inside `sheet` / `shot` nodes" | `sheet` / `shots` (no `shot` node) | `canvas/nodeTypes.ts` |
| `docs/plans/slice-2.md:194` | unlock hint without the final period | with the period | `look` refusal text |
| `docs/plans/slice-2.md:174` and `scene-detail/film-look.ts:2` | Q-2-2 cites `05-provider-layer.md:284` | `:297` (the style-block sentence) | `05-provider-layer.md:297` |
| `docs/redesign/tasks/S2-T17.md:9` | cites `13-ui.md:82` | `:78` | `13-ui.md:78` |
| `docs/redesign/tasks/S2-T18.md:8` | "C3 fixture specs (selection edge)" | says the edge leaving the selected node, per C3 | `C3-selection-edge.fixture.spec.ts:4-5` |
| `docs/redesign/DOC-SYNC.md:19` (S1 table) | `REF/ds/` | `REF/ds/kine/` | `measure-regions.mjs:3,153` |
| `docs/redesign/UNSPECIFIED.md` | no U48; A-18 only Script | U48 added (§8.1); A-18 extended to the scene panel | `ScenePanelLive.tsx:171` |
| `shot-commands.test.ts:113`, `GenerationCard.tsx` ~:230 | test title "answers existing"; progress-bar comment above `SHOWS_PROMPT` | title says `created: false`; comment moved to `WITH_PROGRESS` | comments and a title only |

### Statements deliberately left

| Statement | Reason |
|---|---|
| A2 §1 rows for PRD, README decision log, 02/04 (`autopilot_json`, `paused`), 08 steps table, 09, 01, plans, process, agent rules (`autopilot`: 13 files, `Style node`: 6, `Create videos`: 4, `sub-canvas`: 3 still in `PRD.md`, `spec`, `plans`, `process`) | S3-T01..T09 (PLAN.final §4). S2 did not add any. |
| README "PRD issues" table citing old rows (S2-T01 note) | S3. |
| Q-2-44 ruling (sheet/style positions in `layout.ts`) | Historic plan text in `slice-2.md`; style node is gone. Not edited. |
| `classifyFramed` assertion for a node overlapping an over-pane box (S2-T10e follow-up) | Test code, outside docs sync; not done here. |
| Rule 8 wording for the framing offset; canvas-app-view plan-text notes (S2-T10f); S6 baseline ruling (S6-T03) | `PLAN.final.md` is the approved input; amended at amendment 6 / the S6 sync. |
| `PLAN.final.md:140,1391` `REF/ds/` | Same. |

### Open owner questions

- U29 (scene name vs slugline) and U48 (refused `scene.approve` closes the confirmation with no error): both built as the table says; confirm or rule.
- S2-T11b: scene-approved reference conflicts with itself (S04 row meta vs panel); S2-T14 rules on it.
