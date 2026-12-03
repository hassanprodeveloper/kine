# Group B — combined waves and ownership matrix (slices 4, 5, 6, 7, 8 + unit B)

> **Superseded (redesign, DL-49).** This plan predates the approved design. The canonical workflow is `docs/kine-system-design-handoff/design/docs/workflow-requirements.md`; the work is planned in `docs/redesign/PLAN.final.md`. Do not execute tasks from this file as written. Skill pickers mounted on `canvas/SceneCanvas.tsx` are superseded (W22); re-target them to the new Shots node / sheet panel when re-planned (skill pickers: Unspecified (owner): U16).

<!-- Created by kine-slice-plan (Group B matrix unit) from docs/spec/PLAN.md § Group B and the six
     unit plans. Executed by kine-build-slice per slice; this file is the cross-slice schedule
     and the proof that Owns are disjoint across every task of a combined wave. -->

Spec: `docs/spec/README.md` DL-22, DL-23 (+ DL-27…DL-37 where the slice plans use them) · `docs/spec/PLAN.md` § Group B (combined waves, hot-spot list) · `docs/process/parallel-work.md` § Concurrent slices.
Inputs (binding task splits): `docs/plans/slice-B.md` (B.00), `slice-4.md`, `slice-5.md` (5.01a/b, 5.03a/b; 5.01b in G2), `slice-6.md` (6.02p in G1, 6.02 in G3), `slice-7.md` (7.02a/b, 7.04a/b, 7.05a/b; 7.02b and 7.04b in G3), `slice-8.md`. Conventions from `slice-1.md` (R-P7 `nodeTypes` glob, Q-1-46; R-P11 schema one file per namespace + union barrels, Q-1-50; R-P13 store entities, Q-1-51; R-P14 project hooks, Q-1-48; `core/engine.ts` globs `./**/*.module.ts`, slice-1.md:163) and `slice-3.md` (3.00b seams incl. `core/tracker/gates.ts` GateSources; 3.00c convention registries `banners/*Banner.tsx`, `canvas/scene-toolbar/*.tsx`, `canvas/project-toolbar/*.tsx`, slice-3.md:265; form files `form/FormPanel.tsx`, `form/ModelPicker.tsx`, `form/RefsSection.tsx`, slice-3.md:331,347).
Planning base: `main` @ `955e52f`. Build base: `main` after slice 3 PASS. Max parallel: **4 group-wide** (PLAN § Group B "Builders").

## Global rules for Group B (binding on every Group B task and on the parent)

- DL-22 (verbatim): "Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs."
- DL-23 (verbatim): "Slices 4, 5, 6, 7, 8 run concurrently as **Group B** after slice 3 is verified: one branch, plan, verification and Traject entry per slice; tasks scheduled on combined waves with ownership disjoint across slices; group schema changes land first as task B.00; slices merge to `main` in order of PASS. All other slices stay one at a time."
- PLAN § Group B "Merge to main": "In order of PASS: rebase the slice branch onto `main`, re-run `pnpm verify` + that slice's e2e, fast-forward. A conflict here = an ownership miss; the slice's builder resolves it, then a scoped re-verify."
- **One owner per file per combined wave, across all five slices** (matrix below). **And one slice per shared file across the whole group** wherever possible: the five slice branches never merge into each other, so two slices editing the same file in *different* waves still conflict at merge-to-main. Every shared edit point the plans listed is therefore moved onto `main` in G0 (unit B, Q-GB-1) or into a convention file; the remaining cross-branch files are listed in § Cross-branch with a merge rule.
- Union barrels (`.gitattributes`: `packages/*/src/index.ts`, `packages/schema/src/*/index.ts`) are exempt from the one-owner rule; a task adds `export … from` lines only.
- No Group B task edits `docs/spec/**`, `docs/spec/PLAN.md`, `docs/plans/group-B.md`, another slice's plan, `scripts/guard.sh`, CI workflows, root configs, `package.json` or the lockfile (Q-GB-22). Shared e2e helpers from slices 1–3 are read-only; a task needing a helper adds a new file under its own slice's fixture path (Q-GB-26).
- Overlay actions, settings sections, banners, toolbars, canvas nodes, store entities, project hooks, engine modules, commands, queries, LLM steps, snapshot contributors and event/command schema namespaces are **one file each, discovered by convention**; Group B tasks add files, never a line to a central list.

## Combined waves

Schedule = this table (overrides the per-slice wave tables and the PLAN § Group B table, which the parent updates per § Plan deltas). Dependencies were checked against each slice plan's **Depends on**: every dependency sits in an earlier wave.

| Wave | Slice 4 | Slice 5 | Slice 6 | Slice 7 | Slice 8 | Unit B (on `main`) | Tasks |
|---|---|---|---|---|---|---|---|
| G0 | — | — | — | — | — | **B.00**, **B.01a**, **B.01b** (Q-GB-1) | 3 |
| G1 | 4.01, 4.03, 4.04, 4.05, 4.07, 4.08 | 5.01a, 5.02 | 6.01, 6.02p, 6.03 | 7.01 | 8.01 | — | 13 |
| G2 | 4.02, 4.06 | 5.01b, 5.03a, 5.03b, 5.04 | 6.04 | 7.02a, 7.03, 7.04a, 7.06, 7.07 | 8.02, 8.03 | — | 14 |
| G3 | 4.09 (e2e) | 5.05 (e2e) | 6.02, 6.05 | 7.02b, 7.04b, 7.05a, 7.05b | 8.04 (e2e) | — | 9 |
| G4 | — | — | 6.06 (e2e) | 7.08 (e2e) | — | — | 2 |

Slices 4, 5, 8 go to `kine-verify-slice` after G3; slices 6, 7 after G4 (unchanged from PLAN). Unit B (B.00 + B.01a + B.01b) is verified and merged to `main` before the five branches are cut.

### Dispatch order under the cap of 4 (rolling: the next task starts when a slot frees)

Ordered by length of the downstream chain, so the tasks that gate the most later work start first.

| Wave | Order |
|---|---|
| G0 | B.00, B.01a, B.01b (3 slots; disjoint, no import between them) |
| G1 | 7.01 → 6.03 → 6.01 → 8.01 → 5.01a → 5.02 → 4.03 → 4.01 → 4.08 → 4.04 → 4.05 → 4.07 → 6.02p |
| G2 | 7.04a → 7.06 → 6.04 → 5.03b → 7.03 → 7.07 → 7.02a → 5.01b → 5.04 → 5.03a → 4.06 → 4.02 → 8.02 → 8.03 |
| G3 | 6.02 → 6.05 → 7.05a → 7.05b → 7.02b → 7.04b → 4.09 → 5.05 → 8.04 |
| G4 | 6.06, 7.08 |

