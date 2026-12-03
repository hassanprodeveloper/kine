# Open questions, assumptions and defaults

## 1. Owner questions not yet answered (each runs on its default)

| ID | Question | Default used | First affects |
|---|---|---|---|
| Q-O1 | The handoff says scene approval is irreversible (W19) and the canvas holds the listed nodes only. Q6 and Q5 change that. Do the V0 decision-log rows win for those surfaces until the handoff is updated (the DL-65 precedent), or do you update the handoff first? | V0 rows win; `handoff-requests.md` lists the lines | V2-T04, V2-T09 |
| Q3 | Scene plan and scene bible: tabs in the scene review panel, or new canvas nodes? | Tabs (no new node) | V6 |
| Q4 | ~~Identity test cost~~ **Answered:** no identity test (Toonflow has none); edit an element by prompt (V4-T04) and a "Draft first" checkbox (V4-T08) | owner ruling | V4 |
| Q7 | Prompt language for the lint word lists and trigger tables | English; word lists live in data files per language so another language is a data change | V7 |
| Q8 | Slice order as in the README | Yes, as written | all |
| Q9 | Build the A/B evaluation harness (V10) so each adopted rule is backed by a result | Yes, V10 | V10 |

## 2. Questions raised by the plan (owner ruling needed before the named task)

