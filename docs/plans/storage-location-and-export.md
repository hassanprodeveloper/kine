# Plan: films, the film brief and guide, the data location, exports

Status: draft v3 for review (plan only; no code changed). Updated 2026-12-02 on `feature/app-design-system-update`. More features will be added before it's final.

## 0. Scope

| # | Feature | Slices |
|---|---|---|
| A | App data lives in the OS app-data folder; no folder prompt at setup | 0, 1 |
| B | Exports go to a folder the user picks | 2 |
| C | "Project" becomes **"Film"** for users | 3 |
| D | **New film** modal collects a film brief: name, description, film type, visual style | 4 |
| E | **Film guide**: built on Create, given to every LLM step so prompts stay consistent across the film | 5 |
| F | **Character sheets you can inspect, edit and revise with Claude**, versioned | 6 |
| G | **Report an issue on any output → Claude analyses → targeted regenerate**, compare, accept, roll back | 7 |
| H | **Feedback-driven learning**: structured issues → validated, scoped lessons → selective retrieval | 8 |
| BUG | Owner-reported bugs (2026-12-02 screenshots): scenes-list horizontal scroll, wrong approved count, Tidy up zoom and focus, no way to choose a video model, progress bar overflow | B (first) |

Interpretation: "ad project / ad film" is read as **Add (new) film** and "model" as **modal**. If "ad film" means an *advertisement* film, the **Commercial / Ad** film type (§6.2) covers it.

## 1. What the repo does today (read for this plan)

| Area | Current behaviour | Where |
|---|---|---|
| userData | `<appData>/@kine/desktop` (DL-76), or `KINE_USER_DATA` | `apps/desktop/src/main/user-data.ts:14-16`, `apps/desktop/src/main/index.ts:22-25` |
| Projects root | default `<userData>/projects`, overridable by `settings.projectsRoot`, which the setup Storage step's **Change folder** sets | `apps/desktop/src/main/index.ts:60`, `packages/schema/src/settings.ts:35`, `apps/desktop/src/renderer/onboarding/StorageStep.tsx:157-166` |
| Root resolution | `payload.root ?? settings.projectsRoot ?? paths.projectsRoot` | `packages/core/src/commands/project/create.ts:11`, `packages/core/src/queries/storage-free-space.ts:30` |
| Studio library | `<projectsRoot>/_studio/`; re-registers if the root moves | `packages/core/src/studio/library.ts:32-38` |
| Registry | `app.db.projects.abs_path`, so existing projects keep opening anywhere | `migrations/app/0000_odd_marauders.sql:28-37` |
| Creating a project | Sidebar **+** (`aria-label="New project"`) opens an inline name field on Home → `project.create { name }`; no other details | `apps/desktop/src/renderer/shell/Sidebar.tsx:65-70`, `apps/desktop/src/renderer/home/HomeScreen.tsx:67-76,89` |
| `project.create` schema | `{ name, root? }` | `packages/schema/src/commands/project.ts:8-12` |
| Project row | `name, slug, settings_json, style_json, …`; `style_json` = five fields: lens, lighting, palette, filmLook, freeText (DL-15) | `packages/core/src/project/schema.ts:48-61`, `apps/desktop/src/renderer/nodes/style-fields.tsx:6-17` |
| Film context | `context/film.md` with revisions; first written **only after script extraction**, with "Logline & world" and "Visual style" left "not set" | `packages/core/src/context/film.ts:17-30,59-80`, `packages/core/src/llm/steps/script-extract.ts:96` |
| LLM context | Spec 08 §9 says film.md goes into most steps, but the steps built so far (`scene.splitShots`, `sheet.writePrompt`, `scene.edit`) assemble their own context per step and don't include it | `packages/core/src/llm/steps/*.ts` `buildContext`, `docs/spec/08-llm-backends.md` §8–§9 |
| Idea node | Already has premise, genre, tone, length, audience fields; creation Unspecified (U20); a new project starts at Script | `docs/spec/13-ui.md:79` |
| Export | Not built. DL-35 fixes output to `<project>/exports/`; a user-chosen folder is parked (PL-13) | `packages/core/src/project/schema.ts:4`, `docs/spec/README.md:67` |
| Release | `version 0.0.0`, no tags: nothing shipped to migrate | `apps/desktop/package.json:5` |

## 2. Decisions taken (recommended options, 2026-12-02)

| # | Decision |
|---|---|
| D1 | Windows: settings and `app.db` in Roaming `%APPDATA%\Kine`; films in `%LOCALAPPDATA%\Kine\films` (large media stays out of Roaming) |
| D2 | Rename the userData folder `@kine/desktop` → `Kine` (supersedes DL-76), with a one-shot dev move when the old folder exists and the new one doesn't |
| D3 | The Export dialog has a remembered **Destination** row with **Change…** (not a native dialog on every export) |
| D4 | Existing dev projects in a custom root stay registered where they are; the Studio library starts fresh at the new root (dev-only loss) |
| D5 | Settings → Storage: free space plus **Reveal data folder** |

New recommendations in this version (taken unless you object):

| # | Decision | Recommendation |
|---|---|---|
| D6 | How deep the Project → Film rename goes | **Everything users see** (UI copy, the on-disk folder `films/`, dialogs, errors, docs for users). **Internal identifiers stay `project`** (`project.*` commands, `packages/core/src/project/`, `project.db`, `projectId`), mapped in the glossary. A full code rename touches hundreds of files mid-redesign for no user benefit; it can be a later mechanical slice. |
| D7 | Where the guide lives | A separate **`context/guide.md`** (user-owned, revisioned) next to `film.md` (story bible, updated by Claude after approvals). `filmContext.update` never rewrites the guide, so the chosen style can't drift. |
| D8 | When the guide is written | On **Create**: the film and its brief are saved first, and a **template guide** is written at once, offline and without Claude. Then `film.writeGuide` (Claude) expands it in the background. If Claude is unavailable, the template guide stays and works. |
| D9 | Hand-typed provider prompts (no LLM in between) | Out of scope for now. The guide is applied wherever an LLM writes the prompt; in films that is every shot and sheet path today. A "style suffix" for raw prompts goes to PLAN.md → Open items. |

## 3. Conflicts to resolve first (`kine-spec-change`)

