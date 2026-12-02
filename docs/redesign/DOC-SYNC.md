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
- `docs/behavior-and-motion.md` (tracked, older copy of the handoff file, lacks §5b): left; owner decides (A2 §1.12).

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

## S3 Docs sweep (S3-T01..S3-T10)

Commits read: T01 `60d302e`, T02 `22ff12a` + `8c54915`, T03 `45b9cba`, T04 `5532158` + `202a978`, T05 `7850948`, T06 `76f44c7`, T07 `6fd8c7b`, T08 `5818117`, T09 `813d07b`, and the fix for T10 on branch `task/S3-b` (all ten tasks are in its history). Inputs: `A2-docs.md` §1-§2, §4, `workflow-requirements.md`.

### Files changed by S3

| Task | Files |
|---|---|
| T01 | `docs/PRD.md` |
| T02 | `docs/spec/02-domain-model.md`, `04-state-machines.md` |
| T03 | `docs/spec/01-architecture.md`, `03-api-contract.md`, `08-llm-backends.md`, `09-offline-errors.md` |
| T05 | `docs/spec/16-studio.md`, `docs/spec/README.md` (DL-42/43/45/46 cross-links) |
| T06 | `docs/spec/PLAN.md` |
| T07 | `docs/plans/slice-{1,2,3,5,6,7}.md`, `group-B.md`, `slice-B.md` (banner; DL-15 quote amended) |
| T04 | `docs/spec/13-ui.md`, `14-testing.md`, `docs/redesign/UNSPECIFIED.md` (U49) |
| T08 | `docs/PHASE-2-STATUS.md`, `docs/kine-system-design-handoff/MIGRATION.md` (banner and A2 §1.10 rows only), `packages/schema/src/entities.ts` (one comment) |
| T09 | `docs/process/README.md`, `docs/process/review-checklists.md` |
| T10 | this file; `docs/redesign/UNSPECIFIED.md` (U49 path); `docs/spec/05-provider-layer.md:382` (fix commit) |

### Statements replaced

| Doc | Was | Now |
|---|---|---|
| `PHASE-2-STATUS.md` §4 | core, schema, every command and query "unaffected, kept as is" | core commands, queries and migrations change where `workflow-requirements.md` requires |
| `PHASE-2-STATUS.md` §4, :52 | Style and ShotCard listed for restyle; "dark tokens (DL-38)" | removed or rebuilt, not restyled; "replaced by DL-48" |
| `MIGRATION.md` banner | none | audit of the first migration; the handoff workflow and PROMPT-2 win where they conflict |
| `MIGRATION.md` 24, 26, 30, 109-113, 169, 174-177, 199 | sub-canvas kept; list approval; no design for Style node; prompt forbids IPC changes; no Style edges; "Create videos"; no variant menu, avatars, lock | superseded by W22, W19, W1, PROMPT-2, W6, W20, W12-W13, W2/W24, W23 |
| `schema/src/entities.ts:102` | `scene.autopilot_json`: `{stage, status, updatedAt}` | unused, never written (W21, DL-50); kept because migrations are forward-only |
| `process/README.md:22` | Phase 3 Studio, no pointer | points to `docs/redesign/PLAN.final.md` |
| `process/review-checklists.md:41-42` | 13 §14 token (DL-38); light-theme ban | `tokens.css` token or `bundle.css` class (DL-48); ban deleted |
| `05-provider-layer.md:382` | Claude checks "run only in autopilot or when the user presses **Check**" (a leftover T03 missed) | "run only when the user presses **Check**"; autopilot is removed and nothing generates automatically (DL-50) |
| `UNSPECIFIED.md` U49 | `canvas/design/GenerationCard.tsx:511` | `apps/desktop/src/renderer/cards/GenerationCard.tsx:511` (the file that holds the handler) |

### Statements deliberately left

| Statement | Reason |
|---|---|
| A2 §1.10 code comments (`ScenesNode.tsx:4`, `StyleNode.tsx`, `commands/style/update.ts:1`, `domain/style.ts`, `domain/layout.ts`, `store/types.ts:22`, `queries/project-snapshot/nodes.ts:4`) | Already replaced in S2 (grep: no "approves the list", no Style-node header, no `sceneId` open-scene comment). |
| `MIGRATION.md` "No design exists" at :36, :39 (onboarding, Settings pages) | Not Style-node rows; still true. |
| `AGENTS.md`, `.claude/skills/kine-*`, `.claude/agents/kine-*` | S2-T01 put the handoff first in `AGENTS.md` (item 0). `kine-planner.md:12` and `kine-slice-plan` step 1 list sources for Kine slice plans without an order; they do not disagree with it. No change. |
| DL-38 row in `docs/spec/README.md:70` | Already marked superseded by DL-48. |
| `docs/plans/slice-9.md:142` ("Never in autopilot's submit path: the result is never submitted automatically") | Left: it is a negative statement (nothing is submitted automatically), which DL-50 keeps true. `slice-9.md` is not in the T07 banner list and A2 §4 marks it as correct. |
| `autoDraftReview` (project setting, `entities.ts:84`, `02-domain-model.md:45`) | left (owner): its trigger was removed with the autopilot step from the 08 diagram (DL-50), so nothing sets or reads it. Remove the field, or give it a trigger, is the owner's call. |
| `scene.autopilot_json`, `AutopilotSchema`, snapshot `autopilot` | Kept; migrations are forward-only. Unused (see above). |
| `PHASE-2-STATUS.md` "Style node" in history rows (:69) | Historical record of task 2.04. |

