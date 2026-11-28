# 16 — Studio: standalone image & video generation (Home)

Status: Draft · 2026-11-28 · Owner request 2026-11-28 · Decisions DL-40…DL-46 ([README](README.md#decision-log-answers-to-prd-review-2026-11-27)) · Built in **Phase 3**, after Phase 2 (unit **H**, [PLAN](PLAN.md#phase-3--studio-unit-h))

The Home screen becomes a **Studio**: a prompt box that generates single images or videos with any usable model, outside any project, and a live history of every generation. Projects move to the sidebar.

## 1. Scope

| In | Out (V1 of the feature) |
|---|---|
| Image and video generation from a prompt (+ optional image attachments) | Audio generation (no audio models in V1; the type selector gains "Audio" when one exists) |
| Claude prompt enhancement (toggle, default on) | Sending a studio result into a project (not selected; parked ST-1) |
| One option chip per model option, from the manifest | Batch/queue of different prompts in one submit |
| Live status per generation, history with filters and favorites | Folders/albums/tags; search (parked ST-2) |
| Re-run, edit & resubmit, download/export, reveal, delete, finalize (native draft) | Sharing / publishing |

## 2. Decisions

| ID | Decision |
|---|---|
| DL-40 | Home = Studio. The Home screen no longer lists projects; projects are listed (and managed) only in the sidebar. |
| DL-41 | Studio generations live in a built-in **Studio library**: a workspace with the same schema, engine and folder conventions as a project, never shown as a project. |
| DL-42 | Submit runs Claude enhancement automatically when the "Enhance with Claude" toggle is on (default on); no review step. If the LLM backend is unavailable or fails, the raw prompt is sent and the generation says so. |
| DL-43 | The prompt box accepts image attachments, offered only in the roles and counts the selected model's manifest allows. |
| DL-44 | Each option the selected model declares is one chip; options it lacks are never shown; advanced options sit under "More". Only usable models are listed (provider key valid and model visible per DL-36). |
| DL-45 | History filters: All · Images · Videos · Favorites. Favorites mark a single output (take). |
| DL-46 | Studio is built after Phase 2 as unit H (Phase 3). |

## 3. Screens

```mermaid
flowchart LR
  subgraph Frame[App frame — 13 §14]
    SB[Sidebar<br/>Home · Projects list · Settings] --- TOP[Top bar]
    TOP --- MAIN[Main: Studio]
    MAIN --- SBAR[Status bar]
  end
  MAIN --> PB[Prompt box + type/model/option chips]
  MAIN --> HIST[History: filters + live cards]
  HIST --> OV[Detail overlay, studio mode]
  SB --> PRJ[Project root canvas]
```

### 3.1 Sidebar (replaces the Home project grid)

| Element | Behavior |
|---|---|
| Home | First nav row; opens the Studio. Selected by default at launch |
| Projects section | Header "PROJECTS" with **New project** (+) and **Import folder** icons. One row per project (`app.db.projects`, `kind = 'project'` only), sorted by `last_opened_at`; shows name, paused badge, missing badge |
| Project row actions | Click: open (focus its window if already open). Context menu: Rename, Export folder, Move to trash, Locate… (missing). Same commands as the old Home (`project.*`, 13 §3); no Duplicate (DL-11) |
| Progress | Approved/total shown as a small muted counter on the row (from `progress_json`) |
| Settings | Last nav row |

The Studio library is never listed here.

### 3.2 Studio — prompt box

| Control | Behavior | Source |
|---|---|---|
| Prompt | Multi-line, `--text-sm`, grows to 8 lines then scrolls; placeholder "Describe an image or video…". **Cleared on submit and never re-filled automatically**; only an explicit "Edit & resubmit" on a card fills it | — |
| Type | Segmented **Image · Video** | manifest `modality` |
| Model | Dropdown of **usable** models for the type: provider key `valid`, model visible (DL-36), not deprecated (DL-02); grouped by provider; shows display name + one-line capability hint (e.g. "4–30 s · up to 4K · draft") | `catalog.models` |
| Option chips | One chip per manifest `params` entry, label = current value (`16:9 ▾`, `720p ▾`, `5 s ▾`, `Draft`, `Audio on`, `×2`). Enum → menu; bool → toggle; int range → menu with presets + custom input. Params marked `advanced` go under **More ▾**. Rules DSL disables or hides chips and shows the rule message as the chip tooltip. Switching model drops chips the new model lacks and re-validates the rest | 05 §4 manifest, DL-07, DL-44 |
| Draft | Shown as a chip only for `draft.kind = 'native'` models (DL-04); on → the generation is a draft, Finalize later from the overlay | 04 §4 |
| Variants | `×n` chip when `variants.max > 1`; n outputs = n history items (DL-16) | manifest |
| Attach | Paperclip button, shown when the model accepts images. Each attachment gets a role chip limited to the model's roles (`first_frame`, `last_frame`, `reference_image`) and counts (`refs.images`, frames). Sources: file picker (copied into the library), drag-drop, or **Use as input** from a studio image. Mutually exclusive modes follow the manifest rules (e.g. Seedance frame vs omni-reference, SE-1) | DL-43, 05 §7 |
| Enhance with Claude | Toggle, default **on**, remembered. Disabled with tooltip when no LLM backend is usable (`llm.status`); generation then sends the raw prompt | DL-42 |
| Submit | Button + ⌘/Ctrl+Enter. Disabled while the prompt is empty, no model is usable, or a pre-flight rule blocks. Inline pre-flight messages under the box (05 §9 rules that apply without a shot: prompt length after formatting, refs counts/roles, duration/resolution validity, mode exclusivity) | `studio.preflight` |
| Memory | Last type, model per type, options per model and enhance toggle persist in `app.db.settings` (`studio.lastUsed`) | — |
| No usable model | Empty state in place of the controls: "Add a provider key to start generating" → Settings → Providers | — |

### 3.3 Studio — history

| Element | Behavior |
|---|---|
| Header | Title "History", segmented filter **All · Images · Videos · Favorites** (DL-45), count |
| Grid | Virtualized responsive grid, newest first, cursor-paged (`studio.history`). One card per **output** (take); a ×2 submission shows two cards with the same submission marker |
| Card (image/video) | Thumbnail (image) or poster (video; plays muted proxy on hover, ≤4 players — 13 §9); **status badge** with live label + elapsed (§5); model chip; first line of the user's prompt; ☆ favorite; ⋯ menu |
| Card menu | Re-run (same settings, new submission) · Edit & resubmit (fills the prompt box, type, model, chips, attachments from this item) · Download (save a copy) · Reveal in Finder/Explorer · Delete |
| Click | Opens the detail overlay in studio mode (§3.4) |
| Empty | Empty state per filter ("No favorites yet") |
| New item | Appears at the top **at submit time** (node-first), before enhancement or provider submit |

### 3.4 Detail overlay — studio mode

Reuses 13 §6 with these differences:

| Area | Studio mode |
|---|---|
| Main | Same viewer (zoom/pan, scrub/frame-step/loop, proxy ⇄ original); ←/→ moves through the current filtered history |
| Right panel | User prompt · enhanced prompt (or "Sent without enhancement: <reason>") · model, provider, every option value · attachments with roles · live status timeline (§5, each transition with time) · timing · provider-reported usage (DL-17) · provider job ID · file location · errors |
| Actions | ☆ Favorite · Re-run · Edit & resubmit · **Finalize** (native-draft drafts; DL-04 rules incl. expiry) · Download · Reveal · Delete · Use as input (images) · Copy prompt |
| Failed | **Retry as is** / **Submit with changes** (09 retry UX) |
| Not shown | Project-only actions (select as take, approve/reject, chain, use last frame as next start) |

## 4. Data (Studio library, DL-41)

| Item | Decision |
|---|---|
| Location | `<projectsRoot>/_studio/` (fixed name, created at first launch after onboarding; storage step's folder applies). Same layout rules as 10: atomic writes, sidecar JSON per output, proxies, posters |
| Database | `_studio/project.db`, created and migrated with the **same** project migrations as any project (02 §7) |
| Registry | `app.db.projects` gains `kind TEXT NOT NULL DEFAULT 'project'` (`'project' \| 'studio'`); exactly one `studio` row. Sidebar and project commands filter `kind = 'project'` |
| Lifecycle | The engine opens the library at startup and keeps it open (independent of project windows); lock file per 10 like any project |
| Node | One fixed node `type = 'studio'`, `canvas = 'studio'`, `idem_key = 'studio'` holds every studio card (node-first rule unchanged) |
| Card | `card.kind` adds `'studio'`; `look_id`/`shot_id` stay null |
| `studio_submission` (new table) | `id` PK, `card_id` FK UNIQUE, `modality` (`image`\|`video`), `model_id`, `user_prompt`, `enhance` (bool), `enhance_state` (`pending`\|`running`\|`done`\|`skipped`\|`failed`), `enhance_note` NULL (reason when skipped/failed), `enhanced_prompt` NULL, `llm_run_id` NULL, `options_json` (validated against the model manifest), `attachments_json` (`[{assetId, role}]`), `created_at`, `deleted_at` NULL |
| Take | One take per output (variants, DL-16). `take.request_json` = full snapshot as today (final prompt sent, options, refs). New column `favorite INTEGER NOT NULL DEFAULT 0` (used by studio; harmless in projects) |
| Assets | Attachments: role `import` copied under `_studio/inputs/`; outputs role `take` |
| Folder naming | `_studio/generations/<YYYY-MM>/<submissionId8>_<model-slug>/T01_<draft\|final\|standard>_<res>.<ext>` + sidecar; folders named once (10 §3) |
| Indexes | `take(card_id)` exists; add `studio_submission(created_at DESC)`, `studio_submission(modality, created_at DESC)`, partial `take(favorite) WHERE favorite = 1` |
| Media | `app-media://p/<studioLibraryId>/<assetId>` — unchanged protocol (03 §7) |
| Storage tool | Studio library shown as its own entry ("Studio") with the same cleanup actions; delete never touches favorites unless chosen explicitly |

## 5. Status: what the card shows

The card status = studio phase + attempt state (04 §3) + the provider's own status string.

```mermaid
stateDiagram-v2
  [*] --> enhancing: submit (enhance on)
  [*] --> waiting: submit (enhance off)
  enhancing --> waiting: prompt ready / enhancement skipped
  waiting --> submitting
  submitting --> generating
  generating --> downloading
  downloading --> ready
  submitting --> failed
  generating --> failed
  waiting --> paused
  submitting --> unknown
  downloading --> lost
```

| Phase / state | Badge label | Detail line |
|---|---|---|
| `enhancing` | Enhancing prompt | "Claude is writing the final prompt" |
| `waiting` | Waiting | "Waiting for a <provider> slot" / "Blocked: offline" |
| `submitting` | Submitting | — |
| `generating` + provider `queued` | Queued at <Provider> | provider status shown verbatim in the overlay timeline |
| `generating` + provider `running`/`processing` | Rendering · 1:12 | elapsed from `submitted_at` |
| `generating` + other provider status | <Provider>: <status> | verbatim string, title-cased |
| `downloading` | Downloading 42% | volatile `download.progress` |
| `ready` | Ready (badge hidden on hover) | — |
| `paused` | Paused · <reason> | 09 reasons |
| `unknown` | Needs check | reconcile UI (07 §unknown-submits) |
| `failed` | Failed · <one-line reason> | Retry |
| `cancelled` / `lost` | Cancelled / Lost | Re-run |

| Rule | Detail |
|---|---|
| Provider status passthrough | `attempt.updated` gains `providerStatus` (the provider's status string only, e.g. `queued`, `running`, `processing`, `submitted`; never URLs or raw bodies — 03 §2 rule kept). Emitted when the string changes |
| Enhancement status | `studio.updated` carries `enhanceState`, `enhanceNote` |
| Every transition | Persisted with its timestamp (attempt row + event log), so the overlay timeline replays after restart |
| Restart | An enhancement interrupted by quit, crash or connection loss is never re-run automatically (LLM calls are not auto-retried, 09); the submission proceeds with the raw prompt and the note "Enhancement interrupted" |

## 6. Submit flow

```mermaid
sequenceDiagram
  participant R as Renderer
  participant E as Engine
  participant L as LLM backend (claude-cli)
  participant P as Provider
  R->>E: studio.generate {cmdId, modality, modelId, prompt, options, attachments, enhance, variants}
  E->>E: validate (manifest + preflight); tx: submission + card + n takes + attempts(waiting), enhance_state
  E-->>R: result {submissionId, takeIds}; frame: studio.updated, take.upserted
  Note over R: prompt box cleared; cards appear at top
  alt enhance on and backend usable
    E->>L: step studio.enhancePrompt
    L-->>E: {prompt, negativePrompt?}
    E->>E: tx: enhanced_prompt, enhance_state=done, request snapshot
  else off / unusable / failed
    E->>E: enhance_state=skipped|failed + note; raw prompt formatted
  end
  E->>E: tracker: limiter slot → submitting (idem key) …
  E->>P: create task / sync call
  loop adaptive poll (07)
    P-->>E: provider status
    E-->>R: attempt.updated {state, providerStatus}
  end
  E->>E: download → proxy/poster → ready
```

| Rule | Detail |
|---|---|
| Node-first | Submission, card, takes and attempts are committed before enhancement or any provider call (04 §2) |
| Formatting | Final text sent = enhanced (or raw) prompt passed through the model adapter's formatter for syntax/limits (05 §6); attachments mapped to provider roles by the adapter (05 §7) |
| Limits | Studio jobs share the provider limiter with project jobs (07 §5: limits are per account). Scheduling order across studio and projects = creation time |
| Offline / errors | Unchanged: 09 taxonomy, pause/resume, unknown-submit reconcile, auto-retry ≤3 for transient only |
| Re-run | New submission with the same `options_json`, attachments and **user** prompt; enhancement runs again if it was on |
| Edit & resubmit | Fills the prompt box, type, model, chips, attachments, enhance toggle from the item; nothing is submitted until Submit |
| Delete | Soft-deletes submission/take; files → OS trash (`shell.trashItem`); a running job is cancelled where the provider allows (04 §3) or its result is discarded |
| Finalize | Native-draft only; creates a `final` take on the same card (04 §4) and a new history item |

## 7. Claude enhancement step `studio.enhancePrompt`

Backend-agnostic step (08 §7) run by the default LLM backend (V1 `claude-cli`).

| Field | Value |
|---|---|
| Requires | `vision: optional` (if the backend has vision, attachment images are passed as project-relative paths for Read; else their roles are described in text) |
| Input | user prompt, modality, model **capability card** (08 §9: prompt max/recommended chars, ref syntax, durations, ratios, frames, audio, negative mode), option values, attachment roles |
| Output schema | `{ prompt: string, negativePrompt?: string, charCount: number, notes?: string }` |
| Instructions | Keep the user's intent and every concrete detail; add cinematographic precision (subject, action, camera, lens, lighting, mood) suited to the modality; respect `prompt.maxChars`; use the model's reference syntax for attachments; invent no characters, brands or text the user did not ask for |
| Tools / turns / effort | `Read,Glob,Grep` when vision is used, else none · max turns 3 · effort `medium` |
| Timeout | 60 s; on timeout → raw prompt, note "Enhancement timed out" |
| Validation | zod; retry once on invalid output (08 §5); still invalid → raw prompt, note |
| Context | No film context (no project). App-scope default skills with `applies-to` `image`/`video` are appended once slice 7 exists (11) — open item ST-3 |
| Concurrency | Shares the LLM queue (2 processes, 08 §6) |

## 8. API additions (03)

| Kind | Name | Payload / result |
|---|---|---|
| command | `studio.generate` | `{modality, modelId, prompt, options, attachments[{assetId, role}], enhance, variants}` → `{submissionId, takeIds[]}` |
| command | `studio.preflight` | same input → `{issues[]}` (no side effects; used live by the box) |
| command | `studio.attach` | `{source: 'file' \| 'take', path? \| takeId?}` → `{assetId, kind, width, height}` (copies into `_studio/inputs/`) |
| command | `studio.favorite` | `{takeId, favorite: boolean}` |
| command | `studio.rerun` | `{takeId}` → `{submissionId, takeIds[]}` |
| command | `studio.delete` | `{takeIds[]}` |
| command | `studio.download` | `{takeId, variant: 'original'}` → save dialog in main, copy file |
| existing | `take.finalize`, `attempt.retry`, `attempt.confirmUnknown`, `media.reveal`, `card.cancel` | reused unchanged for studio items |
| query | `studio.history` | `{filter: 'all' \| 'image' \| 'video' \| 'favorites', cursor?, limit≤60}` → `{items[{takeId, submissionId, modality, modelId, status, providerStatus, favorite, posterAssetId, outputAssetId, promptHead, createdAt}], nextCursor, total}` |
| query | `studio.item` | `{takeId}` → full detail (user/enhanced prompt, options, attachments, status timeline, usage, job id, file path for display) |
| query | `studio.models` | `{modality}` → usable models (DL-44) with their chip specs resolved from the manifest |
| event | `studio.updated` | submission fields: `enhanceState`, `enhanceNote`, `enhancedPrompt` (on done), `deletedAt` |
| event | `take.upserted` | adds `favorite` |
| event | `attempt.updated` | adds `providerStatus` |

Stream: the Studio library has its own `project:<studioLibraryId>` stream; the Home renderer subscribes to it at startup.

## 9. Onboarding & navigation changes

| Where | Change |
|---|---|
| Wizard step 6 (13 §2) | "Done" lands on **Home (Studio)**; secondary action "Create a project" (blank or sample) instead of being forced |
| Launch | Opens Home (Studio) in the main window; projects open in their own windows (01 §1) |
| Screen map (13 §1) | `Home[Home: projects]` → `Home[Home: Studio]`; project management via sidebar |

## 10. Performance budgets (added to 13 §10)

| Budget | Target |
|---|---|
| History with 10,000 items | Scroll at 60 fps; first page < 200 ms |
| Status update | Re-renders only that card (selector per `takeId`) |
| Submit → card visible | < 100 ms (node-first; before enhancement) |
| Prompt box typing | < 16 ms input latency; `studio.preflight` debounced 250 ms |

## 11. Tests (14)

| Level | What |
|---|---|
| Unit (core) | submission state machine incl. enhancement fallback paths; history paging/filter queries; favorites; chip spec resolution from manifests; registry `kind` filtering |
| Contract | `studio.enhancePrompt` against the fake backend (ok, invalid→ok, timeout, signed out); provider status passthrough for each provider fixture |
| e2e | Fake provider + fake claude: submit video with enhancement → card shows Enhancing → Queued at <Provider> → Rendering → Ready; enhance off; Claude signed out → "Sent without enhancement"; attachments roles; filters + favorites; re-run, edit & resubmit (box filled only then), delete; finalize native draft; restart mid-generation resumes and the timeline persists; sidebar projects list and Home without project grid |
| Perf | Seeded studio library with 10,000 items (14 §8 generator extension) |

## Open items

| # | Item |
|---|---|
| ST-1 | "Send to a project" (copy a studio result into a project as reference/sheet/take) — not chosen for V1 of the feature. |
| ST-2 | Search, tags, albums in history. |
| ST-3 | Skills for `studio.enhancePrompt` (which defaults apply; picker on the prompt box). |
| ST-4 | Audio generation type when an audio model exists. |
| ST-5 | Whether a studio item can be "promoted" into a new project as its starting material. |
