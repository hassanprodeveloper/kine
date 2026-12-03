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

## 3. Assumptions (`A-xx`, DL-65 "not drawn = nearest pattern")

| ID | Task | Assumption |
|---|---|---|
| A-1 | V0-T04 | The generation unit keeps the name `shot` (card, folder `SHnn`, `shot_*` tables). The viewing unit is `shot_cut`, called "cut" in the UI. Renaming `shot` to `segment` everywhere is rejected as too large a migration. |
| A-2 | V0-T05 | Sequences group scenes; an act is a label on a sequence, not its own table. A film with no sequences behaves as one implicit sequence. |
| A-3 | V0-T06 | Fake manifests use provider id `demo` and model ids `demo-image`, `demo-video`, `demo-video-draft`; never a real model id. |
| A-4 | V1-T07 | The DEMO badge reuses the existing status-bar and top-bar badge pattern. |
| A-5 | V0-T05 | `sequence.status` is `draft` or `approved`; approved only when all its scenes are approved (derived, spec 04 §6). |

(Rows are added by builders as `A-<next>` per CONVENTIONS.)