### Handoff conflicts for the owner (read-only, not edited)

A2 §2, resolved by the authority order (reference HTML, then W-rules):

1. `design/docs/canvas-and-nodes.md:11` (Scene Shots sub-canvas) vs W22 and `canvas-full-pipeline.html`: the Shots node on the root canvas wins.
2. `design/docs/canvas-and-nodes.md:7` (`node-width` 320 / `node-width-sm` 264) vs the reference widths (300/340/280/360/828/440/300): the reference markup wins.
3. `design/docs/canvas-and-nodes.md:3` (Idea, Script, Scenes and sheets, Shots) vs W1 (adds Film, Video editor): W1 wins.
4. `canvas-and-nodes.md:9` ("edge from the selected node") vs `canvas-nodes.md:15`: C3 wins, the leaving edge (`MIGRATION.md:170` applies it).
5. `app-shell.md:6` (settings and help pinned to the bottom) vs the reference sidebars: the reference wins (`MIGRATION.md:195`).
6. `motion-and-performance.md:11` (editor keys J K L, I O, S) vs W7 (no editor behavior in V1): W7 wins; no editor keys.

None edited.

Read-only handoff rows of A2 §1.12, reported and not edited: `AGENT-GUIDE.md:41` ("Presentation only"), `PROMPT.md:37` and `:90` ("Do not change data flow, IPC, stores, persisted formats or business logic"). PROMPT-2 §2 supersedes them for this run. `MIGRATION.md` is the one handoff file the migration writes; T08 edited only its banner and the A2 §1.10 rows.

Tracked `docs/behavior-and-motion.md` (an older copy of the handoff file; it lacks handoff §5b, "Setup, Providers and Skills"): left; the owner decides whether to delete it (docs-sync rule 1, no parallel copies).

### Grep table (run 2026-12-01 on `task/S3-b` after all ten tasks)

Command: `grep -rniE "<phrase>" docs/PRD.md docs/spec docs/plans docs/process AGENTS.md .claude/skills .claude/agents docs/PHASE-2-STATUS.md`. 96 hit lines remain across the seven phrases; none of them states the old workflow as current. Every remaining hit, by file:

| Phrase | File (lines) | Reason it stays |
|---|---|---|
| Create videos | `spec/README.md:51, 84, 104` | Decision-log history: DL-19 shown superseded by DL-52; the contradiction row quotes both names. |
| Create videos | `spec/PLAN.md:147, 522` | 147: row marked superseded; 522: PL-36 names the stale test string on purpose. |
| Create videos | `plans/slice-1.md`, `slice-3.md` (banner at line 3; hits at 28/32, 297, 721-745, 952, 157) | Superseded slice plans (T07 banner, DL-49); quote the old spec text they were built from. |
| autopilot | `spec/README.md:42, 82` | DL-10 row ("Amended by DL-50") and DL-50 itself. |
| autopilot | `spec/02-domain-model.md:118`, `03-api-contract.md:97`, `04-state-machines.md:167`, `05-provider-layer.md:382`, `PLAN.md:262` | Statements that autopilot is removed or that `autopilot_json` is unused and kept (forward-only migrations). |
| autopilot | `plans/slice-2.md:24, 180`, `slice-3.md` (many), `slice-7.md:340`, `slice-9.md:142` | Plans: slice-2, 3 and 7 carry the superseded banner and quote old text; slice-9 is the negative statement listed above. |
| sub-canvas | `spec/README.md:87, 110`, `PLAN.md:147` | DL-55 ("there is no shots sub-canvas"), the perf contradiction history row, and a superseded PLAN row. |
| sub-canvas | `plans/slice-1.md` (3, 343, 735, 744) | Superseded plan (banner). |
| Style node | `PRD.md:161` | States there is no Style node (W1). |
| Style node | `spec/README.md:83`, `PLAN.md:200, 523` | DL-51 and a superseded PLAN row; PL-37 names dead code to remove. |
| Style node | `plans/slice-2.md`, `slice-5.md`, `slice-B.md` | Superseded plans (banner); slice-5 and slice-B carry the DL-15 quote amended by DL-51. |
| Style node | `PHASE-2-STATUS.md:69, 85` | Historical task records (2.04, 2.01). |
| Approve list | `plans/slice-1.md:721, 729` | Superseded plan (banner). |
| three images per character | none | Done. |
| presentation-only | `spec/README.md:80, 81` | DL-48 and DL-49 say the handoff is not presentation-only; no old statement. |

### Open owner questions

- `autoDraftReview`: remove or give a trigger (above).
- Delete the tracked `docs/behavior-and-motion.md` (older copy, lacks §5b)?

## S4 Remaining canvas features (S4-T01..S4-T22)

Commits read: S4 task commits `c2e918b`..`e79c262`/`4887d1c` (T01-T20, T22) and `docs/redesign/verification/S4-*.md`; inputs `A2-docs.md`, `workflow-requirements.md`, A-31..A-48. S4-T21 has no commit in this range (not read). The spec rows for T02..T20 were written with the tasks; this sync checks them.

### Statements replaced