| ID | Question | Needed by |
|---|---|---|
| Q-O2 | Should demo mode be offered during first-run setup and in Settings, or hidden behind a developer switch? Default: both, with a visible DEMO badge. | V1-T07 |
| Q-O4 | **Answered:** short video, short film or story, drama episode, long-form film, music video, explainer or documentary, `custom`; no ads. Original question: initial video types for the project-creation picker. Default: short film (narrative), commercial / ad, music video, explainer / educational, social short (vertical), documentary-style, and `custom`. Each gets a profile file in V3-T08; owner may add, drop or rename. | V3-T08 |
| Q-O3 | May demo output be exported (export renders marked "DEMO" in the picture)? Default: yes, burned-in watermark text on every fake clip and image. | V1-T02 |
| Q-O5 | Export (PLAN 4.x, S22) was excluded in the first draft and is now V16. Do you want it in this plan, and why is S22 marked blocked in the redesign ledger? Default: included as V16. | V16 |
| Q-O6 | Lessons (PL-78): should lessons also be injected into first-generation steps, or only into `take.revise` as today? Default: only `take.revise`. | V13-T04 |
| Q-O7 | V14-T13 bundles undo and autosave, multi-film tabs, List view, real-actor verification and cross-film lessons. Keep all, or drop some? Default: keep all as optional sub-cards. | V14 |
| Q-V13-1 | V13-T02 adds the `ShotSpec` zod (`S/shotspec.ts`) before V7-T02 "ShotSpec v2 zod". Who owns it? Default: V13-T02 writes spec 05 §5 as it reads at build time (v2 if V0-T04 has landed); V7-T02 extends that file with cut editing instead of creating a second schema. | V13-T02, V7-T02 |
| Q-V13-2 | Spec 05 §7 says the engine downscales reference images to the provider's limit; core has no image library. Default: V13-T01 rejects an over-limit file before submit with a plain message; downscaling goes to `docs/spec/PLAN.md` Open items (needs a dependency choice). | V13-T01 |
| Q-V13-3 | Only BytePlus (Seedance, Seedream) has a `ModelAdapter`; Kling, MiniMax, OpenAI and Gemini have clients only. Default: V13-T01 contract tests cover Seedance and Seedream; the other providers attach refs when their adapters are built. | V13-T01 |
| Q-V13-4 | PL-73 offers two fixes. Default: open the studio library at engine start (`ensureStudioLibrary` has no caller today) and add app query `studio.library` → `{projectId}`; Home routes every `studio.*` call to `project:<id>` (spec 16 §8 already names that stream). | V13-T03 |
| Q-V13-5 | PL-38: no node delete command exists and C10 copy is not drawn. Default: `deleteKeyCode={null}` (keys delete nothing); elements are deleted from their card with a confirmation (V13-T07); a general node Delete waits for a spec. | V13-T06 |
| Q-V13-6 | PL-58 sidebar film menu. Default: wire Rename film and Move film to trash (`project.rename`, `project.trash` exist); hide Export film folder and Locate until their commands exist (V16); `13-ui.md` follows. PL-59: drop the tab tooltip and "Resume film" banner from DL-96. PL-69: record A-105 and the missing relock "mark for regeneration" in DL-98 as not built. | V13-T06 |
| Q-V13-7 | PL-19 needs the BtbN November month-end autobuild tag, asset name and SHA-256 (external facts). Default: the parent runs `kine-researcher` before V13-T05 and saves `docs/research/2026-12-03/PL-19.md`; without it T05 does the test half and stops NEEDS_CONTEXT. Deadline 2026-12-10. | V13-T05 |
| Q-V13-8 | Q18 ruled "no status check on canvas cards"; V13-T09 adds one. Default: Resubmit on an unknown card first runs `attempt.confirmUnknown {action:'check'}` (reconcile by spec 07); only `none`/`ambiguous` shows today's DL-29 confirm. Rows V13-T09 and V13-T10 were split (T13 resume, T14 dead code, T15 sheet polish) to keep one commit per card. | V13-T09 |
| Q-V14-1 | Keyframes have no design (W24, U2/Q1); V14-T01 builds them. Where do they live? Default: two optional slots (Start frame, End frame) on the shot video card, shown only when the model supports frames (H5 tag rule), engine kinds `keyframe_start`/`keyframe_end`; spec 02 `card.kind` note updated; `A-<next>` row. | V14-T01 |
| Q-V14-2 | Kling has no `ModelAdapter` (Q-V13-3), so Kling elements cannot be sent in a video request yet. Default: V14-T03 builds crops, element registration and the identity row, contract-tested; sending `@name` element refs waits for the Kling adapter (PLAN Open items). | V14-T03 |
| Q-V14-3 | Voice recording needs the microphone permission of spec 12 and a way to get recorded bytes to core. Default: build upload and record; the renderer records with MediaRecorder, writes nothing itself, and sends the bytes as a base64 field of `look.setVoiceRef` (≤ 15 s WAV is small); Windows prompt behaviour stays UNVERIFIED and is reported not covered. | V14-T04 |
| Q-V14-4 | Row V14-T05 depends on V5-T01, but V5 runs after V14 (V5 needs the Idea node). Default: V14-T05 has no V5 dependency; it writes `script_version` as today and V5 builds treatment and sequences on top. | V14-T05 |
| Q-V14-5 | Import needs a file picker; only `app.pickDirectory` exists. Default: add a host RPC `dialog.pickFile {filters}` in main next to the directory picker (same allow-list rules of spec 12); its Electron `dialog.showOpenDialog` facts come from a `kine-researcher` file if spec 12 has no source. | V14-T06 |
| Q-V14-6 | OS notifications (V14-T08) use Electron `Notification`; spec 13 §12 names the behaviour but carries no source URL. Default: the parent runs `kine-researcher` before V14-T08 (`docs/research/<date>/V14-T08.md`); batch window default 60 s, recorded in spec 09 §3. | V14-T08 |
| Q-V14-7 | LLM runner concurrency (PL-22) has no documented bound for the Claude CLI. Default: setting `llm.concurrency` integer 1–4, default 2 (DL-27 unchanged at default); higher values wait for a spec. | V14-T09 |
| Q-V14-8 | Replacement for a deprecated or removed model is not specified. Default: the same provider's newest `ga` manifest of the same kind (image/video) by manifest order; none → flag only. | V14-T11 |
| Q-V14-9 | PRD asks for persisted undo; spec 04 §9 says undo is per session, not persisted (API-1). Default: spec wins, session-only undo; persisted undo goes to PLAN Open items. Autosave already holds (every command persists). | V14-T13 |
| Q-V14-10 | Several films as tabs (Q19): nothing designs two films sharing the engine. Default: one engine project open at a time; a tab switch closes one and opens the other. | V14-T14 |
| Q-V14-11 | List view (PL-43) restores the switch DL-73 removed. Default: restore as a read-and-open list (no editing in rows) with a DL row amending DL-73 in V14-T16; say no to drop the card. | V14-T16 |
| Q-V14-12 | Real-actor verification for Seedance (U12) is in the V14-T13 row, but DL-06 keeps real actors out of V1 (console-only, no API). Default: no card cut; DL-06 holds until the owner changes it via `kine-spec-change`. | V14 (T13 row) |
| Q-V3-1 | DL-97's brief already has a Film `type` (drama, comedy, … commercial_ad, music_video, other). Is the new video type separate from it? Default: yes. Video type is the format (short video … custom, DL-110), brief `type` stays the genre; the New film dialog shows both; nothing is migrated. Alternative: replace the brief type with the video type (needs a DL-97 amendment and a data migration). | V3-T10, V3-T07 |
| Q-V3-2 | Profile and preference values have no source: default length/aspect per type (short video 60 s 9:16; short film 600 s; drama episode 1500 s; long-form 5400 s; music video 210 s; explainer 300 s; custom none; all others 16:9), type-specific inputs (platform; series title, episode number; track length; audience), `subtitles` default off, `voice` default none. Default: ship these as editable data; structure options, shot/sound rules, pacing thresholds and checks ship empty and V5, V6, V12 fill them. | V3-T01, V3-T08 |
| Q-V3-3 | Spec 08 names a built-in `SKILL.md` for `look.derive`, but no built-in skill ships (Q22, `C/skills/builtin.ts`), the owner said "keep it raw", and every built step keeps its instructions inline. Default: inline instructions in `C/llm/steps/look-derive.ts`; V3-T10 changes the 08 row's skill-file cell to "none (inline)". | V3-T10, V3-T05 |
| Q-V3-4 | Style lock axes: spec 02 gives "e.g. lens, light, palette, film look, texture, pace". Default: exactly these six keys (`lens, light, palette, filmLook, texture, pace`), each 1–120 chars; the lock is separate from DL-15 `style_json`, which is unchanged. | V3-T02, V3-T03 |
| Q-V3-5 | Can the style lock be removed? Default: no unlock command in V3; the lock is replaced by locking again (version + 1); turning style text off is `style_policy`. | V3-T03 |
| Q-V3-6 | Profile-setting overrides (structure, shot, sound, pacing, checks) have nothing to override while profiles ship them empty. Default: the command accepts and validates overrides for every setting key now; the UI shows only length and aspect; V5, V6, V12 add UI rows when they fill the values. | V3-T08, V3-T11 |

