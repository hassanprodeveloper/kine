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

## 3. Assumptions (`A-xx`, DL-65 "not drawn = nearest pattern")

| ID | Task | Assumption |
|---|---|---|
| A-1 | V0-T04 | The generation unit keeps the name `shot` (card, folder `SHnn`, `shot_*` tables). The viewing unit is `shot_cut`, called "cut" in the UI. Renaming `shot` to `segment` everywhere is rejected as too large a migration. |
| A-2 | V0-T05 | Sequences group scenes; an act is a label on a sequence, not its own table. A film with no sequences behaves as one implicit sequence. |
| A-3 | V0-T06 | Fake manifests use provider id `demo` and model ids `demo-image`, `demo-video`, `demo-video-draft`; never a real model id. |
| A-4 | V1-T07 | The DEMO badge reuses the existing status-bar and top-bar badge pattern. |

(Rows are added by builders as `A-<next>` per CONVENTIONS.)