| Doc | Was | Now | Code checked |
|---|---|---|---|
| `docs/spec/08-llm-backends.md:288` | second `scene.edit` row "planned in S4 (W18) … schema in S4" next to the built row at :287 | row removed (duplicate) | `commands/scene/edit-with-claude.ts:103` |
| `docs/spec/03-api-contract.md:95` | "Planned in S4: `sheet.writePrompt` …" | "S4-T03, S4-T04: …" (both are built) | `commands/sheet/write-prompt.ts:50`, `sheet/generate.ts:84` |

### Statements deliberately left

| Statement | Reason |
|---|---|
| Old-workflow phrases (grep 2026-12-01): Create videos 4 files, autopilot 10, sub-canvas 3, Style node 6, Approve list 1, presentation-only 1, three images per character 0 | Same files and reasons as the S3 grep table; S4 added none. |
| Rows marked planned for the Video editor node, Delete with confirmation (PL-38), take reject/compare/un-approve (U5) | Not built in S4 by design. |
| `autoDraftReview`, tracked `docs/behavior-and-motion.md` | Owner questions from S3, unchanged. |

### Open owner questions

- U20: no idea table, so the Idea node renders only from the store's `ideas` slice (A-43).
- PL-38: Backspace still removes a node with no confirmation.
- A-48: detail overlay layout is Unspecified.

## S5 Home generation (S5-T01..S5-T21)

Commits read: S5 task commits `047ae73`..`ce46ee1`/`aa3c8ae`; inputs `A2-docs.md` §3 (rows 1-31), DL-57, `16-studio.md`. The T-tasks wrote most A2 §3 rows into `16-studio.md`, DL-42/43/45/46 and PLAN H.01 during the slice; this sync checks the rest.

### Statements replaced

| Doc | Was | Now | Code checked |
|---|---|---|---|
| `docs/spec/08-llm-backends.md:297` | second step row `studio.enhancePrompt` (DL-42) beside the built `studio.refinePrompt` row at :287 | row removed (duplicate) | `llm/steps/studio-refine-prompt.ts` |
| `docs/spec/PLAN.md` H.05 | "Enhancement step", `studio-enhance-prompt.ts` | "Refinement step", `studio-refine-prompt.ts` | same file |
| `docs/spec/PLAN.md` H.10 | "enhance toggle … cleared on submit" | "Refine with Claude toggle … prompt and references kept after send (H7)" | `16-studio.md:89` (H7) |
| `docs/spec/PLAN.md` H.11 | "Enhancing → Queued at <Provider> → Rendering …" | "Refining prompt → Submitting → Waiting for a free slot → Generating …" (H8) | `home/studio/GenCard.tsx:14`, `GenCard.test.tsx:11` |

### Statements deliberately left

| Statement | Reason |
|---|---|
| "Needs check" in `04:94`, `09:184`, `14:94` | Project `GenerationCard` still uses it (`GenerationCard.tsx:573`); the Studio card says "Unknown" (`16-studio.md`, `GenCard.test.tsx:33`). |
| `13-ui.md:102`, `04:99` "Cancelled / Lost" | No design (A2 §3 row 12); engine states kept. |
| PLAN H rows H.12-H.15 wording, DL-45 row text | DL-45 carries an "Amended by DL-57" note; overlay (A-48) and card menu/click are Unspecified. |
| Old-workflow phrases (Create videos, autopilot, sub-canvas, Style node) | Owned by S3; S5 added none. |

### Open owner questions

- Refine with Claude default and memory (Q6); "Use as input" (`16-studio.md` §8.1); card menu and card click (Q9); send key.

## S6 Setup, Providers and Skills (S6-T01..S6-T20)

Commits read: S6 task commits `8e6719e`..`3893777`; inputs `A2-docs.md`, DL-58..DL-64, `docs/redesign/verification/S6-T20.md`. S6-T20 already applied the 03/05/06/07/09/10/13/16 lines for setup and Providers.

### Statements replaced

| Doc | Was | Now | Code checked |
|---|---|---|---|
| `16-studio.md:246` | "Wizard step 6 … Done … secondary action 'Create a project'" | step 5 "Open Kine", no project created (DL-58, DL-63) | `13-ui.md:42` (spec; `onboarding.complete` on Open Kine) |
| `PLAN.md` H.13 | "Wizard Done … with 'Create a project' secondary" | Ready "Open Kine" lands on Home, no project | same |
| `06-model-manifests.md:34` | tier set "in Settings → Providers" | "on the Providers page (DL-61)" | DL-61 |
| `11-skills.md:61` | "Skill manager (Settings → Skills)" | "(Skills page, DL-61)" | DL-61 |

Grep (2026-12-02, `docs/spec`, `docs/PRD.md`, `AGENTS.md`): "Open key settings", "4 Models", "Skip (LLM steps off)", "Settings → Setup checklist", "Create a project" leave only removal notes (`13-ui.md:44`) and DL rows describing the change. Not re-run for code: no code read in this sync.

### Statements deliberately left

| Statement | Reason |
|---|---|
| DL-15 "Settings → Providers" (`README.md:47`) | Historical decision text; DL-61 supersedes. |
| Skills lines of 03 (skill rows), 08 step table, 13 Skills page | Blocked on S6-T07/T09/T15-T17 (Q20, Q21, Q23, Q28, Q29); `11-skills.md` "Open: handoff" table holds the defaults. |

### Open owner questions

- Q20, Q21, Q22, Q23, Q28, Q29 (`11-skills.md` Open table); DL-59 provider list and DL-64 pause triggers still marked open defaults.
- No later row applies the deferred Skills spec lines (S6-T20 verification item 5).