## 3. Assumptions (`A-xx`, DL-65 "not drawn = nearest pattern")

| ID | Task | Assumption |
|---|---|---|
| A-1 | V0-T04 | The generation unit keeps the name `shot` (card, folder `SHnn`, `shot_*` tables). The viewing unit is `shot_cut`, called "cut" in the UI. Renaming `shot` to `segment` everywhere is rejected as too large a migration. |
| A-2 | V0-T05 | Sequences group scenes; an act is a label on a sequence, not its own table. A film with no sequences behaves as one implicit sequence. |
| A-3 | V0-T06 | Fake manifests use provider id `demo` and model ids `demo-image`, `demo-video`, `demo-video-draft`; never a real model id. |
| A-4 | V1-T07 | The DEMO badge reuses the existing status-bar and top-bar badge pattern. |
| A-5 | V0-T05 | `sequence.status` is `draft` or `approved`; approved only when all its scenes are approved (derived, spec 04 §6). |
| A-6 | V2-T02 | Migration 0011 seeds one `stage_record` per scene: stage `scene`, subject_type `scene`, `confirmed` when `approved_at` is set else `draft`. Project-scope rows store the project id in `subject_id` (NOT NULL keeps the unique key effective). |
| A-7 | V2-T03 | Stage names in the dependency map (`stages/graph.ts`): project `script` → project `scenes` → scene `scene` → shot `shot`; an asset or look change marks the `shot` stage of shots whose `shot_look` uses the look. Only `draft`, `awaiting_confirmation`, `confirmed` rows become `needs_review`. Event `stage.invalidated {subject:{type,id}, stage, because}` (`stage.updated` is not built yet). Hooks: `script.paste`/`script.edit`, `scene.update`, `subject.look-lock` (replace/unlock). |
| A-8 | V2-T04 | `scene.reopen` returns `{id, invalidatedCount}`; a non-approved scene is refused `invalid_request` with message prefix `not_approved:`. Events: `scene.reopened` plus `stage.updated` with reason `reopened` (built since; was `stage.invalidated`, A-7). Schemas live in the existing `schema/commands/scene.ts` and `events/scene.ts`. `scene.approve` meta now `reversible: true`. |
| A-9 | V14-T12 | Settings Storage section (usage rows, Delete unselected takes, Purge proxies, inline confirm with bytes) is not drawn: built from `k-setup` rows and `k-btn` buttons like the existing Storage row. Tools act on the open film, else the first non-missing film in `projects.list`. |
| A-10 | V14-T15 | The canvas context menu (right-click on the pane) is not drawn: built as a `k-menu` with one `k-menu__item` "Tidy up", positioned fixed at the pointer like the card menu. |

(Rows are added by builders as `A-<next>` per CONVENTIONS.)
| A-11 | V2-T09 | Stage strip, needs-review badges and Reopen are not drawn. Strip: `k-badge` chips from `project.stages` in a `k-section` of the scene panel (`k-badge--warning` for `needs_review`). Reopen: a secondary `k-btn` under Generate videos on an approved scene, with a confirm dialog on the approve dialog's pattern saying nothing will rerun by itself. Q-O1 not ruled: V0 rows win. A refusal is not shown. |
| A-12 | V2-T10 | Blocked and quote tooltips are not drawn: the scene panel's Generate videos button is wrapped in the existing `Tooltip` (blockedBy reason from `project.next` when disabled; `shots.quote` label when enabled and a Shots node exists). Other generate buttons keep their current behavior. |