| Source | Now | Change |
|---|---|---|
| Handoff (level 0) setup: `setup-a4-storage.html`, `setup-a5-ready.html`, `setup-b-checklist.html`, `setup-spec.html` | Storage step with **Change folder**; Ready shows the path | No Storage step; a read-only storage check on Ready |
| Handoff sidebar/home copy and Spec 13/16 | "Projects", "New project", "Project folder" | "Films", "New film". Owner override, recorded in the DL. |
| Handoff | No design for a New-film modal | Unspecified (owner). Build it from `design/components/bundle.css` dialog, field, select and tile classes, and record it as a U-item. |
| DL-35, 10 §7, 13 Export row, 03 `export`, 02 `export_job.out_rel_path` | Exports only inside `<project>/exports/` | User-chosen destination |
| Q-1-101, 10 §1, 16 §4, 13 §2 | User-chosen projects root | Fixed root per OS (§4) |
| DL-76 | userData `@kine/desktop` | `Kine` (D2) |
| 08 §8–§9, 02 §3 | film.md starts at script extraction; no film brief | Add the `film_brief` data, `context/guide.md`, step `film.writeGuide`, and the "every film step gets the guide" rule |
| 13 Idea node (U20) | Idea fields entered separately | The brief seeds the Idea node's genre and tone when one exists |
| PLAN.md PL-13 | User-chosen export folder post-V1 | V1 |

One new DL per feature (A/B, C, D/E) keeps each reviewable on its own.

## 4. Feature A: data location