### S6 close fixes (S6-T21, S6-T22)

Commits read: `8fae599`, `39b8434` (`git diff 7672843..HEAD`). Both are code and test fixes: the key field label ("Kling key", one `htmlFor`/`id` pair in `ProvidersStep.tsx`), the O7 and O6 specs, and stale baselines. No spec or PRD statement describes the field's accessible name, so no doc statement changed. Grep of `docs/spec` and `docs/PRD.md` for "key key" returns nothing. The sections above stand; the deferred Skills lines and open owner questions are unchanged.

### S6 closing sync (S6-T23..T29, Skills chain)

Commits read: `b1ce39d`..`01ff6da`; inputs `A2-docs.md`, DL-68, `docs/redesign/tasks/S6.md`. The Skills spec lines the first S6 sync deferred are now in the specs: `11-skills.md` (rewritten), `03-api-contract.md:106,:133` (skill commands and queries), `08-llm-backends.md:212-226` (`--add-dir` VERIFIED FAIL under `--safe-mode`, fallback appends bodies, S6-T23), `13-ui.md` skill picker rows (`:80-81,:120`).

| Doc | Was | Now |
|---|---|---|
| `13-ui.md:119` | "Skills: Selector with order + mode (Rewrite with Claude / Append raw), slice 7 (DL-20)" | points to the Skill picker row (DL-68); old selector marked superseded |

Deliberately left: DL-60 text (historic, DL-68 supersedes it); `08` `prompt.rewriteWithSkills` and `script.write` rows (`:292`, `:364-368`), which describe steps not built (SK-1, `11-skills.md`); the handoff's "Used for" field (not built, DL-68).

Grep (2026-12-02, `docs/spec`, `docs/PRD.md`, `AGENTS.md`): "Open key settings", "Create a project" and "three images" leave only removal notes and DL rows. Code not re-read beyond commit subjects.

Open owner questions: Q22 (built-in skills), SK-1 (script-writing rewrite step), DL-59 provider list and DL-64 pause triggers still marked open defaults.

## S7 Polish (S7-T01..S7-T05)

Commits read: `bc3939c`..`cff71c2`; inputs `A2-docs.md`, `docs/redesign/verification/S7-T0{1..5}.md`. S7 is audit, tests and small fixes: a light-theme contrast script, an a11y and copy audit, motion specs, `onlyRenderVisibleElements` on the root canvas (`canvas/live/flow.ts`), and the full regression record. No workflow behavior changed.

### A2 rows that belong to S7

None. Every A2 §1 row concerns the canvas workflow, PRD, spec, plans or agent rules, and was applied in S2, S3 and S6.

### Statements replaced

None needed. S7 changed no spec or PRD statement. The one wording change in code (G9 provider-named key-test failure copy, `test-key.ts`, `test-and-save.ts`) is not described in `docs/spec`. A-76..A-78 in `UNSPECIFIED.md` already record S7's rulings, and `docs/redesign/regression/S7-T05.md` is the committed regression record (A-77).

### Statements deliberately left

| Statement | Reason |
|---|---|
| `docs/spec/README.md` lines containing "Open key settings" and "Create a project" | DL rows that describe the removal, not live workflow statements. |
| `docs/spec/13-ui.md` §10 budgets | S7-T04 does not cover them (verification T04, §9 accepted). |

### Grep check (2026-12-02)

`grep -rli` over `docs/PRD.md`, `docs/spec`, `AGENTS.md`: "three images", "automatic generation after approval" and "no per-scene review" return nothing. "Open key settings" and "Create a project" return only `docs/spec/README.md` (the DL rows above). I did not re-read code in this sync beyond commit subjects and the verification records.

### Open owner questions

Unchanged from S6: Q22, SK-1, DL-59 provider list and DL-64 pause triggers. S7-T01 also notes that `contrast.mjs` is not wired into `pnpm verify`.

## S8 Elements node, Element panel, canvas chrome, Tidy up (S8-T01..S8-T11)

Commits read: `git log` on this branch from S8-T01 to `50e9942`; inputs `A2-docs.md`, `docs/redesign/tasks/S8.md`. `docs/spec` (13 §2/§4, 02, 03, 04, 11, README DL-70..75, PLAN PL-40..44) was already changed by the spec commits.

### Files changed by this sync

- `docs/PRD.md`: pipeline line, §2 node sentence and §3 first bullet now name the Elements node (DL-70), the Element panel (DL-71) and the view-only limit (PL-40) instead of per-subject sheet nodes.
- `docs/redesign/DOC-SYNC.md`: this section.

### Statements deliberately left

| Statement | Reason |
|---|---|
| `docs/plans/slice-2.md` sheet-node text | Historical Kine plan; DL-70 supersedes it in the spec. |
| `docs/spec/PLAN.md:199` row 2.03 | Historical slice row. |
| README DL-70/72/73 and PL-43 | They describe the removal. |

### Grep check (2026-12-02)

`grep -niE "sheet node|Canvas/List|marquee"` over `docs/PRD.md`, `AGENTS.md` and `docs/spec/13-ui.md`: no live statement remains. Spec 13-ui.md:52 matches the DL text. I did not re-read code beyond `ELEMENTS_NODE_POS` in `packages/core/src/domain`.

### Open owner questions

The new UI's look needs the owner's sign-off from live screenshots (S8 rule 2).

## S9 Owner feedback after S8 (S9-T01..S9-T06)