Integration: one merge at a time group-wide, each task into its own slice branch, in the order tasks finish review (plan order inside a slice: 4.03 before 4.06's rebase etc., as each slice plan states).

### Wave prep (parent), collected from the slice plans

| Wave | Where | Prep items | Source |
|---|---|---|---|
| G0 | `slice/B-group-b-schema` (unit B) | Refresh B.00 (strike "if absent" rows T7–T10, pin Owns paths from 1.07/1.17/2.02 code, confirm "02 column completion"). Refresh B.01a/B.01b: strike every **conditional** item whose convention or field already exists on `main` (list in Q-GB-1). | `slice-B.md` § Waves; Q-GB-1 |
| G0 | unit B branch (lands on `main` with unit B) | **Hot file** `apps/desktop/electron-builder.yml`: `mac.extendInfo.NSMicrophoneUsageDescription` (no entitlement, DL-30; usage text is the parent's copy) and, only if 1.35 does not already ship `apps/desktop/resources/` (PL-9), `extraResources` mapping `apps/desktop/resources/skills/` → `skills/starter/` (CC-15). Moved from slice 5 G2 prep and slice 7 (Q-GB-14). | `slice-5.md` Q-5-1; `slice-7.md` CC-15 |
| G0 | `main` | After unit B PASS: cut `slice/04-mov-export`, `slice/05-voices`, `slice/06-keyframes`, `slice/07-skills`, `slice/08-idea` from the same `main` commit. | PLAN § Group B "Start" |
| G1 | each slice branch | Refresh each slice's consumed contracts against `main`. Slice 4: Q-4-5/6/7/27 answered, nothing to add (the host dialog, storage keys and `timelineFps` items moved to B.01a/B.01b). Slice 7: `chore(deps)` `@kine/core` + `yaml@2.9.1` (Q-7-5). Slices 5, 6, 8: none. | `slice-4.md` § Waves; `slice-7.md` § Waves |
| G2 | slice branches | Slice 7: `chore(deps)` `@kine/core` + `yauzl@3.4.0`, `yazl@3.3.1`, dev `@types/yauzl@3.4.0`, `@types/yazl@3.3.1`; `@kine/desktop` + `@codemirror/view@6.43.15`, `@codemirror/state@6.7.6`, `@codemirror/lang-markdown@6.5.2`, `react-markdown@10.1.0`, `diff@9.0.0`; contract stub `apps/desktop/src/renderer/settings/skills/DefaultsPanel.tsx` (`export function DefaultsPanel(): null { return null }`). Slice 4: Gate P-3 (per-shot manual-reference field) confirmed before 4.02 dispatch. Slice 5: none (electron-builder moved to G0). | `slice-7.md` Q-7-5; `slice-4.md` P-3 |
| G3 | — | none (slice 6's "convert overlay actions to a discovered folder" moved to B.01b in G0) | `slice-6.md` § Waves |
| G4 | — | none | — |

Dependency changes are hot files on the slice 7 branch only; no other Group B slice changes `package.json` or `pnpm-lock.yaml`, so slice 7's lockfile edits meet no conflict at merge-to-main (Q-GB-22).

## Answers & rulings (class B unless marked; binding on all six plans)

- **Q-GB-1 [B] Shared seams and contracts land on `main` in G0 as two new unit-B tasks, B.01a and B.01b, parallel with B.00.** Cause: about 15 files that the plans share are edited by two slices in different waves (§ Cross-branch). Each would conflict when the second slice rebases onto `main`, and PLAN calls a conflict there "an ownership miss". A wave-prep commit on one slice branch does not help, because the other branches never see it. The fix follows the 3.00b/3.00c pattern (`slice-3.md` Q-3-r2): stubs and conventions are written once on `main`, and each feature task fills its own stub file. Every item marked *cond.* is struck at refresh if `main` already has it.
  - **B.01a — core/schema seams** (`feat(core): add group b seams`; review **full**: it touches the provider adapter, preflight and card.generate). Every stub keeps current behaviour, and existing goldens must pass unchanged.
    1. `packages/schema/src/manifest.ts`: optional `refs.audio { minSec, maxSec, totalMaxSec, maxBytes, formats }` (Q-5-5).
    2. `packages/core/src/providers/byteplus/models/seedance-2-5.ts`: `refs.audio` values from Q-5-25: `minSec 2`, `maxSec 30`, `totalMaxSec 30`, `maxBytes 15000000`, `formats ['wav','mp3']`. Plus the audio `unverified[]` entries of Q-5-7 / Q-5-29(2): base64 audio data URI, `refs.audio` values.
    3. ProjectSettings zod: `timelineFps: 24|25|30` default 24 (Q-4-4) and `dialogueLanguage: string` default `"English"` (Q-5-27). No migration.
    4. AppSettings zod: group `storage` (`warnFreeBytes` 20e9, `pauseFreeBytes` 2e9, `proxyLongEdge` 1280|960, default 1280; Q-4-11). Also `skills.defaults` and `skills.starter` (Q-7-13), but only if AppSettings is a closed schema (cond.).
    5. *cond.* Dev flags: if `dev.flags` is a typed list or enum, change it to an open string-keyed boolean map. Then no Group B task edits a flag definition (Q-GB-8).
    6. Stub `packages/core/src/domain/refs-voice.ts` (`resolveVoiceRefs(...) → []`), plus one call in `packages/core/src/domain/refs.ts` that appends its result last, with role `voice` (05 §6 step 1).
    7. Stub `packages/core/src/providers/byteplus/seedance-audio.ts`, with `audioContentItems(refs) → []` and `referenceTaskType(content) → {}`, wired once into the payload builder in `seedance.ts` (audio items after the existing reference items; task type merged into the body).
    8. Stub `packages/core/src/domain/preflight-audio.ts` (`audioRefIssues(ctx) → []`), plus one call in `packages/core/src/domain/preflight.ts`.
    9. Stub `packages/core/src/skills/apply.ts`, with `prepareFormSkills(ctx, input)` (returns the request unchanged) and `recordFormSkillUses(tx, takeIds, pending)` (no-op). Called from `packages/core/src/commands/card/generate.ts`: the first before the request snapshot is built, the second inside the take/attempt transaction. Also wired in `take/reroll.ts` only if reroll bypasses `card.generate` (cond.).
    10. *cond.* (CC-8) If missing, add `skills`/`promptBeforeRewrite` to the `GenerationRequest` snapshot and the skill selection fields to the `card.generate` payload, using 03/05 names. If 03 names none, that is a refresh question.
    11. *cond.* If `packages/schema/src/events/map.ts` or the snapshot section registry is a hand-edited list rather than per-file augmentation (Q-1-50), convert it to per-file registration.
  - **B.01b — desktop seams** (`feat(desktop): add group b extension points`; review light, or full if item 4 is needed: host RPC).
    1. *cond.* Overlay actions folder `apps/desktop/src/renderer/overlay/actions/*.tsx` (each exports `{ order, Action }`), discovered by `import.meta.glob` in the overlay shell. Used by 4.06, 5.04 and 6.05.
    2. *cond.* Settings sections discovered by convention: one module per section folder, `apps/desktop/src/renderer/settings/<section>/index.tsx` exporting `{ id, order, title, Page }`. Used by 4.07 and 7.02a.
    3. Script-node slots `apps/desktop/src/renderer/nodes/script/slots/*.tsx` (each exports `{ order, Slot }`, where `Slot({ nodeId })`), mounted once in `ScriptNode.tsx`. Used by 7.04b (and 8.01 optionally).
    4. *cond.* Host RPC file open/save dialogs (01 §, host `dialog.*`, `01-architecture.md:50`), with method names per slice-1 code. Used by 4.01 and 7.03; also 5.01a if 2.07's transport is not used.
    5. *cond.* The e2e fake provider records request bodies and serves a decodable video. Used by 5.05, 6.05 and 6.06.
  - **Cost if wrong:** two extra commits on `main` before the branch cut (about one G0 round). If the refresh finds `main` already convention-based, the items are struck and the cost is nil. **Plan deltas:** PLAN § Group B (G0 row + two task rows) and `slice-B.md` (two task sections). Changing a PLAN row is the parent's call. This planner rates it class B because it has no product effect.
- **Q-GB-2 [B] `packages/core/src/commands/card/generate.ts`: 6.05 and 7.05a both own it in G3 (in-wave clash). 6.01 (G1, slice 6) and 7.05a (slice 7) also edit it across branches.**
  - Resolution: 7.05a no longer edits `generate.ts`. It fills `core/skills/apply.ts`, which B.01a stubs and wires. 6.05 no longer edits `generate.ts` or `take/reroll.ts`.
  - 6.01 (G1) creates the stub `packages/core/src/domain/stale-chain.ts` (`clearStaleOnRegenerate(tx, shotId)`, no-op) and calls it from `generate.ts` for `shot_video` takes. It also calls it from `take/reroll.ts`, only if reroll bypasses `card.generate`. 6.05 (G3) fills `stale-chain.ts` (Q-6-b6 "Clear … on regenerate").
  - Result: `generate.ts` is edited only by B.01a (G0, `main`) and 6.01 (G1).
  - Cost if wrong: low (the seam signature changes in one file plus its callers).
- **Q-GB-3 [B] `packages/core/src/domain/preflight.ts`: 5.03a and 6.04 both own it in G2 (in-wave clash). 6.02 (G3) edits it on the slice 6 branch (cross-branch).**
  - Resolution: 5.03a owns only `packages/core/src/domain/preflight-audio.ts` (+test). B.01a stubs that file and wires it into `preflight.ts`. 5.03a puts there the `refs.audio` count, duration, size and format blocks, the PF-VOICE warning (DL-33), and the `Audio n` token check if PF-PROMPT does not already check every token generically.
  - Result: `preflight.ts` is edited only by slice 6 (6.04 in G2, 6.02 in G3).
  - Fallback if B.01a item 8 cannot be done: move 5.03a to G1 (no in-slice dependency, `slice-5.md` 5.03a "Depends on: slices 1–3"), and apply merge rule M-1.
  - Cost if wrong: low.
- **Q-GB-4 [A] `packages/core/src/commands/take/approve.ts`: no clash.** It is edited by 6.01 (G1), 6.04 (G2, cond.) and 6.05 (G3). All three are slice 6 tasks in different waves on the same branch. No other Group B task owns it (`slice-4.md` Q-4-8: slice 4 owns no `take/*` file; 5.04 calls the existing `take.reject`).
- **Q-GB-5 [A] Renderer store entity registration in G1: no clash** (R-P13, `slice-1.md` Q-1-51). Every entity is its own file under `apps/desktop/src/renderer/store/entities/`. 8.01 adds `ideas.ts` and 4.06 adds `exportJobs.ts`. Slices 5, 6 and 7 add no entity: they reuse `looks`/`shots`/`takes`, and skills have no events (Q-7-14).
- **Q-GB-6 [A] `apps/desktop/src/renderer/nodes/SheetNode.tsx`: no clash.** Only 5.01b edits it (G2). Slice 7 puts no picker on sheets: Q-7-3 limits pickers to the 08 §9 steps, and 7.04a/7.04b own `SceneCanvas.tsx` and a script slot only.
- **Q-GB-7 [B] `apps/desktop/src/renderer/nodes/ScriptNode.tsx`: cross-branch between 8.01 (G1, slice 8) and 7.04b (G3, slice 7).**
  - Resolution: B.01b adds script-node slots on `main`. 7.04b owns a new slot file, `nodes/script/slots/ExtractSkillPicker.tsx`, and does not edit `ScriptNode.tsx`. It stores its selection through `skill.select` (Q-7-1), so the slot needs no props beyond `nodeId`.
  - Result: in Group B, only 8.01 edits `ScriptNode.tsx` (the paste-intent hook, plus the `ScriptGenerateSlot` mount unless 8.01 puts that in `slots/` too).
  - Cost if wrong: low.
- **Q-GB-8 [B] Flag definition file: 6.06 and 7.08 both edit it in G4 (in-wave clash); 6.01 edits it conditionally in G1.**
  - Resolution: B.01a item 5 makes flags an open map whenever they are a typed list. Flag names (`voices`, `keyframes`, `skills`, `ideaNode`) live only in each slice's own components and e2e setup.
  - 6.01, 6.06 and 7.08 own no flag definition file. Flag removal deletes the reads in slice-owned files only.
  - Cost if wrong: none.
- **Q-GB-9 [B] ProjectSettings zod: slice 4 G1 prep (`timelineFps`) and 5.03b (`dialogueLanguage`, G2) edit it on two branches.**
  - Resolution: both fields move to B.01a item 3, on `main`.
  - 5.03b drops the ProjectSettings file from its Owns. Slice 4's G1 prep drops the `timelineFps` and storage-key items (B.01a item 4).
  - Cost if wrong: none.
- **Q-GB-10 [B] `packages/core/src/storage/download.ts` and `packages/core/src/media/proxy.ts` versus 6.03 in G1.** 4.08 edits `download.ts`, 4.07 edits `proxy.ts`, and 6.03 owned "the post-download queue file from 1.29 (parent pins the path)", which could have been either.
  - Resolution: 6.03 hooks in through a new engine module, `packages/core/src/media/last-frame.module.ts`. Modules are discovered by convention (`core/engine.ts` globs `./**/*.module.ts`, `slice-1.md:163`), the same way `media.module.ts` listens for `asset.updated` (`slice-1.md:691`). 6.03 enqueues its `last_frame` job on the existing `MediaQueue`.
  - 6.03 never edits `download.ts`, `proxy.ts`, `queue.ts` or `media.module.ts`.
  - Cost if wrong: low (one module file).
- **Q-GB-11 [B] Seedance payload, refs and manifest: 5.03a/5.03b (G2, slice 5) and 6.02 (G3, slice 6) edit `seedance.ts`, `refs.ts`, `seedance-2-5.ts` and `manifest.ts` on two branches.**
  - The PLAN note held 6.02 back to G3 because of this. That avoids an in-wave clash but not the merge-to-main conflict.
  - Resolution: B.01a items 1, 2, 6 and 7. 5.03b owns `refs-voice.ts` and `seedance-audio.ts` (with their tests and fixtures) plus the formatter dialogue section, and edits neither `refs.ts` nor `seedance.ts`. 5.03a owns no manifest file.
  - Result: after B.01a, slice 6 is the only Group B editor of `seedance.ts`, `refs.ts` and `seedance-2-5.ts`. It is also the only editor of `manifest.ts`, which 6.02 touches only if the manifest Rule schema lacks a `set` action (DL-34).
  - 6.02's dependency on "5.03/5.03b merged on `slice/05-voices`" is dropped. The `omni_reference_task_type` rule of Q-5-29/Q-6-8 holds structurally: `referenceTaskType` (5.03b) sends `reference` only when `reference_*` items are present. In frame mode 6.02's `refs.ts` mode filter removes them, so the field is never sent on frame-mode payloads.
  - Cost if wrong: low.
- **Q-GB-12 [A] Generation form: no shared file.**
  - Each task touches a different file: 4.02 mounts in `form/RefsSection.tsx` (G2), 6.01 edits `form/ModelPicker.tsx` and the `form/custom/` Seedance file (G1, cond.), and 7.05b edits `form/FormPanel.tsx` (G3) and `form/skills/**`. These are separate 3.04a/3.04b files (`slice-3.md:331,347`). 5.03 does not edit the form (Q-5-13).
  - Rule: 4.02 must not edit `FormPanel.tsx`. If its mount can only go there, that is `NEEDS_CONTEXT` at refresh (merge rule M-3).
- **Q-GB-13 [B] Overlay mounts (4.06 and 5.04 in G2, 6.05 in G3): one file per action** in `apps/desktop/src/renderer/overlay/actions/`. If 3.20a has no such registry, B.01b item 1 adds it on `main` in G0. This replaces slice 6's G3 conversion and slice 5's "one-time registry edit". File names follow the toolbar style (`<Name>Action.tsx`): `ExportTakeAction.tsx` (4.06), `VoiceCompareAction.tsx` (5.04), `UseLastFrameAction.tsx` (6.05). Cost if wrong: renames only.
- **Q-GB-14 [B] `apps/desktop/electron-builder.yml`** (hot file): the slice 5 mic key and the slice 7 `extraResources` both go into one parent G0 prep edit on `main`. No task owns the file. Cost: none.
- **Q-GB-15 [B] `ShotCardNode.tsx` (6.01 G1, 6.05 G3, 6.06 G4) versus 4.02 (G2, "card actions component from 1.31 (`ShotCardNode` / `GenerationCard`)").**
  - Resolution: 4.02 mounts its import action in `apps/desktop/src/renderer/cards/GenerationCard.tsx`, the `shot_video` card component from 1.31 (`slice-1.md:743`). It makes the cond. edits for the badge no-attempt fallback (Q-4-1) and the DL-31 "No preview" state only in `cards/*` files. 4.02 never edits `ShotCardNode.tsx`.
  - Result: `ShotCardNode.tsx` stays slice-6-only.
  - Fallback: if the card actions turn out to live in `ShotCardNode.tsx`, the parent adds a `nodes/shot/card-actions/*.tsx` slot in B.01b before the branch cut.
  - Cost if wrong: low.
- **Q-GB-16 [B] Tracker: 4.08 ("tracker candidate/cause evaluation file", G1) and 6.04 (`core/tracker/scheduler.ts`, G2).**
  - Resolution: 4.08 implements disk-full as a `GateSource` (`canSubmit → 'disk_full'`, `canDownload → false`) on 3.00b's `core/tracker/gates.ts` (`slice-3.md:239`).
  - 4.08 registers it and starts its 60 s / 30 s timers from a new `packages/core/src/storage/disk.module.ts` (discovered by convention). It edits `gates.ts` only if that file has no registration API. 4.08 never edits `scheduler.ts`.
  - 6.04 owns `scheduler.ts` and never edits `gates.ts`.
  - Cost if wrong: low.
- **Q-GB-17 [B] Settings sections (4.07 `settings/storage/*` in G1, 7.02a `settings/skills/*` in G2):** sections are discovered by convention (B.01b item 2 if not already). Each slice adds its own `settings/<section>/index.tsx` and never edits a nav list. Cost if wrong: low.
- **Q-GB-18 [B] Host open/save file dialogs (4.01 G1, 7.03 G2, possibly 5.01a G1):** if `main` lacks them, B.01b item 4 adds them. This replaces slice 4's G1 prep item. Cost if wrong: low.
- **Q-GB-19 [B] AppSettings keys:** slice 4's storage keys and slice 7's `skills.*` keys (the latter only if the schema is closed) go to B.01a item 4. Cost: none.
- **Q-GB-20 [B] Hidden shared edit: the split-shots handler.** Q-6-b1 says "a `chainPrev:true` from `shot.split` output for order 0 is stored as `false`". That implies a slice 6 edit to the handler 5.02 owns (G1, slice 5).
  - Resolution: 6.04 does not edit the split handler. It normalises at read time instead: in `chain.ts`, `previousShot()` = null ⇒ the shot is unchained and the gate is open. `shot.setChain` still rejects `chainPrev:true` on the first shot.
  - Cost if wrong: a first shot shows `chain_prev=1` in the DB with no effect.
- **Q-GB-21 [B] e2e fake provider:** owned by B.01b (G0, cond.), then by 6.05 (G3, cond.) and 6.06 (G4, cond.). 5.05 and 7.08 never edit it; they use only what `main` already has after B.01b. Cost if wrong: low.
- **Q-GB-22 [B] Docs during Group B:**
  - The parent makes every `docs/spec/**` and `docs/spec/PLAN.md` edit (fact corrections the slice plans promise, PLAN status, open items) **on `main`**, never on a slice branch. Slice branches pick these up when they rebase at merge-to-main.
  - Each slice branch edits only its own `docs/plans/slice-<N>.md` and `docs/verification/slice-<N>.md`.
  - The `docs/spikes/S1.md` link to `S1-frames.md` (slice 6) is added on `main` after slice 6 merges.
  - Cost: none.
- **Q-GB-23 [B] Cross-slice behaviour: voice refs in frame mode.**
  - Production evidence says "Frame modes and reference modes cannot be mixed" (Q-5-29(4)). `reference_audio` is a reference-mode item, and 06 SE-1 drops auto-attached refs when a start frame exists (DL-34). So in frame mode, 6.02's `refs.ts` filter drops `voice` refs as well as look refs.
  - The form note becomes "Character and voice refs not sent in first-frame mode". The user can switch the card to references mode, which sends look and voice refs and no frames.
  - Applies to: 6.02, 6.06. The parent may want to add a clarifying clause to 06 SE-1 / DL-34. Cost if wrong: one role in one filter, plus a note string.
- **Q-GB-24 [B] Fixture and path names Group B relies on:**
  - Seedance contract fixtures go in `packages/core/test/fixtures/byteplus/seedance-2-5/`, as in slices 1, 2, 5 and 6. Slice 3 wrote `seedance-2-5/` (`slice-3.md:363,475`); the parent aligns that at slice 3 refresh, outside Group B.
  - Fake-claude fixtures follow `tooling/fake-claude/fixtures/<slice>/<stepId>/<scenario>.json` (`slice-1.md` Q-1-49).
  - The project hook file is `packages/core/src/project/hooks/idea-node.ts` (Q-1-48).
  - The snapshot contributor is `packages/core/src/queries/project-snapshot/idea.ts`, with section schema `packages/schema/src/snapshot/idea.ts` (Q-1-50).
  - Cost if wrong: renames.
- **Q-GB-25 [B] `GenerationRequest` fields (7.05a, cond.) versus `packages/schema/src/commands/card.ts` (6.01, G1, cond.):** the skill fields move to B.01a item 10 on `main`. 7.05a owns no schema file outside `schema/llm/rewrite.ts`. Cost: none.
- **Q-GB-26 [B] e2e specs and helpers:** every e2e spec name is distinct (matrix). Shared slice 1–3 helpers are read-only. New fixtures go in `apps/desktop/e2e/fixtures/<slice-topic>/` or a named file owned by one task. Parallel runs use `KINE_USER_DATA=<worktree>/.kine-test-data` (DL-22).
- **Q-GB-27 [A] Hot-spot checks with no clash**, from the PLAN list and the slice notes:
  - `core/llm/runner.ts`: only 7.04a. 8.02's 900 s timeout lives in `script-write.ts` (`slice-8.md` 8.02 Exact values).
  - `canvas/SceneCanvas.tsx`: only 7.04a.
  - Root top bar: 4.06 adds `canvas/project-toolbar/ExportAction.tsx` under the 3.00c convention, with no edit.
  - `DiskBanner`: `banners/*Banner.tsx` convention (3.00c); the banner-list cond. edit is struck.
  - Take verbs: 6.05 `take/useLastFrameAsNextStart.ts` versus 4.02 via `media.import` (Q-4-8). These are separate files.
  - Scheduler: only 6.04.
  - `core/storage/paths.ts`: no Group B owner (Q-6-b9). A missing helper is `NEEDS_CONTEXT`, not an edit.
  - `apps/desktop/src/main/security.ts`: only 5.01b.
  - `packages/schema/src/commands/{media,export,storage}.ts`: slice 4 only. `subject.ts`: slice 5 only. `shot.ts` and `take.ts`: slice 6 only. `skills.ts`: slice 7 only. `idea.ts` and `script.ts`: slice 8 only.
  - Q-4-20 (chain-source protection) matches 6.03's `parent_asset_id` = take asset (Q-6-a6), so neither slice needs to change.

No open questions. Nothing here needs the human. The only item that touches a source above the plans is Q-GB-1, which adds G0 tasks to PLAN § Group B; the parent decides (class B, no product effect).

## Ownership matrix

Cells hold the single owning task for that wave. `—` = no owner. A row "x.ts (+test)" covers the file and its colocated test, which always share an owner. *cond.* = the task edits the file only if the refresh shows it must; the cell is reserved either way. **union** = union-merged `export … from` barrel, exempt from the one-owner rule. G0 tasks run on the unit-B branch and land on `main` before the five branches are cut. "prep" = parent wave-prep commit.

### Unit B (G0) and shared seams

| File | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| `packages/core/src/app/schema-group-b.ts` (or append to app `schema.ts`, Q-B-R2) | B.00 | — | — | — | — |
| `packages/core/src/project/schema-group-b.ts` (or append to 1.17's file) | B.00 | — | — | — | — |
| project drizzle file declaring `shot` (1.17; T6) | B.00 | — | — | — | — |
| project drizzle file declaring `look` (2.02; *cond.* T8) | B.00 | — | — | — | — |
| app + project drizzle-kit configs (*cond.*) | B.00 | — | — | — | — |
| `migrations/app/<NNNN>_*.sql` + `meta/` | B.00 | — | — | — | — |
| `migrations/project/<NNNN>_*.sql` + `meta/` | B.00 | — | — | — | — |
| `packages/schema/src/columns/idea.ts` (+test) | B.00 | — | — | — | — |
| `packages/schema/src/columns/export-job.ts` (+test) | B.00 | — | — | — | — |
| JSON-column zod map module from 1.17 (*cond.*) | B.00 | — | — | — | — |
| `packages/core/test/migrations/group-b.test.ts` | B.00 | — | — | — | — |
| `packages/schema/src/manifest.ts` (+test) | B.01a | — | — | 6.02 (*cond.* `set` action) | — |
| `packages/core/src/providers/byteplus/models/seedance-2-5.ts` (+ manifest test) | B.01a | — | — | 6.02 | — |
| ProjectSettings zod file in `packages/schema/src/` (path at refresh) (+test) | B.01a | — | — | — | — |
| AppSettings zod file (path at refresh) (+test) | B.01a | — | — | — | — |
| dev-flag definition (slice 1; *cond.* typed list) | B.01a | — | — | — | — |
| `packages/schema/src/commands/card.ts` | B.01a (*cond.* item 10) | 6.01 (*cond.*) | — | — | — |
| `GenerationRequest` schema file if not `card.ts` (*cond.*) | B.01a | — | — | — | — |
| `packages/schema/src/events/map.ts` / snapshot section registry (*cond.*) | B.01a | — | — | — | — |
| `packages/core/src/domain/refs.ts` (+test) | B.01a | 6.01 (*cond.*) | — | 6.02 | — |
| `packages/core/src/domain/refs-voice.ts` (+test) | B.01a (stub) | — | 5.03b | — | — |
| `packages/core/src/providers/byteplus/seedance.ts` | B.01a | — | — | 6.02 | — |
| `packages/core/src/providers/byteplus/seedance-audio.ts` (+ `seedance-audio.contract.test.ts`) | B.01a (stub) | — | 5.03b | — | — |
| `packages/core/src/domain/preflight.ts` (+test) | B.01a | — | 6.04 | 6.02 | — |
| `packages/core/src/domain/preflight-audio.ts` (+test) | B.01a (stub) | — | 5.03a | — | — |
| `packages/core/src/commands/card/generate.ts` | B.01a | 6.01 | — | — | — |
| `packages/core/src/commands/take/reroll.ts` (*cond.*: bypasses `card.generate`) | B.01a | 6.01 | — | — | — |
| `packages/core/src/skills/apply.ts` (+test) | B.01a (stub) | — | — | 7.05a | — |
| overlay shell (3.20a) + `apps/desktop/src/renderer/overlay/actions/` registry (*cond.*) | B.01b | — | — | — | — |
| Settings shell / section registry (*cond.*) | B.01b | — | — | — | — |
| `apps/desktop/src/renderer/nodes/ScriptNode.tsx` | B.01b | 8.01 | — | — | — |
| host dialog RPC: `apps/desktop/src/main/host/*` dialog handler + `packages/core/src/host/ports.ts` (*cond.*) | B.01b | — | — | — | — |
| e2e fake provider (slice 1 harness files) | B.01b (*cond.*) | — | — | 6.05 (*cond.*) | 6.06 (*cond.*) |
| `apps/desktop/electron-builder.yml` | prep (parent) | — | — | — | — |
| `packages/schema/src/index.ts` | union (B.00, B.01a) | union (7.01) | — | — | — |
| `packages/schema/src/commands/index.ts` | — | union (4.01, 4.03, 4.07, 7.01, 8.01) | — | — | — |
| `packages/schema/src/events/index.ts` | — | union (4.03, 8.01) | — | — | — |
| `packages/schema/src/queries/index.ts` | — | union (4.07, 7.01) | — | — | — |
| `packages/schema/src/snapshot/index.ts` | — | union (8.01) | — | — | — |
| `packages/core/src/index.ts` | — | union (7.01) | — | — | — |

### Slice 4

| File | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| `packages/schema/src/commands/media.ts` (+test) | — | 4.01 | — | — | — |
| `packages/core/src/commands/media/import.ts` | — | 4.01 | 4.02 | — | — |
| `packages/core/src/media/probe.ts` | — | 4.01 | — | — | — |
| `packages/core/src/media/import.ts` | — | 4.01 | — | — | — |
| `packages/core/test/media/probe.test.ts` | — | 4.01 | — | — | — |
| `packages/core/test/media/import.test.ts` | — | 4.01 | — | — | — |
| `packages/core/test/commands/media-import.test.ts` | — | 4.01 | — | — | — |
| `packages/schema/src/commands/export.ts` (+test) | — | 4.03 | — | — | — |
| `packages/schema/src/events/export.ts` (`export.updated`) | — | 4.03 | — | — | — |
| notification event schema file (*cond.*: `export_done` kind missing) | — | 4.03 | — | — | — |
| `packages/core/src/media/export.ts` | — | 4.03 | — | — | — |
| `packages/core/src/media/export-plan.ts` | — | 4.03 | — | — | — |
| `packages/core/src/media/export-runner.ts` | — | 4.03 | — | — | — |
| `packages/core/src/commands/export/takes.ts` | — | 4.03 | 4.06 | — | — |
| `packages/core/src/commands/export/cancel.ts` | — | 4.03 | — | — | — |
| `packages/core/test/media/export.test.ts` | — | 4.03 | — | — | — |
| `packages/core/test/media/export-plan.test.ts` | — | 4.03 | — | — | — |
| `packages/core/test/media/export-runner.test.ts` | — | 4.03 | — | — | — |
| `packages/core/src/media/edl.ts` | — | 4.04 | — | — | — |
| `packages/core/test/media/edl.test.ts` | — | 4.04 | — | — | — |
| `packages/core/test/fixtures/edl/*.edl` | — | 4.04 | — | — | — |
| `packages/core/src/media/fcpxml.ts` | — | 4.05 | — | — | — |
| `packages/core/test/media/fcpxml.test.ts` | — | 4.05 | — | — | — |
| `packages/core/test/fixtures/fcpxml/*.fcpxml` | — | 4.05 | — | — | — |
| `packages/schema/src/commands/storage.ts` (+test) | — | 4.07 | — | — | — |
| `packages/schema/src/queries/storage.ts` | — | 4.07 | — | — | — |
| `packages/core/src/storage/cleanup.ts` | — | 4.07 | — | — | — |
| `packages/core/src/storage/usage.ts` | — | 4.07 | — | — | — |
| `packages/core/src/storage/orphans.ts` | — | 4.07 | — | — | — |
| `packages/core/src/commands/storage/scan.ts` | — | 4.07 | — | — | — |
| `packages/core/src/commands/storage/deleteUnselectedTakes.ts` | — | 4.07 | — | — | — |
| `packages/core/src/commands/storage/purgeProxies.ts` | — | 4.07 | — | — | — |
| `packages/core/src/commands/storage/resolveOrphans.ts` | — | 4.07 | — | — | — |
| `packages/core/src/queries/storage-usage.ts` | — | 4.07 | — | — | — |
| `packages/core/test/storage/cleanup.test.ts` | — | 4.07 | — | — | — |
| `packages/core/test/storage/usage.test.ts` | — | 4.07 | — | — | — |
| `packages/core/test/storage/orphans.test.ts` | — | 4.07 | — | — | — |
| `apps/desktop/src/renderer/settings/storage/*` (incl. section `index.tsx`) | — | 4.07 | — | — | — |
| `packages/core/src/media/proxy.ts` | — | 4.07 | — | — | — |
| engine `media.resolve` file from 1.30 (path at refresh) | — | 4.07 | — | — | — |
| `packages/core/src/storage/disk.ts` | — | 4.08 | — | — | — |
| `packages/core/src/storage/disk.module.ts` | — | 4.08 | — | — | — |
| `packages/core/test/storage/disk.test.ts` | — | 4.08 | — | — | — |
| `packages/core/src/tracker/gates.ts` (*cond.*: no registration API) | — | 4.08 | — | — | — |
| `apps/desktop/src/renderer/banners/DiskBanner.tsx` (+test) | — | 4.08 | — | — | — |
| `packages/core/src/storage/download.ts` | — | 4.08 | — | — | — |
| `packages/core/src/media/import-take.ts` | — | — | 4.02 | — | — |
| `packages/core/src/media/import-ref.ts` | — | — | 4.02 | — | — |
| `packages/core/test/media/import-take.test.ts` | — | — | 4.02 | — | — |
| `packages/core/test/media/import-ref.test.ts` | — | — | 4.02 | — | — |
| `apps/desktop/src/renderer/import/ImportTakeButton.tsx` | — | — | 4.02 | — | — |
| `apps/desktop/src/renderer/import/ImportReferenceButton.tsx` | — | — | 4.02 | — | — |
| `apps/desktop/src/renderer/import/*.test.tsx` | — | — | 4.02 | — | — |
| `apps/desktop/src/renderer/cards/GenerationCard.tsx` (mount; *cond.* badge fallback / "No preview") | — | — | 4.02 | — | — |
| other 1.31 `apps/desktop/src/renderer/cards/*` badge/preview file (*cond.*) | — | — | 4.02 | — | — |
| `apps/desktop/src/renderer/form/RefsSection.tsx` | — | — | 4.02 | — | — |
| `apps/desktop/src/renderer/export/*` | — | — | 4.06 | — | — |
| `apps/desktop/src/renderer/store/entities/exportJobs.ts` | — | — | 4.06 | — | — |
| `packages/core/src/commands/export/timeline.ts` | — | — | 4.06 | — | — |
| `packages/core/src/media/timeline-build.ts` | — | — | 4.06 | — | — |
| `packages/core/test/media/timeline-build.test.ts` | — | — | 4.06 | — | — |
| `packages/core/test/commands/export-timeline.test.ts` | — | — | 4.06 | — | — |
| `apps/desktop/e2e/export-dialog.spec.ts` | — | — | 4.06 | — | — |
| `apps/desktop/src/renderer/overlay/actions/ExportTakeAction.tsx` | — | — | 4.06 | — | — |
| `apps/desktop/src/renderer/canvas/project-toolbar/ExportAction.tsx` | — | — | 4.06 | — | — |
| `apps/desktop/e2e/export.spec.ts` | — | — | — | 4.09 | — |
| `apps/desktop/e2e/fixtures/media-export.ts` | — | — | — | 4.09 | — |

### Slice 5

| File | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| `packages/schema/src/commands/subject.ts` (namespace file of `look.setVoiceRef`, per slice-2 layout) (+test) | — | 5.01a | — | — | — |
| `packages/core/src/commands/<look ns>/setVoiceRef.ts` (+test) (dir per slice-2 layout) | — | 5.01a | — | — | — |
| `packages/core/src/media/voice-ref.ts` (+test) | — | 5.01a | — | — | — |
| `packages/core/src/domain/dialogue.ts` (+test) | — | 5.02 | — | — | — |
| split-shots result handler under `packages/core/src/commands/shot/` (*cond.*) | — | 5.02 | — | — | — |
| `packages/core/src/llm/steps/write-prompts.ts` (*cond.*, dialogue copy only) | — | 5.02 | — | — | — |
| `apps/desktop/src/main/security.ts` (+test) | — | — | 5.01b | — | — |
| `apps/desktop/src/renderer/sheets/VoiceRef.tsx` (+test) | — | — | 5.01b | 5.05 | — |
| `apps/desktop/src/renderer/sheets/useVoiceRecorder.ts` | — | — | 5.01b | — | — |
| `apps/desktop/src/renderer/nodes/SheetNode.tsx` | — | — | 5.01b | — | — |
| `apps/desktop/e2e/voice-ref.spec.ts` | — | — | 5.01b | — | — |
| formatter dialogue section in `packages/core/src/providers/format/` (3.01's `sections.ts` or per refresh) (+golden) | — | — | 5.03b | — | — |
| `packages/core/test/fixtures/byteplus/seedance-2-5/voice-refs-two-speakers.json` | — | — | 5.03b | — | — |
| `packages/core/test/fixtures/byteplus/seedance-2-5/voice-refs-generate-audio-off.json` | — | — | 5.03b | — | — |
| `packages/core/test/fixtures/byteplus/seedance-2-5/finalize-with-voice-draft.json` | — | — | 5.03b | — | — |
| `apps/desktop/src/renderer/overlay/voice/VoiceCompare.tsx` (+test) | — | — | 5.04 | 5.05 | — |
| `apps/desktop/src/renderer/overlay/voice/useAbPlayback.ts` (+test) | — | — | 5.04 | — | — |
| `apps/desktop/src/renderer/overlay/actions/VoiceCompareAction.tsx` | — | — | 5.04 | — | — |
| `apps/desktop/e2e/voice-compare.spec.ts` | — | — | 5.04 | — | — |
| `apps/desktop/e2e/voices.spec.ts` | — | — | — | 5.05 | — |
| `apps/desktop/e2e/fixtures/voices/*` | — | — | — | 5.05 | — |

(5.03a's only file, `preflight-audio.ts`, and 5.03b's `refs-voice.ts` and `seedance-audio.ts` are in the shared-seams table.)

### Slice 6

| File | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| `packages/core/src/domain/keyframe.ts` (+test) | — | 6.01 | — | — | — |
| `packages/core/src/commands/card/generate-keyframe.test.ts` | — | 6.01 | — | — | — |
| `packages/core/src/commands/take/approve.ts` (+test) | — | 6.01 | 6.04 (*cond.*) | 6.05 | — |
| `packages/core/src/domain/stale-chain.ts` (+test) | — | 6.01 (stub) | — | 6.05 | — |
| `apps/desktop/src/renderer/nodes/ShotCardNode.tsx` | — | 6.01 | — | 6.05 | 6.06 |
| `apps/desktop/src/renderer/nodes/shot/KeyframeSlots.tsx` (+test) | — | 6.01 | — | — | 6.06 |
| `apps/desktop/src/renderer/form/ModelPicker.tsx` (*cond.*) | — | 6.01 | — | — | — |
| `seedance-omni-refs` custom form file in `apps/desktop/src/renderer/form/custom/` (*cond.*) | — | 6.01 | — | — | — |
| `spikes/byteplus/frames.ts` | — | 6.02p | — | — | — |
| `spikes/byteplus/frames.test.ts` | — | 6.02p | — | — | — |
| `docs/spikes/S1-frames.md` | — | 6.02p | — | — | — |
| `packages/core/src/media/frames.ts` (+test) | — | 6.03 | — | — | — |
| `packages/core/src/media/last-frame.ts` (+test) | — | 6.03 | — | — | — |
| `packages/core/src/media/last-frame.module.ts` | — | 6.03 | — | — | — |
| `packages/core/src/domain/chain.ts` (+test) | — | — | 6.04 | 6.05 | — |
| `packages/core/src/tracker/scheduler.ts` (+ scheduler/chain test) | — | — | 6.04 | — | — |
| `packages/core/src/commands/shot/setChain.ts` (+test) | — | — | 6.04 | — | — |
| `packages/schema/src/commands/shot.ts` | — | — | 6.04 | 6.05 | — |
| `packages/core/src/providers/byteplus/seedance.frames.test.ts` | — | — | — | 6.02 | — |
| `packages/core/test/fixtures/byteplus/seedance-2-5/{first-frame,first-last,chain-frame,first-frame-with-end}.json` | — | — | — | 6.02 | — |
| `packages/core/src/commands/take/useLastFrameAsNextStart.ts` (+test) | — | — | — | 6.05 | — |
| `packages/schema/src/commands/take.ts` | — | — | — | 6.05 | — |
| `packages/core/src/commands/shot/dismissStaleChain.ts` (+test) | — | — | — | 6.05 | — |
| `packages/core/src/commands/take/select.ts` | — | — | — | 6.05 | — |
| `packages/core/src/commands/take/delete.ts` (*cond.*) | — | — | — | 6.05 | — |
| `scene.snapshot` query file (*cond.*) | — | — | — | 6.05 | — |
| `apps/desktop/src/renderer/nodes/shot/ChainMarker.tsx` (+test) | — | — | — | 6.05 | 6.06 |
| `apps/desktop/src/renderer/overlay/actions/UseLastFrameAction.tsx` | — | — | — | 6.05 | 6.06 |
| `apps/desktop/e2e/chain-ui.spec.ts` | — | — | — | 6.05 | — |
| `apps/desktop/e2e/continuity.spec.ts` | — | — | — | — | 6.06 |

### Slice 7

| File | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| `packages/schema/src/skills.ts` (+test) | — | 7.01 | — | — | — |
| `packages/schema/src/commands/skills.ts` (+test) | — | 7.01 | — | — | — |
| `packages/schema/src/queries/skills.ts` (CC-18) | — | 7.01 | — | — | — |
| `packages/core/src/skills/paths.ts` (+test) | — | 7.01 | — | — | — |
| `packages/core/src/skills/parse.ts` (+test) | — | 7.01 | — | — | — |
| `packages/core/src/skills/validate.ts` (+test) | — | 7.01 | — | — | — |
| `packages/core/src/skills/versions.ts` (+test) | — | 7.01 | — | — | — |
| `packages/core/src/skills/store.ts` (+test) | — | 7.01 | — | — | — |
| `packages/core/src/skills/service.ts` (+test) | — | 7.01 | 7.07 | — | — |
| `packages/core/src/skills/provenance.ts` (+test) | — | 7.01 | — | — | — |
| `packages/core/src/skills/resolve.ts` (+test) | — | 7.01 | — | — | — |
| `packages/core/src/skills/defaults.ts` (+test) | — | 7.01 (stub) | 7.06 | — | — |
| `packages/core/src/commands/skills/{create,update,rename,duplicate,delete}.ts` (+tests) | — | 7.01 | — | — | — |
| `packages/core/src/queries/skills-list.ts`, `skill-get.ts` (or CC-18 names) (+tests) | — | 7.01 | — | — | — |
| `packages/core/test/fixtures/skills/**` except `import/` | — | 7.01 | — | — | — |
| `apps/desktop/src/renderer/settings/skills/SkillsPage.tsx` (+test) | — | — | 7.02a | 7.02b | 7.08 |
| `apps/desktop/src/renderer/settings/skills/{SkillList,SkillEditor,FrontmatterForm,MarkdownPreview}.tsx`, `useSkills.ts` (+tests) | — | — | 7.02a | — | 7.08 |
| `apps/desktop/src/renderer/settings/skills/index.tsx` (section module) | — | — | 7.02a | — | — |
| `apps/desktop/e2e/skills-manager.spec.ts` | — | — | 7.02a | 7.02b | — |
| `packages/core/src/skills/io.ts` (+test) | — | — | 7.03 | — | — |
| `packages/core/src/commands/skills/import.ts`, `export.ts` (+tests) | — | — | 7.03 | — | — |
| `packages/core/test/fixtures/skills/import/**` | — | — | 7.03 | — | — |
| `packages/core/src/llm/runner.ts` | — | — | 7.04a | — | — |
| `packages/core/src/llm/runner.skills.test.ts` | — | — | 7.04a | — | — |
| `packages/core/src/skills/{step-tags,system-append,selection}.ts` (+tests) | — | — | 7.04a | — | — |
| `packages/core/src/commands/skills/select.ts` (+test) | — | — | 7.04a | — | — |
| `apps/desktop/src/renderer/skills/{SkillPicker,StepSkillPicker}.tsx` (+tests) | — | — | 7.04a | — | 7.08 |
| `apps/desktop/src/renderer/canvas/SceneCanvas.tsx` | — | — | 7.04a | — | — |
| `packages/core/src/commands/skills/setDefault.ts` (+test) | — | — | 7.06 | — | — |
| `apps/desktop/src/renderer/settings/skills/DefaultsPanel.tsx` (+test) | — | — | 7.06 (on the parent's G2 prep stub) | — | 7.08 |
| `apps/desktop/resources/skills/{screenwriter,storyboard-artist,cinematographer,ad-copywriter,character-sheet-rules}/SKILL.md` | — | — | 7.07 | — | — |
| `packages/core/src/skills/starter.ts` (+test) + shipped-files validation test | — | — | 7.07 | — | — |
| `apps/desktop/src/renderer/settings/skills/{HistoryPanel,DiffView,ImportExport,StarterUpdate}.tsx` (+tests) | — | — | — | 7.02b | 7.08 |
| `apps/desktop/src/renderer/nodes/script/slots/ExtractSkillPicker.tsx` (+test) | — | — | — | 7.04b | 7.08 |
| `packages/core/src/llm/steps/rewrite.ts` (+test) | — | — | — | 7.05a | — |
| `packages/schema/src/llm/rewrite.ts` (+test) | — | — | — | 7.05a | — |
| `packages/core/src/commands/skills/rewritePrompt.ts` (+test) | — | — | — | 7.05a | — |
| `packages/core/src/commands/card/generate.skills.test.ts` | — | — | — | 7.05a | — |
| `tooling/fake-claude/fixtures/slice-7/prompt.rewriteWithSkills/*.json` (*cond.*: not shipped by 1.21) | — | — | — | 7.05a | — |
| `apps/desktop/src/renderer/form/skills/**` | — | — | — | 7.05b | 7.08 |
| `apps/desktop/src/renderer/form/FormPanel.tsx` | — | — | — | 7.05b | 7.08 (*cond.* flag read) |
| `apps/desktop/e2e/skills.spec.ts` | — | — | — | — | 7.08 |
| `packages/core/package.json`, `apps/desktop/package.json`, `pnpm-lock.yaml` | — | prep (slice 7 branch) | prep (slice 7 branch) | — | — |

### Slice 8

| File | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| `packages/schema/src/commands/idea.ts` (+test) | — | 8.01 | — | — | — |
| `packages/schema/src/llm/idea-expand.ts` (+test) | — | 8.01 | — | — | — |
| `packages/core/src/llm/steps/idea-expand.ts` (+test) | — | 8.01 | — | — | — |
| `packages/core/src/domain/idea.ts` (+test) | — | 8.01 | — | — | — |
| `packages/core/src/commands/idea/update.ts` (+test) | — | 8.01 | — | — | — |
| `packages/core/src/commands/idea/expand.ts` (+test) | — | 8.01 | — | — | — |
| `packages/schema/src/events/idea.ts` (+test) | — | 8.01 | — | — | — |
| `packages/core/src/queries/project-snapshot/idea.ts` (+test) | — | 8.01 | — | — | — |
| `packages/schema/src/snapshot/idea.ts` | — | 8.01 | — | — | — |
| `packages/core/src/project/hooks/idea-node.ts` | — | 8.01 | — | — | — |
| `apps/desktop/src/renderer/store/entities/ideas.ts` | — | 8.01 | — | — | — |
| `apps/desktop/src/renderer/nodes/IdeaNode.tsx` | — | 8.01 | — | 8.04 | — |
| `apps/desktop/src/renderer/nodes/idea/IdeaForm.tsx` | — | 8.01 | — | — | — |
| `apps/desktop/src/renderer/nodes/idea/WriteScriptButton.tsx` | — | 8.01 (stub) | 8.02 | 8.04 | — |
| `apps/desktop/src/renderer/nodes/idea/SkipButton.tsx` | — | 8.01 (stub) | 8.03 | 8.04 | — |
| `apps/desktop/src/renderer/nodes/idea/flag.ts` | — | 8.01 | — | 8.04 (delete) | — |
| `apps/desktop/src/renderer/nodes/script/ScriptGenerateSlot.tsx` (or `nodes/script/slots/`, Q-GB-7) | — | 8.01 (stub) | 8.02 | 8.04 | — |
| `apps/desktop/src/renderer/nodes/script/paste-intent.ts` (+test) | — | 8.01 | — | — | — |
| `packages/schema/src/llm/script-write.ts` (+test) | — | — | 8.02 | — | — |
| `packages/core/src/llm/steps/script-write.ts` (+test) | — | — | 8.02 | — | — |
| `packages/core/src/commands/script/generate.ts` (+test) | — | — | 8.02 | — | — |
| `packages/schema/src/commands/script.ts` | — | — | 8.02 | — | — |
| `packages/core/src/commands/idea/skip.ts` (+test) | — | — | 8.03 | — | — |
| `apps/desktop/e2e/idea-skip.spec.ts` | — | — | 8.03 | 8.04 | — |
| `apps/desktop/e2e/idea.spec.ts` | — | — | — | 8.04 | — |
| `tooling/fake-claude/fixtures/slice-8/{idea.expand,script.write}/*.json` | — | — | — | 8.04 | — |

**Check result.** Every cell holds at most one task, apart from the union barrels. Inside each wave, no file has two owners across the five slices. When one file has owners in several waves, they are all on the same branch. The one exception is a G0 unit-B task followed by a single slice: the G0 edit is on `main` before the cut, so every slice branch already contains it. No task owns DB schema or `migrations/` except B.00. No task owns a hot file: `electron-builder.yml`, `package.json` and the lockfile are parent prep.

## Cross-branch section

These are files edited on more than one slice branch, in any wave. They do not clash inside a wave, but they would conflict at merge-to-main in PASS order.

**After the rulings above, the only cross-branch files are the union barrels**, and `.gitattributes` already marks them `merge=union`:

| File | Slices | Merge rule |
|---|---|---|
| `packages/schema/src/index.ts` | B (on `main`), 7 | union; after the rebase, check for no duplicate `export` line, then run `pnpm verify` |
| `packages/schema/src/commands/index.ts` | 4, 7, 8 | union (same check) |
| `packages/schema/src/events/index.ts` | 4, 8 | union |
| `packages/schema/src/queries/index.ts` | 4, 7 | union |
| `packages/schema/src/snapshot/index.ts` | 8 | union |
| `packages/core/src/index.ts` | 7 | union |

**What the rulings removed** (each was cross-branch as the slice plans stood):

| File | Was edited by | Now |
|---|---|---|
| `packages/core/src/commands/card/generate.ts` | 6.01 (G1), 6.05 (G3), 7.05a (G3) | B.01a seam + 6.01 only (Q-GB-2) |
| `packages/core/src/domain/refs.ts` | 6.01 (G1), 5.03b (G2), 6.02 (G3) | B.01a seam + slice 6 only (Q-GB-11) |
| `packages/core/src/providers/byteplus/seedance.ts` | 5.03b (G2), 6.02 (G3) | B.01a seam + 6.02 only (Q-GB-11) |
| `packages/core/src/providers/byteplus/models/seedance-2-5.ts` | 5.03a (G2), 6.02 (G3) | B.01a (slice-5 values) + 6.02 only (Q-GB-11) |
| `packages/schema/src/manifest.ts` | 5.03a (G2), 6.02 (G3, cond.) | B.01a + 6.02 (cond.) only (Q-GB-11) |
| `packages/core/src/domain/preflight.ts` | 5.03a (G2), 6.04 (G2), 6.02 (G3) | B.01a seam + slice 6 only (Q-GB-3) |
| `apps/desktop/src/renderer/nodes/ScriptNode.tsx` | 8.01 (G1), 7.04b (G3) | B.01b slots + 8.01 only (Q-GB-7) |
| `apps/desktop/src/renderer/nodes/ShotCardNode.tsx` | 6.01/6.05/6.06, 4.02 (G2) | slice 6 only; 4.02 → `cards/GenerationCard.tsx` (Q-GB-15) |
| ProjectSettings zod | slice 4 prep (G1), 5.03b (G2) | B.01a (Q-GB-9) |
| AppSettings zod | slice 4 prep (G1), slice 7 (cond.) | B.01a (Q-GB-19) |
| dev-flag definition | 6.01 (cond.), 6.06 (G4), 7.08 (G4) | B.01a, or no edits (Q-GB-8) |
| `apps/desktop/electron-builder.yml` | slice 5 G2 prep, slice 7 (CC-15) | parent G0 prep on `main` (Q-GB-14) |
| overlay shell / actions registry | 3.20a gap: slice 5 (cond.), slice 6 G3 prep | B.01b (Q-GB-13) |
| Settings section list | 4.07 (cond.), 7.02a (cond.) | B.01b / convention (Q-GB-17) |
| host dialog RPC | slice 4 G1 prep, needed by 5.01a and 7.03 | B.01b (Q-GB-18) |
| `GenerationRequest` / `commands/card.ts` | 6.01 (cond.), 7.05a (cond.) | B.01a item 10 + 6.01 (cond.) (Q-GB-25) |
| split-shots handler | 5.02 (G1), 6.04 (implied by Q-6-b1) | 5.02 only (Q-GB-20) |
| e2e fake provider | 6.05/6.06 (cond.), possibly 5.05 | B.01b + slice 6 only (Q-GB-21) |
| `docs/spec/**`, `PLAN.md` | every slice's verification and fact corrections | parent on `main` only (Q-GB-22) |

**Fallback merge rules.** These apply only if the refresh shows a seam cannot be built and the parent accepts the cross-branch edit instead.

- **M-1 (generic).** The slice that PASSes later rebases onto `main` and keeps both edits. The builder who resolves the conflict is the later slice's builder of the conflicting task. They re-run the earlier slice's tests for that file as well as their own (e.g. 5.03b's Seedance goldens unchanged when 6.02 rebases). The parent then runs a scoped re-review: **full** for provider adapters, preflight and `card.generate`.
- **M-2 (adapter).** For `seedance.ts`, `refs.ts` and `seedance-2-5.ts`, if slice 6 rebases after slice 5 (the expected PASS order, since slice 5 verifies after G3 and slice 6 after G4):
  - every 5.03b golden must pass byte-for-byte;
  - the `unverified[]` entries of both slices are kept as a union;
  - `omni_reference_task_type` must appear on no frame-mode golden (Q-6-8).
- **M-3 (form).** If 4.02's mount has to go into `FormPanel.tsx`, then 4.02 owns it in G2 and 7.05b in G3 (same file, different branches). Slice 4 is expected to PASS first, so slice 7 rebases under M-1.
- Expected PASS order: slices 4, 5 and 8 after G3 (in whatever order they pass), then slices 6 and 7 after G4. All rules above name "the later slice" generically, so a different order changes nothing.

## Plan deltas for the parent

Apply these before the plans are committed, or at the refresh of each unit. Each delta cites the ruling behind it.

- **`docs/spec/PLAN.md` § Group B** (Q-GB-1):
  - G0 row: "B.00, B.01a, B.01b".
  - G1: 13 tasks (5.01 → 5.01a; add 6.02p). G2: 14 tasks (5.01b, 5.03a, 5.03b, 7.02a, 7.04a in place of 5.01, 5.03, 7.02, 7.04). G3: 9 tasks (7.02b, 7.04b, 7.05a, 7.05b in place of 7.05).
  - Add task rows B.01a and B.01b, and replace the G2 note "6.02 deliberately held to G3…" with "Seedance seams land in B.01a".
  - Hot-spot line: point to `docs/plans/group-B.md` § Cross-branch.
- **`docs/plans/slice-B.md`:**
  - Add task sections B.01a and B.01b (contents: Q-GB-1 items, with Exact values copied from Q-4-4, Q-4-11, Q-5-5, Q-5-7, Q-5-25, Q-5-27, Q-7-13). Both depend only on slice 3 on `main`.
  - Max parallel 3. Waves G0 = B.00 ∥ B.01a ∥ B.01b, with B.00 the only DB-schema owner.
  - Unit B verification covers all three tasks. The G0 prep includes the `electron-builder.yml` edit (Q-GB-14).
- **`docs/plans/slice-4.md`:**
  - G1 prep: drop the host-dialog, storage-key and `timelineFps` items (now B.01a/B.01b; Q-GB-9, Q-GB-18, Q-GB-19).
  - 4.02: mount in `apps/desktop/src/renderer/cards/GenerationCard.tsx`, never `ShotCardNode.tsx`. Make the badge and "No preview" cond. edits only in `cards/*`. Mount References in `form/RefsSection.tsx`, never `FormPanel.tsx` (Q-GB-12, Q-GB-15).
  - 4.06:
    - store file `apps/desktop/src/renderer/store/entities/exportJobs.ts` (R-P13);
    - top bar → new `apps/desktop/src/renderer/canvas/project-toolbar/ExportAction.tsx`, with no shared edit (3.00c);
    - overlay file `overlay/actions/ExportTakeAction.tsx` (Q-GB-13).
  - 4.07: section module `settings/storage/index.tsx`, with no nav edit (Q-GB-17).
  - 4.08:
    - disk-full as a `GateSource` in `disk.ts` plus new `packages/core/src/storage/disk.module.ts` (timers, registration);
    - edit `core/tracker/gates.ts` only if it has no registration API; never `scheduler.ts`;
    - drop the banner-list cond. (banners convention) and the engine boot-wiring edit (Q-GB-16).
  - 4.03: event file `packages/schema/src/events/export.ts`; add the cond. notification-schema edit for `export_done` to Owns.
- **`docs/plans/slice-5.md`:**
  - G2 prep: `electron-builder.yml` moved to G0 (Q-GB-14).
  - 5.03a: Owns = `packages/core/src/domain/preflight-audio.ts` (+test) only. The `manifest.ts` field and the `seedance-2-5.ts` values move to B.01a. Depends on B.01a (Q-GB-3, Q-GB-11).
  - 5.03b: Owns = `packages/core/src/domain/refs-voice.ts` (+test), `packages/core/src/providers/byteplus/seedance-audio.ts` (+ `seedance-audio.contract.test.ts`), the formatter dialogue section (+golden), and the three `seedance-2-5/voice-*`/`finalize-with-voice-draft` fixtures.
    - Drop `refs.ts`, `seedance.ts` and the ProjectSettings zod file. 5.03b must not edit them (Q-GB-9, Q-GB-11).
    - The rule "send `omni_reference_task_type: "reference"` when `reference_*` items exist" lives in `referenceTaskType` (Q-5-29).
  - 5.04: file name `overlay/actions/VoiceCompareAction.tsx`, with no registry edit (Q-GB-13).
  - Shared-files table: SheetNode has no clash (Q-GB-6). 5.05 never edits the fake provider (Q-GB-21).
- **`docs/plans/slice-6.md`:**
  - 6.01: add `packages/core/src/domain/stale-chain.ts` (stub) and its call in `generate.ts`, plus `take/reroll.ts` (cond.). Drop the dev-flag definition cond. (Q-GB-2, Q-GB-8).
  - 6.05: drop `generate.ts` and `take/reroll.ts`; own `stale-chain.ts` (Q-GB-2).
  - 6.02:
    - drop "Depends on 5.03/5.03b merged on `slice/05-voices`";
    - must not edit `refs-voice.ts`, `seedance-audio.ts` or `preflight-audio.ts`;
    - the frame-mode filter in `refs.ts` drops `voice` refs too, and the form note becomes "Character and voice refs not sent in first-frame mode" (Q-GB-11, Q-GB-23).
  - 6.03: the post-download hook is the new `packages/core/src/media/last-frame.module.ts`. It never edits `download.ts`, `proxy.ts`, `queue.ts` or `media.module.ts` (Q-GB-10).
  - 6.04: first-shot normalisation at read time in `chain.ts`; no edit to the split handler (Q-GB-20).
  - 6.06: drop the dev-flag definition file (Q-GB-8).
  - G3 prep: the overlay conversion moved to B.01b (Q-GB-13). The `S1.md` link goes on `main` after the slice 6 merge (Q-GB-22).
- **`docs/plans/slice-7.md`:**
  - 7.04b: Owns = `apps/desktop/src/renderer/nodes/script/slots/ExtractSkillPicker.tsx` (+test); no `ScriptNode.tsx` edit (Q-GB-7).
  - 7.05a: drop the `generate.ts` edit and the cond. `GenerationRequest` schema file. 7.05a fills `packages/core/src/skills/apply.ts` (B.01a stub) and keeps `generate.skills.test.ts`. Add the cond. fake-claude fixture path `tooling/fake-claude/fixtures/slice-7/prompt.rewriteWithSkills/` (Q-GB-2, Q-GB-24, Q-GB-25).
  - 7.01: must not create `core/skills/apply.ts`, which B.01a puts on `main`.
  - 7.02a: add section module `settings/skills/index.tsx`, with no nav edit (Q-GB-17).
  - 7.03: dialogs via the B.01b host RPC (Q-GB-18).
  - 7.07: `extraResources` is G0 parent prep (Q-GB-14).
  - 7.08: no flag-definition edit (Q-GB-8).
  - CC-16 AppSettings keys come from B.01a (Q-GB-19).
- **`docs/plans/slice-8.md`:**
  - 8.01:
    - store entity `apps/desktop/src/renderer/store/entities/ideas.ts`;
    - hook `packages/core/src/project/hooks/idea-node.ts`;
    - contributor `packages/core/src/queries/project-snapshot/idea.ts` + `packages/schema/src/snapshot/idea.ts`;
    - strike the "store registration" and "create/open handler" shared edits (R-P13, R-P14, Q-1-50; Q-GB-5, Q-GB-24).
    - Optionally place `ScriptGenerateSlot` under `nodes/script/slots/` (Q-GB-7).
  - 8.04: fixture paths `tooling/fake-claude/fixtures/slice-8/idea.expand/<scenario>.json` and `…/script.write/<scenario>.json` (Q-1-49).
- **Outside Group B (note only):** fixture folder is `seedance-2-5/` (manifest shortName, 10 §2) in every plan; parent ruling 2026-11-28 supersedes Q-GB-24's `seedance-2.5/`.

## Open questions

None.