| OS | userData (`app.db`, settings, window state, vault) | Films root (film folders, `_studio`) |
|---|---|---|
| macOS | `~/Library/Application Support/Kine/` | `<userData>/films/` |
| Windows | `%APPDATA%\Kine\` | `%LOCALAPPDATA%\Kine\films\` |
| Linux | `~/.config/Kine/` | `<userData>/films/` |
| Tests | `KINE_USER_DATA` | `<KINE_USER_DATA>/films` |

These folders are already hidden by the OS, so Kine sets no hidden flag. External facts to ground with `kine-researcher` before code depends on them (UNVERIFIED until then):
- what `app.getPath('appData')` returns on each OS;
- that Electron has no `localAppData` path, so main reads `process.env.LOCALAPPDATA` with a fallback;
- Microsoft's guidance on Local vs Roaming AppData;
- `dialog.showOpenDialog` `openDirectory`/`createDirectory`/`defaultPath`;
- `app.getPath('videos')`.

## 5. Feature B: export destination

- The Film node footer's **Export clips** / **Export timeline** open the Export dialog (scope, format, fps per 13), with a **Destination** row: the last-used folder (default: the OS Videos/Movies folder) plus **Change…**.
- Rendering goes into `<film>/tmp/export-<jobId>/`. The result then moves to `<destination>/<film-slug>_<scope>_<timestamp>/`: `.part` until it's done, a rename on the same volume, copy and delete across volumes, and a `-2` suffix on a name collision.
- Free space is checked on the destination volume first.
- A missing or unwritable destination marks the job `failed` (new 09 codes); the temp output is kept so **Retry** can deliver it again.
- When the job is done, **Reveal** opens the folder.
- Sidebar **Export film folder…** (backup) copies the whole film folder, without `tmp/` or the lock file, with the same delivery code.

## 6. Features D and E: New film modal, brief and guide

### 6.1 The modal

It opens from the sidebar **+** ("New film") and from Home's empty state. It uses the shared `Dialog` (`apps/desktop/src/renderer/sheets/Dialog.tsx`). It has one screen, with no wizard:

| Field | Control | Required | Notes |
|---|---|---|---|
| Film name | text | yes | the same rules as today (trimmed, non-empty) |
| Description | textarea, about 500 chars | no | "What is it about? Who is it for?" |
| Film type | tile grid (single choice) + "Other…" free text | yes | §6.2 |
| Visual style | tile grid with a small sample swatch (single choice) + "Custom…" free text | yes | §6.3 |
| More options (collapsed) | aspect ratio (16:9, 9:16, 1:1, 2.39:1), tone (a few chips), target length (short < 3 min, medium, long) | no | defaults: 16:9, from the type, short |

**Create film** creates the film, closes the modal and opens the film. The guide finishes in the background, and its state shows on the Film node and in the status bar.

### 6.2 Film types (what the film is)

Ten types, chosen from the categories AI-video and stock platforms commonly offer and from how short-form creators sort their work. Each carries default tone words and pacing guidance for the guide.

| Id | Label | Guide defaults (examples) |
|---|---|---|
| `drama` | Drama | grounded emotion, character-driven, measured pacing |
| `romance` | Romance | warmth, intimacy, close framing, soft pacing |
| `comedy` | Comedy | timing, clear staging, bright tone |
| `action_thriller` | Action / Thriller | kinetic camera, tension, fast cutting |
| `horror` | Horror | dread, negative space, low-key light |
| `scifi_fantasy` | Sci-fi / Fantasy | world rules, scale, consistent invented details |
| `mystery_crime` | Mystery / Crime | reveals, shadows, restrained palette |
| `documentary` | Documentary | observational, natural light, interviews/b-roll |
| `commercial_ad` | Commercial / Ad | product hero shots, clean frames, brand clarity, short beats |
| `music_video` | Music video | rhythm-driven cuts, performance + mood imagery |
| `other` | Other (describe) | the user's text |

Kids & family and Explainer can be added later as data only.

### 6.3 Visual styles (how the film looks)

The user's examples mixed the two axes: "romantic" is a type, while "realism" and "animated character" are styles. Keeping them as two separate choices gives combinations like *Romance × Anime* or *Commercial × Cinematic realism*.

| Id | Label | Seeds `style_json` (lens · lighting · palette · filmLook) and guide rules |
|---|---|---|
| `cinematic_realism` | Cinematic realism | 35–50 mm, motivated naturalistic light, true-to-life palette, photoreal live-action |
| `documentary_natural` | Documentary / natural | handheld, available light, muted natural colour |
| `animation_3d` | 3D animation | stylized CG characters, soft global illumination, saturated palette |
| `anime` | Anime | 2D cel shading, clean line art, painted backgrounds |
| `cartoon_2d` | 2D cartoon | flat colour, bold outlines, exaggerated expressions |
| `stop_motion` | Stop-motion / clay | handmade textures, miniature sets, slight frame stutter |
| `illustrated` | Illustrated / painterly | watercolor or gouache textures, storybook framing |
| `noir` | Film noir | black and white, hard key light, deep shadows |
| `vintage_film` | Vintage film | 16 mm grain, faded colour, gate weave |
| `graphic_novel` | Comic / graphic novel | inked outlines, halftone, bold panel compositions |
| `custom` | Custom (describe) | the user's text |

Presets never name studios, artists or franchises: providers' content filters reject protected names, and the guide must not teach Claude to use them.

Types and styles are **data**: `packages/schema/src/film-brief.ts` (ids, zod) and `packages/core/src/film/presets.ts` (labels, defaults, guide fragments). Adding one is a data change, not a code change.

### 6.4 Data

- Add `project.brief_json` (project migration): `{ description?, type, typeOther?, style, styleCustom?, aspectRatio, tone[], length }`, as zod `FilmBriefSchema`.
- On create, the style preset fills `project.style_json` (the existing five fields), so the per-scene style override (DL-15) keeps working on top of it.
- `project.create` payload: `{ name, brief: FilmBrief }`. The command saves the film, the brief, the style and the **template guide** in one transaction (node-first), then queues `film.writeGuide`.
- New commands: `film.updateBrief { brief }` (re-seeds the style only when the user confirms, then writes a new guide revision) and `film.updateGuide { markdown }` (user edit, source `user`). New query: `film.guide`. The engine identifiers stay `project.*`/`film.*` per D6; `film.*` is new and user-named.

### 6.5 The guide (`context/guide.md`)

A short markdown document, target under 800 words, so it fits in every call. It has fixed sections:

1. **Film**: name, type, logline from the description, audience, tone, length, aspect ratio.
2. **Visual style**: the look in concrete prompt words (camera, lens, light, palette, texture, rendering), plus words to avoid.
3. **Writing scripts**: voice, pacing and dialogue density for this type.
4. **Prompting characters**: how to describe people or characters in this style (for example "stylized 3D proportions, consistent outfit per look, no photoreal skin detail"), always reusing the locked look descriptions.
5. **Prompting scenes and shots**: framing habits, camera movement vocabulary, how to state the style in each video prompt, continuity rules.
6. **Do not**: style breaks, such as mixing realism into an anime film or adding text overlays.

There are two ways the guide gets written:
- **Template guide** (sync, in core, `film/guide-template.ts`): the preset fragments and the brief fill the sections. It's deterministic and tested.
- **`film.writeGuide`** step (new, in 08 §7): input is the brief, the preset fragments and the template guide. Output is `{ markdown }`, validated for the six headings and the word cap. It has no tools, 3 max turns, `medium` effort. On success it writes guide rev 2 (source `llm`); on any failure the template stays, and the Film node shows "Guide: basic".

Guide revisions follow film.md: `context/guide-history/NNN.md` plus a `guide_rev` row, written atomically.

### 6.6 Used by every generation (the consistency rule)

- **One assembler, not per-step copies.** `llm/context/film-context.ts` exports `filmPreamble(project)` = guide.md + film.md when it exists + the style block (with any scene override).
- The runner prepends it to the user context of **every step whose scope is a film**. A step declares `scope: 'film' | 'studio' | 'app'` in `defineStep`; the runner, not each step, adds the preamble, so a new step can't forget it.
- Steps covered now: `scene.splitShots`, `sheet.writePrompt`, `scene.edit`, `script.extract` (guide only; film.md doesn't exist yet). Future steps get it automatically: `idea.expand`, `script.write`, `shot.writePrompts`, `prompt.rewriteWithSkills`, `preflight.check`, `take.reviseAfterReject`, `content.rewrite`, `filmContext.update`, `draft.review` (style section only).
- `studio.refinePrompt` is studio scope: no film guide.
- The instruction added to each film step: "Follow the Film guide. Every prompt you write must state the film's visual style in the guide's words; never switch style."
- `buildFilmMarkdown` (`context/film.ts:59`) fills "Logline & world" and "Visual style" from the brief instead of "not set".
- Enforcement test: a registry test fails if any `scope: 'film'` step's assembled context lacks the guide heading. Per-step tests assert the preamble is present.
- The run log (`context/runs/<id>/prompt.md`) already records the full prompt, so you can check that the guide was sent.
- If the Idea node exists, its genre and tone fields are seeded from the brief.

## 7. Slices and tasks

Vertical slices, one Conventional Commit per task, `bash scripts/task-gate.sh <ID>` green before each commit, `packages/core`/`schema` test-first, `graphify update .` after code changes, one Traject entry per finished slice.

**Order:** 0 → 1 → 3 → 4 → 5 → 2. Export (2) waits until the export feature itself is scheduled; the brief and guide matter more now.

### Slice 0: spec changes (docs only)

| Task | Work | Commit |
|---|---|---|
| 0.1 | `kine-researcher` grounds the §4 facts | `docs(research): ground app data paths and dialogs` |
| 0.2 | DL: data location and export (A, B) and spec edits per §3 | `docs(spec): fix data location and export destination` |
| 0.3 | DL: Film naming (C, D6), glossary entry Film ↔ `project` | `docs(spec): name projects films in the product` |
| 0.4 | DL: film brief and guide (D, E, D7–D9). Edits: 02 (`brief_json`, `guide_rev`), 03 (`film.*` commands, the `project.create` payload), 08 §7 (`film.writeGuide`), §8 (guide.md), §9 (preamble rule and scope), 13 (New film modal, U-item) | `docs(spec): add film brief and guide` |
| 0.5 | Redesign cards: retire the Storage step cards (`S6-T08`, `S6-T03`, `S6-T12`, `S6-T20`, `S6.md`) and add cards for slices 1, 3, 4, 5 | `docs(redesign): add film and storage cards` |

### Slice 1: fixed data location (A)

| Task | Layer | Work | Commit |
|---|---|---|---|
| 1.1 | main | `resolveProjectsRoot({env, platform, userData, localAppData})` → `…/films` per §4; `AppFolder = 'Kine'` and `migrateLegacyUserData` before `app.setPath` (D2); use it in `index.ts:60`. Tests: each platform, the env override, a missing `LOCALAPPDATA`, legacy rename only when the target is absent. | `feat(desktop): resolve films root per OS` |
| 1.2 | schema | Drop `settings.projectsRoot` (`settings.ts:35`, `commands/app.ts:22`) and `project.create.root`; a stale stored key still parses | `refactor(schema): drop user-chosen projects root` |
| 1.3 | core | `create.ts:11`, `storage-free-space.ts:30` and the Studio library use only `paths.projectsRoot`; remove `KINE_TEST_PROJECTS_ROOT` (`pick-directory.ts:13`) | `refactor(core): use the fixed films root` |
| 1.4 | renderer | Remove the Storage step: move its helpers to `onboarding/storage-check.ts`, then wizard Providers → Ready, "Three checks…", Ready shows a read-only storage row, `live-status.ts` reads on mount | `feat(desktop): remove storage step from setup` |
| 1.5 | tests | Fixtures `s6/setup-a4-storage.tsx` (remove), `setup-a5-ready.tsx`, `s6/seed.ts`; e2e: drop `root:` and the `projects-root` / `KINE_TEST_PROJECTS_ROOT` assertions (`thin-path.spec.ts:183-228`, `onboarding-providers.spec.ts:181`); setup baselines | `test(desktop): follow fixed data location` |
| 1.6 | full stack | Settings → Storage: free space plus **Reveal data folder** (`app.revealDataFolder` → host `shell.showItemInFolder`) | `feat(desktop): reveal data folder from settings` |

### Slice 3: Project → Film in the product (C)

| Task | Work | Commit |
|---|---|---|
| 3.1 | Inventory every user-visible "project" string (renderer copy, `aria-label`s, error messages from `kineError` that reach the UI, banners, the status bar running menu, setup copy) into a checklist in the card | `docs(redesign): list project strings to rename` |
| 3.2 | Renderer copy: Sidebar "Films", "New film", row menu "Rename film / Export film folder / Move film to trash", Home, banners ("Resume film"), Film tab tooltip. Update the behaviour specs and e2e selectors that match on text (prefer `data-*` hooks). | `feat(desktop): call projects films` |
| 3.3 | Core user-facing error text ("The films folder path is too long…", `project/service.ts:139,143`, the lock "Open anyway?" text) | `fix(core): name films in user messages` |
| 3.4 | On-disk folder name `films/` (done in 1.1); docs for users and the README | `docs: call projects films` |

### Slice 4: New film modal and brief (D)

| Task | Layer | Work | Commit |
|---|---|---|---|
| 4.1 | schema | `FilmBriefSchema`, `FILM_TYPES`, `VISUAL_STYLES` (ids), `project.create` payload `{name, brief}`, `film.updateBrief`. Tests first. | `feat(schema): add film brief` |
| 4.2 | core | Project migration `brief_json`; `presets.ts` (labels, `style_json` seeds, guide fragments); `project.create` stores the brief and seeds `style_json` in its transaction | `feat(core): store the film brief on create` |
| 4.3 | renderer | `NewFilmDialog` (name, description, type tiles, style tiles, More options), wired to the sidebar **+** and Home; it replaces the inline name field (`HomeScreen.tsx:67-100`); Create opens the film | `feat(desktop): create films from a new film dialog` |
| 4.4 | renderer | Film settings: **Edit brief** (same form, prefilled) → `film.updateBrief`, with "Apply the new style to the film's look?" confirm | `feat(desktop): edit the film brief` |
| 4.5 | tests | Behaviour spec plus e2e: create a film with type and style, reopen it, the brief and style persist | `test(desktop): cover film creation with brief` |

### Slice 5: film guide used by every generation (E)

| Task | Layer | Work | Commit |
|---|---|---|---|
| 5.1 | core | `guide-template.ts` + `guide_rev` migration + `writeGuide()` (atomic, revisioned); `project.create` writes guide rev 1 | `feat(core): write a template film guide on create` |
| 5.2 | core | `film.writeGuide` step (schema-validated, heading and word-cap `postValidate`), triggered after create and after `film.updateBrief`; falls back to the template | `feat(core): let Claude expand the film guide` |
| 5.3 | core | `scope` on `defineStep`; `filmPreamble()`; the runner prepends it to film-scope steps; the registry test enforces it; set scope on the four existing steps; `buildFilmMarkdown` fills Logline and Visual style from the brief | `feat(core): send the film guide with every film step` |
| 5.4 | full stack | Guide view and edit: Film node footer **Guide** opens a panel with the markdown, its state (Basic / Writing… / Ready) and Edit → `film.updateGuide`; query `film.guide` | `feat(desktop): view and edit the film guide` |
| 5.5 | tests | An integration test with a fake backend: create a film (Anime) → split shots → the captured prompt contains the guide's style section. Update the `context/runs` fixtures. | `test(core): prove guide reaches every film step` |

### Slice 2: export destination (B), when export is scheduled

| Task | Work | Commit |
|---|---|---|
| 2.1 | Host RPC `dialog.chooseExportFolder {defaultPath}`, command `export.chooseDestination`, setting `lastExportDir` | `feat(core): pick an export destination` |
| 2.2 | `storage/deliver.ts`: `.part` → rename / EXDEV copy, collision suffix, free-space check, new error codes | `feat(core): deliver export output to a destination` |
| 2.3 | `export_job` with `out_dir` + `tmp_rel_path`; render to `tmp/export-<jobId>`, deliver, `export.retryDelivery` | `feat(core): export into a chosen folder` |
| 2.4 | Export dialog Destination row, Reveal, Retry | `feat(desktop): choose export destination in dialog` |
| 2.5 | Sidebar **Export film folder…** (backup) | `feat(desktop): export a film folder` |

## 8. Features F–H: correction and learning

### 8.1 Architecture audit (what exists today)

| Concern | What the code already has | Where | Gap |
|---|---|---|---|
| Sheet storage and versions | A look's sheet is a `card(kind='sheet')`. Every generation is a `take` on it (`number`, `parent_take_id`, `request_json`, `output_asset_id`); files are `sheet_vNN.png`, never overwritten | `packages/core/src/project/schema.ts` (`card`, `take`), `packages/core/src/commands/sheet/generate.ts`, `packages/core/src/storage/sheet-path.ts` | Versions exist, but there's no "edit this version" path; every generation starts from text |
| Sheet reuse | `look.locked_sheet_asset_id` = the sheet every later generation uses. Unlock is refused while a shot or approved scene uses the look | `packages/core/src/commands/subject/look-lock.ts:1,41` | A sheet in use can't be fixed: locked means frozen |
| Sheet prompt | `sheet.writePrompt` (Claude, vision): the look's locked variants are auto-attached, plus picked refs and skills | `packages/core/src/llm/steps/sheet-write-prompt.ts`, 08 §7 | No "revise" mode (keep everything, change X) and no inspect step |
| Edit-capable models | Image manifests take reference images (e.g. gpt-image uses `/images/edits` when refs > 0; Seedream and Gemini image take refs) | `packages/core/src/providers/openai/models/gpt-image-2-6-sunburst.ts:41`, `providers/*/models/` | Enough for "regenerate with the current sheet as reference". No mask/inpaint path, and none is needed for V1 |
| Output versions | Card → many takes; `card.current_take_id` / `selected_take_id`; takes keep `review_json`, `reject_reason`; soft delete | `schema.ts` `card`, `take` | The history model is right; the UI for strip/compare/approve/reject is planned (PLAN 3.06), not built |
| Retry with changes | `attempt.retry {changes}` is accepted by the schema but refused until 3.20 | `packages/core/src/commands/attempt/retry.ts:3`, `packages/schema/src/commands/attempt.ts:7` | The natural hook for "regenerate with refined instructions" |
| Claude revision | Specced, not built: `take.reviseAfterReject` (ShotSpec + reject reason + review issues → `{spec, changeNote}`), `draft.review` (vision over frames → `issues[{type, severity, note}]`), `content.rewrite` | 08 §7, §10; 04 SM-1 (V1: user presses "Revise & reroll") | Shots only; sheets and studio images aren't covered; the issues don't persist as data |
| Learning | `lesson {id, take_id, text, status: proposed\|approved\|dismissed}`; spec: `lesson.propose` after a reject, approved lessons **appended to film.md** | `schema.ts` `lesson`, `packages/schema/src/entities.ts:63`, 08 §8, PLAN 9.17 | Appending to film.md is exactly the prompt bloat and context pollution the brief warns against. No category, scope, dedupe or retrieval |
| Prompt traceability | Each LLM run saves `prompt.md` and records skills given (`llm_run.skills_json`, DL-68) | 10 §1 `context/runs/`, 13 overlay right panel | Add the lessons applied the same way |
| Video for Claude | Claude can't watch video; the spec samples review frames to `keyframes/frames/` with ffmpeg | 10 §1, 08 §10 | Reuse it for issue analysis on video |

**Conclusion:** the data model already holds versions (takes) and an approval point (lock/select). The smallest solution adds **one new table (`issue`)**, **extends `lesson`**, adds **two Claude steps**, generalises the specced revise step, and builds the take strip/compare UI that is already planned. No vector DB, no RAG, no new agents.

### 8.2 Proposal: Feature F, character sheets as maintained assets

**Flow** (Element panel → the look's sheet):

1. **View**: version strip of the sheet card's takes (v01, v02…), the locked one marked, each with its prompt and model.
2. **Inspect with Claude**: new step `sheet.inspect` (vision). Input: the sheet image, the look description, subject fields, the film guide's style section. Output: `{issues[{category, severity, note, region?}], suggestions[]}`. Shown as a checklist; nothing is generated.
3. **Revise**: the user types an instruction ("add a side profile and an angry expression", "the jacket must be red") and/or ticks the inspect issues. `sheet.writePrompt` gets a `mode: 'revise'` with the current version attached as the **primary reference**. Claude writes a delta prompt (keep identity, layout and outfit; change only the listed points). It generates a **new take on the same card** (`parent_take_id` = the source version), on a reference-capable model. Nothing is overwritten.
4. **Extend**: the same mechanism with preset instructions (add expressions, poses, a turnaround, a detail panel). The sheet layout (three-view thirds, `panel_crops_json`) stays; extra panels go into a **companion sheet** on the same look. Re-laying out the main sheet would change crops other code depends on.
5. **Compare and adopt**: side-by-side with the source version. **Use this version** = relock the look to the new take.
6. **Revert**: relock any earlier version.

**Spec change:** relocking a look **in use** becomes allowed: "Replace sheet". It affects only **future** generations; existing takes keep their `request_json`, so finished shots are untouched. A confirm dialog lists the shots that use the look, with an optional "mark for regeneration". The rule that **unlock** is blocked while in use stays as it is.

### 8.3 Proposal: Feature G, report an issue → targeted regenerate

Applies to every card kind: sheet, keyframe, shot video, studio image/video.

1. **Report**: on a take (overlay or card menu), **Report issue** opens a text box: "her face changes halfway", "the cup is missing". Optional: click a point or frame to pin it (stored as `{frameMs?, x?, y?}`).
2. **Analyse**: new step `take.analyzeIssue` (vision). Input:
   - the output (image, or about 6 sampled frames for video via the existing ffmpeg frame sampler);
   - the take's `request_json` (prompt, model, refs);
   - the locked sheets of the subjects in it;
   - the film guide's style section;
   - the user's note.
   Output: `{issues[{category, severity, description, fixInstruction, likelyCause: 'prompt'|'reference'|'model_limit'|'random'}], summary}`. Claude turns the note into specific, actionable items. It does **not** pass the raw note on as a prompt.
3. **Confirm**: the user sees the issue list, can edit or untick items, and sees the **credit estimate** (same model and parameters as the source, DL-17 usage). It also says when `likelyCause = 'random'`, where a plain re-roll may be enough and cheaper.
4. **Regenerate**: `take.revise {fromTakeId, issueIds}`. A generalised `take.reviseAfterReject` (renamed `take.revise`, for all card kinds) rewrites only the parts tied to the issues. The original parameters and refs are kept and the capability card limits still apply. It creates a **new take on the same card** with `parent_take_id`, through the normal tracker (credits, retries and pause all unchanged). This is the implementation of `attempt.retry {changes}` / 3.20 "Submit with changes".
5. **Compare → Accept / Keep old**: side-by-side (image) or synced players (video). **Accept** sets `current_take_id`/`selected_take_id` to the new take; the old one stays in history. **Restore** any earlier take at any time. Nothing is deleted.

### 8.4 Proposal: Feature H, lightweight, controlled learning

**Data, in the film's `project.db`, so it stays local and per film:**

- `issue` (new): `id, take_id, card_kind, model_id, subject_ids_json, category, severity, description, fix_instruction, likely_cause, source ('user'|'inspect'|'review'), resolved_by_take_id NULL, lesson_id NULL, created_at`.
- `lesson` (extend): add `category, scope_kind ('film'|'subject'|'look'|'model'|'card_kind'), scope_id, model_id NULL, card_kind NULL, evidence_count, applied_count, regress_count, status (+ 'retired'), created_at, updated_at, last_applied_at`. The text is one imperative sentence of at most 25 words.
- `llm_run.lessons_json`: which lesson ids a run was given (traceability, like `skills_json`).

**Categories** (fixed enum, extendable as data): `character_inconsistency`, `outfit_or_prop_drift`, `missing_object`, `extra_object`, `composition`, `camera_motion`, `anatomy_artifact`, `visual_artifact`, `style_drift`, `text_or_watermark`, `prompt_ambiguity`, `model_limit`.

**Learning criteria (when feedback becomes knowledge):**

| Level | Rule | Effect |
|---|---|---|
| 1. Generation-specific (default) | Every reported issue | Stored as an `issue`; used only for that take's revise. Never reused. |
| 2. Candidate lesson | Same `category` + same scope key (subject/look, or model + card kind) seen on **≥ 2 different takes**, at least one with `likely_cause ≠ 'random'`, **or** the user ticks "Remember this for this film" | `lesson.propose` (exists in the spec, now fed with the grouped issues) writes one rule → `status = proposed` |
| 3. Validated lesson | The user approves it (one click in a small "Suggested lessons" list) | `approved` → eligible for retrieval |
| Retired | `regress_count ≥ 2` (issues of the same category keep appearing on takes that got the lesson), or the user disables it | Not retrieved; kept for history |

Grouping is **deterministic code** (category + scope key), with no LLM. One-time model failures (`likely_cause = 'random'`, single occurrence) never become lessons.

**Duplicate prevention:** before proposing, look up approved or proposed lessons with the same `category + scope`. If one exists, increment `evidence_count` and pass the existing text to `lesson.propose` with the instruction "return the same id if it already covers this, else a merged sentence". At most one lesson per category + scope.

**Selective retrieval (no embeddings):** when a film step or generation runs, the context has a known key set: film, subjects/looks in the shot, model id, card kind. The `lessonsFor(context)` query:
- filters approved lessons whose scope matches that key set;
- ranks them by specificity (look > subject > model + card kind > film), then `evidence_count`, then recency;
- returns at most **5 lessons / ~150 words**.

They go into the run as a short `Lessons for this generation` block inside the film preamble (§6.6), never into film.md or the guide. **Spec change:** drop "approved lessons appended to film.md" (08 §8). film.md keeps a count only.

**Regression guard:**
- every run records `lessons_json`;
- **Revise without lessons** is one toggle on the confirm screen, for an A/B;
- `regress_count` auto-retires a lesson that doesn't help;
- lessons never cross films in V1.

**Cross-film learning** (e.g. "model X tends to add captions") is deferred to a later phase: an opt-in app.db `model_lesson` promoted manually from film lessons. It goes to PLAN.md → Open items.

### 8.5 How this avoids the failure modes

| Risk | Guard |
|---|---|
| Prompt bloat | Hard cap of 5 lessons / ~150 words per call; lessons kept out of film.md and the guide |
| Context pollution | Scope match only; no global rules |
| Overcorrection | Lessons apply to one film and a narrow scope; specific scopes win |
| Token waste | Retrieval in code; Claude sees only matched lessons; vision on sampled frames, not full video |
| Uncontrolled learning | Two-occurrence rule plus user approval; nothing is automatic |
| Regression | Run traceability, the no-lessons toggle, auto-retire on `regress_count` |
| Unchanged workflows | New takes go through the existing `createTakes` + tracker; credits, retries and pause stay untouched; nothing changes for users who never report an issue |

### 8.6 Trade-offs considered

| Option | Why not (V1) |
|---|---|
| Vector DB / embeddings for retrieval | Scopes are known keys; exact matching is cheaper, deterministic and testable |
| Auto-learning every reject | The brief forbids uncontrolled learning; one-off failures are common with these models |
| Inpainting/mask editing of sheets | Not uniform across the manifests; reference-guided regeneration works on every image model we ship |
| A separate "critic" agent | Two steps on the existing LLM runner cover inspect and analyse; the repo rule is one backend, steps not agents |
| Overwriting sheets in place | Breaks reproducibility of finished shots; takes already give versions for free |

### 8.7 Dependencies

- Builds on slice 5 (film preamble, `scope` on steps).
- Builds on PLAN 3.06 (take strip/compare) and 3.20 (overlay, Submit with changes); fold them in if they haven't been built yet.
- Reuses the frame sampler of `draft.review` (08 §10).

## 9. Slices for F–H

**Phase 0 (review gate, docs only):** spec changes. **No implementation starts until this is reviewed** (per the brief).

| Task | Work | Commit |
|---|---|---|
| 9.0.1 | DL "Editable sheets": relock in use = Replace sheet (amends 04 §7 / Q-2-54); `sheet.inspect`; `sheet.writePrompt` revise mode; companion sheets | `docs(spec): make character sheets revisable` |
| 9.0.2 | DL "Issue-driven revise": `issue` table (02), `take.reportIssue`, `take.analyzeIssue`, `take.revise` (replaces `take.reviseAfterReject`, all card kinds), compare/accept/restore (13), ties to 3.06/3.20 | `docs(spec): add issue reporting and targeted revise` |
| 9.0.3 | DL "Scoped lessons": the `lesson` extension, categories, learning levels, retrieval caps, regression guard; remove lessons from film.md (08 §8); replace PLAN 9.17 | `docs(spec): scope lessons and retrieve them selectively` |
| 9.0.4 | Redesign cards for slices 6–8 | `docs(redesign): add correction and learning cards` |

### Slice 6: editable, versioned character sheets (F)

| Task | Layer | Work | Commit |
|---|---|---|---|
| 6.1 | core | `look.lock` accepts relock while in use with `confirm: true`; returns affected shots; events | `feat(core): replace a locked sheet` |
| 6.2 | core | `sheet.writePrompt` `mode: 'revise' \| 'extend'` (source version as primary ref, delta instructions); `sheet.revise {lookId, fromTakeId, instruction, issueIds?}` → new take with `parent_take_id` | `feat(core): revise a sheet from an instruction` |
| 6.3 | core | Step `sheet.inspect` (vision, schema, guide style section) and command `sheet.inspect` | `feat(core): inspect a sheet with Claude` |
| 6.4 | renderer | Element panel: version strip, Inspect, Revise box, Compare, Use this version, Revert; confirm dialog listing affected shots | `feat(desktop): edit character sheets` |
| 6.5 | tests | Fake backend + fake provider: revise → v02 with parent v01, relock, earlier shots unchanged | `test: cover sheet revision` |

### Slice 7: report issue → targeted regenerate (G)

| Task | Layer | Work | Commit |
|---|---|---|---|
| 7.1 | schema + core | `issue` table + migration; `take.reportIssue {takeId, note, pin?}` | `feat(core): record issues on takes` |
| 7.2 | core | Step `take.analyzeIssue` (vision; frames for video via the sampler) → structured issues stored | `feat(core): analyse reported issues with Claude` |
| 7.3 | core | `take.revise {fromTakeId, issueIds, withLessons}` (the generalised revise step) → new take, same params and refs, `parent_take_id`; cost estimate query; enables `attempt.retry {changes}` | `feat(core): regenerate a take from its issues` |
| 7.4 | core | `card.selectTake` accept/restore (if 3.06 hasn't built it) | `feat(core): accept or restore a take` |
| 7.5 | renderer | Report issue box → issue checklist + credit estimate → Regenerate; Compare (image side-by-side, synced video players); Accept / Keep previous; take strip with restore | `feat(desktop): report and fix issues on outputs` |
| 7.6 | tests | e2e with fakes: report → analyse → revise → compare → accept → restore | `test(e2e): cover issue-driven revise` |

### Slice 8: scoped lessons (H)

| Task | Layer | Work | Commit |
|---|---|---|---|
| 8.1 | core | `lesson` migration (scope, category, counters, retired); `llm_run.lessons_json` | `feat(core): store scoped lessons` |
| 8.2 | core | Promotion rule in code (≥ 2 takes same category + scope, or "Remember this"); `lesson.propose` with dedupe against existing lessons | `feat(core): propose lessons from recurring issues` |
| 8.3 | core | `lessonsFor(context)`: scope match, ranking, cap 5 / ~150 words; added to the film preamble; recorded in `lessons_json` | `feat(core): apply only relevant lessons` |
| 8.4 | core | Regression counters: `applied_count`, `regress_count`, auto-retire; the "without lessons" toggle | `feat(core): retire lessons that do not help` |
| 8.5 | renderer | "Suggested lessons" list (approve / edit / dismiss); a film Lessons panel (enable / disable, evidence, last used); overlay shows the lessons a run used | `feat(desktop): review film lessons` |
| 8.6 | tests | Unit: grouping, dedupe, retrieval scope and caps. Integration: a lesson reaches only matching runs | `test(core): prove lessons stay scoped` |

**Order of all slices:** **B** → 0 → 1 → 3 → 4 → 5 → 9.0 (review gate) → 6 → 7 → 8 → 2. Slices 6 and 7 are useful on their own; 8 builds on the `issue` data from 7. Slice B goes first because B4 blocks every video generation today.

## 10. Slice B: bug fixes (owner screenshots, 2026-12-02)

Each bug was traced to its cause in the code (read only, nothing changed).

| # | Bug (what the owner sees) | Root cause (code) | Fix |
|---|---|---|---|
| B1 | The Scenes node shows a **horizontal scrollbar** under the rows | The virtual list scroller uses `overflow: 'auto'` (`apps/desktop/src/renderer/nodes/ScenesNode.tsx:126`), so any row a few px wider than the node (long title, badge, the row's flex children without `min-width: 0`) adds an x-scrollbar | Scroller: `overflowY: 'auto'`, `overflowX: 'hidden'`. Row title column `min-width: 0` so the title ellipsis (`[0:00–0:12 \| Abandoned City …`) truncates instead of pushing width. A behaviour spec asserts `scrollWidth === clientWidth` with a 120-char scene title. |
| B2 | Footer says **"6 scenes · 0 of 6 all approved"** while all 6 rows show **Approved**; it never changes when you approve | It isn't stale data; it counts something else. `countAllApproved` counts scenes that are approved **and whose shots are all approved** (`ScenesNode.tsx:252-259`); the label (`:190`) comes from the handoff fixture "1 of 64 all approved" (`fixtures/canvas-data.ts:127`). With no shot approved it stays 0, which reads as broken. | Footer counts **scene approval**: `"6 scenes · 6 of 6 approved"` (`approved_at !== null`), updating live from the `scenes` entity events it already subscribes to. Shot progress is already shown per Shots node ("0 of 3 approved") and in the Film node, so it doesn't belong here. Unit tests for `countApproved` (0, partial, all, unapproved after edit). Owner override of the handoff wording; recorded in a DL (step B0). |
| B3 | **Tidy up** zooms out to ~43 % to fit everything; nodes become unreadable and the view lands nowhere in particular | `runArrange` ends with `fitView` (`apps/desktop/src/renderer/canvas/live/arrange.ts:53-64`; RootCanvas `tidy` at `canvas/RootCanvas.tsx:131-138`), which fits all nodes with no zoom floor. DL-74 specifies "Tidy up after Fit to screen". | After arranging: **zoom = max(current zoom, 0.70)**, never below 70 %. **Target:** the selected node (store `ui.selection`; a card or scene maps to its node) is centred; with nothing selected, centre on the **first pipeline node** (Idea if it exists, else Script). Uses `setCenter(x, y, {zoom, duration: 200})` after the arrange result arrives with measured positions. **Fit to screen** is unchanged: it fits all nodes at any zoom. Unit tests on a pure `tidyViewport({selection, nodes, zoom})` function (selected, none, card selected, zoom above/below 70 %). DL amends DL-74. |
| B4 | **Generate** on a video card fails with **"no video model chosen for this shot"**, and there's no UI anywhere to choose one | `card.generate` uses `shot.model_id ?? settings.defaults.videoModel` and throws when both are null (`packages/core/src/commands/card/generate.ts:63-64`). Nothing sets either: `shot.update` accepts only `prompt` and `durationSec` (`packages/schema/src/commands/shot.ts:15-19`); no renderer code writes `defaults.videoModel` (`packages/schema/src/settings.ts:19`); the inspector only **displays** the model (`canvas/InspectorLive.tsx:141`). Shot creation already falls back to "first video manifest" for duration checks (`commands/shot/create.ts:55-59`, Q-1-116), but generate doesn't. | See B4 tasks below: a model picker on the card and inspector, a film default, an app default, and a safe engine fallback limited to **configured** providers. The error becomes actionable ("Choose a video model" button that opens the picker). |
| B5 | **Progress bars** overflow their track everywhere: the fill pokes out left at 0 % and right at 100 %; the indeterminate bar (e.g. "Claude is writing the prompt…" in Generate sheet) slides outside the track | The shared component CSS `.k-progress` has **no `overflow: hidden`** and the indeterminate animation moves the fill from `margin-left: -35%` to `margin-left: 100%` (`docs/kine-system-design-handoff/design/components/bundle.css:63-67`, imported as-is by `apps/desktop/src/renderer/main.tsx:4`). Determinate bars also take a raw width that isn't clamped in every caller. | The handoff `bundle.css` is read-only (source level 0), so the fix goes in **one app-level override stylesheet** imported after it: `.k-progress{overflow:hidden;position:relative}`, and an indeterminate animation using `transform: translateX(-100%) → translateX(285%)` inside the clipped track (so it moves without leaving it). One shared `<Progress value>` component clamps `0–100` and sets `aria-valuenow`. Replace the hand-written `k-progress` markup in all 7 call sites: `home/studio/GenCard.tsx`, `sheets/VariantSection.tsx`, `sheets/GenerateSheetPanel.tsx`, `cards/GenerationCard.tsx`, `shell/UsageMenu.tsx`, `canvas/design/VideoCard.tsx`, `onboarding/StorageStep.tsx` (the last is removed in slice 1). Report the handoff CSS defect to the design owner (a U-item) so `bundle.css` is fixed upstream. |

### B4 in detail: choosing the video model end to end

**Resolution order** (engine, one function `resolveVideoModel(shot)` shared by `card.generate`, `shot.create` and `scene.generateVideos`):
1. the shot's model (`shot.model_id`);
2. the film's default video model (project `settings_json.videoModel`, set in New film → More options or Film settings; ties to slice 4);
3. the app default (`settings.defaults.videoModel`);
4. the **first video manifest of a provider with a working key** (`provider.list`), in catalog order.

If none exists (no video provider configured), the error is `model_unavailable` with "Add a video provider in Settings" and a button.

**UI:**
- **Video card**: a compact model chip under the prompt ("Seedance 2.5 ▾"). It opens a menu listing video models from configured providers only (the same filter as DL-78), with the default marked. Choosing one calls `shot.update {modelId}`.
- **Inspector → Model**: the read-only text becomes the same select, plus the manifest's user-facing params (resolution, aspect ratio, draft/final; duration stays tied to the shot) → `shot.update {settings}`.
- **Shots node header menu**: "Set model for all shots in this scene".
- **Settings → Defaults**: the default video model (and image model for sheets, already chosen per dialog in "Generate sheet").
- **The current error text on the card** ("no video model chosen…") becomes a warning row with **Choose model**. This only shows when step 4 finds nothing.

| Task | Layer | Work | Commit |
|---|---|---|---|
| B4.1 | schema | `shot.update` accepts `modelId` (manifest id, nullable) and `settings` (validated against the manifest's params in core); `shot.updateMany {sceneId, modelId}` | `feat(schema): let shots choose their video model` |
| B4.2 | core | `resolveVideoModel()` with the four steps above (test-first: each level, unconfigured providers skipped, none → `model_unavailable`); used by `card.generate:63`, `shot/create.ts:59`, `scene/generate-videos.ts:47`, `node/retry.ts:36`; `shot.update` validates `modelId` against the catalog and the duration against the new manifest | `fix(core): resolve a video model before generating` |
| B4.3 | renderer | Model chip on `VideoCard`, Inspector select and params, Shots-node "Set model for all", Settings → Defaults video model; the error row with Choose model | `feat(desktop): choose the video model for a shot` |
| B4.4 | tests | e2e with the fake provider: fresh film → Generate with no model set → generates with the fallback model; choosing a model on the card is persisted and used | `test(e2e): generate a video without a preset model` |

### Slice B tasks

| Task | Work | Commit |
|---|---|---|
| B0 | DL amendments: B2 footer wording (handoff override), B3 Tidy-up viewport (amends DL-74), B4 model resolution order and picker (03 `shot.update`, 13 Video card and Inspector), B5 progress override and the upstream U-item | `docs(spec): record canvas and generate fixes` |
| B1 | Scenes list without horizontal scroll | `fix(desktop): stop scenes list scrolling sideways` |
| B2 | Approved count in the Scenes footer | `fix(desktop): count approved scenes in the footer` |
| B3 | Tidy up: 70 % floor, focus the selection or the first node | `fix(desktop): keep tidy up readable and focused` |
| B4.1–B4.4 | Video model selection (above) | (above) |
| B5 | App override for `.k-progress`, shared `Progress` component, replace 7 call sites, behaviour spec checking the fill stays inside the track at 0, 50, 100 and indeterminate | `fix(desktop): keep progress fill inside its track` |

Each fix gets a behaviour spec in `apps/desktop/tests/behavior/` so it can't regress, and `task-gate.sh` stays green per commit.

## 11. Risks and notes

- **Guide size vs prompt budget:** the guide is capped at about 800 words, and film.md has its own cap (08 §8). The preamble is measured in the 5.5 test so token growth is visible.
- **Style drift:** the style is stated in every prompt Claude writes and the guide's "Do not" list is sent each time, but providers can still drift. `draft.review` (DL-10) checks the style section when it's built.
- **Style changes after shots exist:** editing the brief writes a new guide revision. Existing shots keep their prompts, and the UI says regenerating is the way to apply the new style.
- **Writes outside app data** are only to folders returned by main's native dialog; the engine checks that the path is absolute and writable.
- **Windows path depth:** `%LOCALAPPDATA%\Kine\films\…` is about 40 characters deep; slug shortening (`storage/slug.ts`) covers the 200-char rule.
- **Partial rename:** with D6, code says `project` and users see "film". The glossary entry and one DL keep reviewers from flagging it as drift.
- **Still to decide:** more features you plan to add; whether a Film type should also suggest default models or durations (this belongs with the manifests); and a Kids/Explainer type.