Commits read: `git log` S9-T01..T06 (`2fe945d`, `7684cbf`, `bdc8dc2`, `bc6bbce` and earlier); inputs `tasks/S9.md`, README DL-76..80. `docs/spec` (13 §2/§3, 03 `look.delete`, README) was already changed by the spec commits.

### Files changed by this sync

- `docs/spec/13-ui.md`: shortcut row N (Add node) now "Removed (DL-77)"; Elements row notes the "Remove look" button (DL-80).
- `docs/redesign/DOC-SYNC.md`: this section.

### Statements deliberately left

| Statement | Reason |
|---|---|
| README DL-72 and DL-74 mention Add node in the toolbar | Decision log history; DL-77 supersedes them. |

### Grep check (2026-12-02)

`grep -rn "Add node\|Share button" docs/spec docs/PRD.md AGENTS.md`: only DL text, the DL-77 rows and the test name `has no Share button`. Code seen: `apps/desktop/package.json` (`productName`, `predev`), `scripts/dev-app-name.mjs` exists, "Remove look" in `ElementPanelLive.tsx`.

### Open owner questions

DL-76 (4): the owner checks the dev menu bar name on the next dev launch and runs `--revert` if Electron fails to start.

## S10 Claude Code usage in the status bar; collapsible panels (S10-T01..S10-T04)

Commits read: S10-T01..T04 (`101d6b5`, `ce3ef1d` and earlier); inputs `tasks/S10.md`, README DL-81, DL-82. `docs/spec` (03 `llm.usageLimits`, 08 `rate_limit_event`, 13 §2 status bar and project canvas, README) was already changed by `50e9942`.

### Files changed by this sync

- `docs/redesign/DOC-SYNC.md`: this section. No other doc needed an edit.

### Statements checked against the code

| Doc | Statement | Code | Result |
|---|---|---|---|
| `13-ui.md:71` | status bar "Claude Code · 4% · 24% wk", press opens the usage menu | `shell/live-status.ts:40-45`, `UsageMenu.tsx` | matches (format " · N% · N% wk") |
| `03-api-contract.md:75,137` | query `llm.usageLimits`, null before first reading | `store/app-snapshot.ts:15`, `store/apply-frame.ts:35` | matches |
| README DL-82 | settings `ui.outlineCollapsed`, `ui.rightPanelCollapsed`; ⌘B / ⌥⌘B; icons `panelleft`, `panelright` | `canvas/ProjectScreen.tsx:103-128`, `shell/icons.tsx:16` | matches |

### Statements deliberately left

| Statement | Reason |
|---|---|
| `08-llm-backends.md:246` `unifiedWindows` UNVERIFIED | Observed on 2.1.333 only; the fixture test covers it; the owner decides when to promote. |

### Grep check (2026-12-02)

`grep -rn "DL-81\|DL-82" docs/spec` finds the spec rows only; no old statement contradicts them. Not run: a live Claude Code reading (owner rule: recorded fixtures only).

### Open owner questions

None new.

## S11 Running generations menu (S11-T01, S11-T02)

Commits read: `892e19a` (tracker.running query), `0c44d13` (menu); inputs `tasks/S11.md`, README DL-83. `docs/spec` (03 `tracker.running`, 13 §2 status bar, README DL-83) was already changed by `69c6971`.

### Files changed by this sync

- `docs/redesign/DOC-SYNC.md`: this section. No other doc needed an edit.

### Statements checked against the code

| Doc | Statement | Code | Result |
|---|---|---|---|
| `03-api-contract.md:134` | query `tracker.running` grouped by project | `core/src/queries/tracker-running.ts:59` (states submitting, generating, downloading) | matches |
| README DL-83 | studio label = first 48 characters of the prompt | `tracker-running.ts:27,74` | matches |
| README DL-83 | `k-menu k-menu--wide`, head "Running generations", "No generations running", Esc closes | `shell/RunningMenu.tsx:41,43,106` | matches |
| `13-ui.md:71` | the running item is a press target | `shell/live-status.ts:62-67`, `RunningMenu.tsx:83` | matches |

### Statements deliberately left

None.

### Grep check (2026-12-02)

`grep -rn "DL-83\|tracker.running" docs/spec` finds the spec rows only; no old statement contradicts them. Not run: a live provider call (fixtures only).

### Open owner questions

None new.

## S12 Character sheets tab, Generate with AI, filled details (S12-T01..S12-T08)

Commits read: S12-T01..T08 (`66173e7` and earlier); inputs `tasks/S12.md`, README DL-84 to DL-87. README, 02 and 03 already carried the DL rows.

### Files changed by this sync

- `docs/spec/13-ui.md`: Elements card and sheet-card text now say the sheets tab and per-variant Remove (was "Looks", "non-default look").
- `docs/spec/08-llm-backends.md`: subject extraction row now says inferred fields (DL-86), not "null if not in script".
- `docs/redesign/DOC-SYNC.md`: this section.

### Statements deliberately left

`docs/plans/slice-*.md` and `PLAN.md` rows: historical plans (default look, `LookList`); not canonical.

### Grep check (2026-12-02)

`grep -n "Looks tab\|non-default\|null if not in script" docs/spec/*.md` was run after the edits. Code match was not re-checked line by line; not run: a live provider call.

### Open owner questions

None new.

## S13 Fixes after the S12 review (S13-T01..S13-T04)

Commits read: S13-T01..T04 (`4706363` and earlier, spec commit `cd5330b`); inputs `tasks/S13.md`, README DL-88 to DL-90. The DL rows and the spec text were already in place.

### Files changed by this sync

- `docs/redesign/DOC-SYNC.md`: this section. No other doc needed an edit.

### Statements checked

- `docs/spec/13-ui.md:52` (root canvas row): no Outline/Assets switch, toolbar bottom left beside the minimap, no Add node or Redo, right toggle hidden with no selection (DL-90). Matches the task cards; code not re-read line by line.
- `docs/spec/03-api-contract.md:122`: `scene.detail` `lookUsed` and `previewAssetId` (DL-89); the schema carries `previewAssetId` (`packages/schema/src/queries/scene.ts:79`). Matches.
- `docs/spec/README.md` DL-88 (page never scrolls), DL-89, DL-90 are present.

### Statements deliberately left

DL-72, DL-74 and DL-77 still name Redo and Add node in the toolbar. They are dated decision-log rows, and DL-90 (2) supersedes them. `docs/plans/slice-*.md` stays historical.

### Grep check (2026-12-02)

`grep -n "DL-88\|DL-89" docs/spec/*.md` and `grep -n "Redo" docs/spec/13-ui.md` were run. The only Redo hit in `13-ui.md` is the "no Redo" statement. Not run: a live app check.

### Open owner questions

None new.

## S14 Bug fixes from the owner screenshots (S14-T01..S14-T09)

Commits read: S14-T01..T09 (T09 `5772b8b` is a test-only close fix: M3 allows the DL-94 `k-progress-slide` keyframe on `k-progress__fill` in an indeterminate track; no doc statement changes; `917659b`, `73c6326`, `8976f62`, `07c6182`, `f5ab964`, `1342c6b`, `0499885` and earlier); inputs `tasks/S14.md`, README DL-91 to DL-94. The DL rows, `03-api-contract.md:101` and `13-ui.md:57` were already in place.

### Files changed by this sync

- `docs/redesign/DOC-SYNC.md`: this section. No other doc needed an edit.

### Statements checked against the code

| Doc | Statement | Code | Result |
|---|---|---|---|
| README DL-93 (1) | one function `resolveVideoModel` used by `card.generate`, `shot.create`, `scene.generateVideos`, `node.retry` | `core/src/domain/video-model.ts`; uses in `commands/card/generate.ts`, `shot/create.ts`, `scene/generate-videos.ts`, `node/retry.ts` | matches |
| `03-api-contract.md:101` | `shot.update` gains `modelId`, `settings`; `shot.updateMany {sceneId, modelId}` | `schema/src/commands/shot.ts`, `commands/shot/update.ts`, `update-many.ts` | matches |
| README DL-93 | film default key `settings_json.defaultVideoModel` | `schema/src/entities.ts` | matches |
| DL-91, DL-92, DL-94 and `13-ui.md:57` | footer count, tidy-up zoom and focus, progress track | commit subjects and the DL fixture specs only | code not re-read line by line |

### Statements deliberately left

| Statement | Reason |
|---|---|
| README DL-74 (4) "then the view fits all nodes" | A dated row; DL-92 amends it. |
| `docs/plans/storage-location-and-export.md` §10 | Plan text; the plan is not synced. |

### Grep check (2026-12-02)

`grep -n "DL-9[1-4]" docs/spec/*.md` finds the spec rows only. No old statement contradicts them. Not run: a live app check or a provider call.

### Open owner questions

The film default video model has no UI until S17; the app default picker is Settings → Defaults (S23, DL-102).

## S15 sync (2026-12-02)

Commits read: S15-T01..T06 (`cf60b8f` T06, `d7db1c6` T05, `723ae04` T04, `1726022` T03); inputs `tasks/S15.md`, README DL-95. DL-95, `01-architecture.md:131`, `13-ui.md:47` and `16-studio.md:109` were already in place.

### Files changed by this sync

- `docs/PRD.md` (setup step 5): "choose the projects folder" replaced by the fixed films folder, shown read-only on Ready (DL-95).
- `docs/redesign/DOC-SYNC.md`: this section.

### Statements checked against the code

| Doc | Statement | Code | Result |
|---|---|---|---|
| DL-95 (4) | `settings.projectsRoot` and `project.create {root}` removed | `schema/src/settings.ts`, `schema/src/commands/project.ts` diffs | matches |
| DL-95 (6) | `app.revealDataFolder` → `shell.revealPath` | `core/src/commands/app/reveal-data-folder.ts`, `schema/src/host-rpc.ts` | matches |
| DL-95 (5) | no Storage step | `setup-a4-storage` regions deleted | matches |

### Statements deliberately left

| Statement | Reason |
|---|---|
| DL-35, DL-76 (1), Q-1-101 | Dated rows; DL-95 and DL-101 supersede them. |
| `docs/plans/storage-location-and-export.md` | Plan text; not synced. |

### Addendum after S15-T07 (`298528d`)

`docs/spec/13-ui.md` §3 status bar: "after `projectsRoot` changes" removed (the root is fixed, DL-95). `storage.freeSpace` result checked in `schema/src/queries/storage.ts` and `core/src/queries/storage-free-space.ts`.

### Grep check (2026-12-02)

`grep -nE "choose the projects folder" docs/PRD.md` finds nothing. `grep -n "projectsRoot. changes" docs/spec/13-ui.md` finds nothing. Not run: a live app check.

### Open owner questions

None.

## S23 Settings page (S23-T01..S23-T04)

Commits read: `8414200` (T01), `fc3161c`/`33cd44d` (T02), `dc3a954` (T03), `f4d7a26` (T04 close fix); inputs `tasks/S23.md`, README DL-102. DL-102, `13-ui.md:59`, DL-61's narrowing note, PL-47/PL-48 and A-97 were already in place.

### Files changed by this sync

- `docs/spec/13-ui.md:49`: "no setup UI changes them" now says Settings → Defaults does (DL-102); `settings.update {defaults}` is sent from `settings/SettingsScreen.tsx:141`.
- `docs/redesign/UNSPECIFIED.md` A-97 (edited by T04): lists three sections, Defaults, Storage, Setup. The Settings subtitle in `SettingsScreen.tsx` now names the defaults too.
- DL-93 (1) already says the film default is `project.settings_json.defaultVideoModel`; T04 makes `ShotModel.tsx` read the parsed `project.settings.defaultVideoModel`, which matches it. No spec text changed.
- `docs/redesign/DOC-SYNC.md`: this section.

### Statements deliberately left

| Statement | Reason |
|---|---|
| `docs/PRD.md:76,98,275,347` ("Settings → Providers/Skills", checklist in Settings) | Product intent; Settings now exists, and the Providers and Skills pages are sidebar pages (DL-61). Owner may reword. |
| PL-52 (AI writing assistant, About) | Still not built. |

### Grep check (2026-12-02)

`grep -n "Settings → Defaults" docs/spec/13-ui.md` finds line 49. Not run: a live app check.

### Open owner questions

- PRD wording of "Settings → Providers/Skills" (see left statements).

## S16 Projects are Films in the product (S16-T01..S16-T04)

Commits read: `fcadca0` (T01), `cbb6bf5` (T02), `cb72683`/`f5fe4a7` (T03), `23bdb75`/`cf7d0d0` (T04); inputs `tasks/S16.md`, README DL-96. DL-96 and the `13-ui.md:9` copy note were already in place; T04 changed `docs/PRD.md` copy.

### Files changed by this sync

- `docs/spec/13-ui.md:56-57`: sidebar row "Films", "New film", row menu "Rename film / Export film folder / Move film to trash", "Film root canvas", "film tab", "Resume film" (was "Projects", "New project", "Rename", "Export folder", "Move to trash", "Project root canvas", "project tab", "Resume project"). Identifiers (`project.*`, `project.db`) unchanged (DL-96 (2)).
- `docs/redesign/DOC-SYNC.md`: this section.

### Statements deliberately left

| Statement | Reason |
|---|---|
| "project" in `PRD.md` technical lines (`project.db`, package and architecture text), `13-ui.md` identifiers, the diagram at `:26`, perf rows | Identifiers or developer text (DL-96 (2)). |
| `16-studio.md` "Projects move to the sidebar", "into a project" | Not edited; `13-ui.md:9` copy rule covers it. Owner may reword. |
| `docs/plans/storage-location-and-export.md`, `slice-*.md` | Plan text, not synced. |

### Grep check (2026-12-02)

`grep -nE "New project|Resume project|Project root canvas" docs/spec/13-ui.md` finds nothing after the edit. Code not re-read; the strings follow the T01-T03 commit subjects. Not run: a live app check.

### Open owner questions

None new.

## S17 New film dialog and film brief (S17-T01..S17-T05)

Commits read: `457a623` (T01), `8f9e2af` (T02), `9b74f2a` (T03), `5158e57` (T04), `5583028` (T05); inputs `tasks/S17.md`, README DL-97 (1)–(3). DL-97, `02-domain-model.md:47`, `03` command rows, `08:345` and `13-ui.md:5` were already in place and match the code read (`film-brief.ts`, `0006_film_brief.sql`, `commands/film.ts`).

### Files changed by this sync

- `docs/spec/README.md` DL-93 (1): "set from the New film dialog later, plan §6.1" → "set by the New film dialog, DL-97 (2)" (the dialog now sets `defaultVideoModel`).
- `docs/redesign/DOC-SYNC.md`: this section.

### Statements deliberately left

| Statement | Reason |
|---|---|
| S14 open question "no UI until S17" (above) | Historical note; now answered here. |
| `16-studio.md` "New project" rows (`:53`, `:88`) | Owner may reword; `13-ui.md:9` copy rule covers it (see S16). |
| Guide, `film.writeGuide`, `film.guide`, Guide action (DL-97 (4)–(5)) | S18, not this slice. |

### Grep check (2026-12-02)

`grep -n "New film dialog later" docs/spec/*.md` finds nothing. Not run: a live app check.

### Open owner questions

None new.

## S18 Film guide sent with every film step (S18-T01..S18-T07)

Commits read: `git log` for S18-T01..T07 (T04 `9945d50`, T05 `ad9ef42`, T06 `4e44174`, T07 `679b2db`); inputs `tasks/S18.md`, README DL-97 (4)–(5). DL-97, `02:252`, `03:93,122`, `08:279,345,366,372`, `10:15` and `13-ui.md:5` were already in place and match the code read (`define.ts:46` `scope`, `film-context.ts`, `film-guide.ts`, `GuideDialog.tsx`).

### Files changed by this sync

- `docs/redesign/DOC-SYNC.md`: this section. No spec edit was needed.

### Statements deliberately left

| Statement | Reason |
|---|---|
| PL-50 raw-prompt style suffix | DL-97 (6) keeps it out of scope. |
| Future film steps "get it by declaring `scope: 'film'`" | Future work, not shipped. |

### Grep check (2026-12-03)

`grep -n "Guide" docs/spec/03-api-contract.md docs/spec/08-llm-backends.md docs/spec/13-ui.md` shows only the DL-97 wording. Not run: a live app check.

### Open owner questions

None new.

## S19 Editable, versioned character sheets (S19-T01..S19-T07)

Commits read: `git log` for S19-T01..T07 (T01 `0f02bd9`, T04 `2ec538b`/`abcad69`, T05 `6eccc26`, T06 `f3eeadf`, T07 `c83efb4`); inputs `tasks/S19.md`, README DL-98. DL-98, `03:98`, `04:187-188` (Immutable while used, Replace sheet), and `08:300` were already in place and match the code read (`commands/subject.ts:60` `confirm`, `commands/sheet/inspect.ts`, `revise.ts`, `steps/sheet-inspect.ts`).

### Files changed by this sync

- `docs/redesign/DOC-SYNC.md`: this section. No spec edit was needed.

### Statements deliberately left

| Statement | Reason |
|---|---|
| DL-98 amends Q-2-54 ("Immutable while used") | Already amended in `04:187-188`; the old text is kept as the unused-look rule. |

### Grep check (2026-12-03)

`grep -n "DL-98" docs/spec/*.md` shows only the DL-98 wording. Not run: a live app check.

### Open owner questions

None new.

### S19 close fixes (S19-T08, S19-T09)

Commits read: `88f4083`, `969b9d5` (T08), `20f74e8` (T09). `02:165` already lists `sheet_companion`. Edited `docs/spec/README.md` DL-98 (3): step `mode` is `revise` only (`packages/schema/src/llm/sheet-write-prompt.ts:24`); until S20 ticked issues fold into the instruction text; companion versions are view and compare only.

Left: PL-68 (references not sent) stays an owner decision in PLAN. Grep: `grep -n "'revise' \\| 'extend'" docs/spec/README.md` shows none. Not run: a live app check.

Open owner questions: None new.

## S20 Report an issue → targeted revise → compare, accept, restore (S20-T01..S20-T09)

Commits read: `git log` S20-T01..T09 (migration `0009`, `take/report-issue.ts`, `analyze-issue.ts`, `revise.ts`, `select.ts`, `attempt/retry.ts`, `sample-frames.ts`); inputs `tasks/S20.md`, README DL-99.

### Files changed
- `docs/spec/03-api-contract.md:103`: `take.select` "built in S20" now names its file (`commands/take/select.ts`).
- `docs/redesign/DOC-SYNC.md`: this section.

### Statements replaced
`attempt.retry {changes}` "refused until 3.20" is now built (`attempt/retry.ts` calls `reviseTake`); the DL-99 "Cards" column keeps it as the superseded text.

### Statements deliberately left
- DL-98 (3) "until S20 … folds ticked issues into the instruction": not confirmed against the sheet panel; left, PL-70 covers it.
- PL-68 (references not sent) unchanged.

### Grep check
`grep -rn "reviseAfterReject" docs/spec` shows only "replaces" wording. Not run: a live app check.

### Open owner questions
Should DL-98 (3) drop the "until S20" clause once the sheet panel sends `issueIds` (PL-70)?

### S20 close fixes (S20-T10, S20-T11)

Commits read: `0b5b7a4` (T10), `106afe8` (T11). `docs/spec/03-api-contract.md:103` already lists `take.revise {…, issueEdits?}` with the 1–500 char note rule, edited in T10 and matching `packages/schema/src/commands/take.ts`. T11 (report an issue on studio outputs) adds no spec statement; DL-99 already says "studio image and video". No new edit.

Left: PL-72 (ffmpeg test never run) stays an owner action in PLAN. Not run: a live app check.

Open owner questions: None new.

## S21 Scoped lessons (S21-T01..S21-T08)

Commits read: `git log` S21-T01..T08 (migration `0010`, `lessons/lessons-for.ts`, `promote.ts`, `regress.ts`, `llm/steps/lesson-propose.ts`, `queries/lessons.ts`, `take-detail.ts`); inputs `tasks/S21.md`, README DL-100.

### Files changed
- `docs/spec/03-api-contract.md`: `take.detail` lists `lessonsUsed {id, text, scope}` (matches `queries/take-detail.ts`); the DL-100 commands and `lessons.list` were already listed.
- `docs/spec/PLAN.md`: 9.17 marked replaced by DL-100.
- `docs/redesign/DOC-SYNC.md`: this section.

### Statements replaced
"Approved lessons appended to film.md" (08 §8 Lessons rows, 02 `lesson` note, PLAN 9.17): now "nothing is appended to film.md"; the DL-100 "Cards" column keeps the old text as superseded.

### Statements deliberately left
DL-100 limits (5 lessons, about 150 words) match `LESSON_MAX_COUNT` and `LESSON_MAX_WORDS` in `lessons-for.ts`; no edit.

### Grep check
`grep -rniE "appended to film\.md|film\.md only|9\.17" docs/spec docs/PRD.md AGENTS.md` shows only DL-100's superseded "Cards" text, the "nothing is appended" row and PLAN 9.17. Not run: a live app check.

### Open owner questions
None new.
