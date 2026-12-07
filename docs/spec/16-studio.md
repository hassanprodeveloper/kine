# 16 — Studio: standalone image & video generation (Home)

Status: Draft · 2026-11-28 · Owner request 2026-11-28 · Decisions DL-40…DL-46, amended by DL-57 ([README](README.md#decision-log-answers-to-prd-review-2026-11-27)) · Aligned 2026-11-29 with the approved Home design, variant **A** (`docs/kine-system-design-handoff/design/docs/home-generation.md`; `design/reference/home-a-history.html`, `home-a-empty.html`, `home-spec.html`; IDs H1–H17 in `design/docs/behavior-and-motion.md`) · Built in redesign slice **S5**, after the canvas rework and the remaining canvas features, with the real backend (adapters, capability metadata, lifecycle, history) (DL-57, [redesign plan](../redesign/PLAN.final.md)); this supersedes "after Phase 2, unit H" (DL-46) and "UI against fixtures only until unit H's backend exists" (DL-48)

Where this file says **Unspecified (owner): <id>**, the design does not decide the point; `<id>` is the owner question in [redesign plan §8.1](../redesign/PLAN.final.md#81-unspecified-owner-decision-needed) ("§8.1 Home row" = its unnumbered Home row). Nothing Unspecified is built; the plan's safe default applies.

The Home screen becomes a **Studio**: a composer that generates one image or one video with any usable model, outside any project, and a live history of every generation. Home is not a project: results are saved in History on this computer (H17). Projects move to the sidebar.

## 1. Scope

| In | Out (V1 of the feature) |
|---|---|
| Image and video generation from a prompt (+ optional image, video and audio references, DL-57) | Audio generation (no audio models in V1; the type selector gains "Audio" when one exists) |
| Refine with Claude (optional, H8; default Unspecified (owner): Q6) | Sending a studio result into a project (not selected; parked ST-1) |
| One option chip per model option, from the manifest | Batch/queue of different prompts in one submit |
| Live status per generation, history with a type filter and a separate Favorites toggle (H12) | Folders/albums/tags; search (parked ST-2) |
| Retry on Failed and Unknown cards (H13, H14) | Sharing / publishing |
| Re-run, edit & resubmit, download/export, reveal, delete, finalize: Unspecified (owner): Q9 (card menu and card click are not designed) | |

## 2. Decisions

| ID | Decision |
|---|---|
| DL-40 | Home = Studio. The Home screen no longer lists projects; projects are listed (and managed) only in the sidebar. |
| DL-41 | Studio generations live in a built-in **Studio library**: a workspace with the same schema, engine and folder conventions as a project, never shown as a project. |
| DL-42 | Submit runs Claude refinement automatically when **Refine with Claude** is on; no review step. If the LLM backend is unavailable or fails, the raw prompt is sent and the generation says so. Name amended by DL-57. Default state and memory: Unspecified (owner): Q6 (until answered, DL-42's "default on, remembered" applies). |
| DL-43 | The composer accepts image, video and audio references (DL-57), offered only in the roles and counts the selected model's manifest allows. Studio images as inputs ("Use as input"): Unspecified (owner): §8.1 Home row. |
| DL-44 | Each option the selected model declares is one chip; options it lacks are never shown; advanced options sit under "More". Only usable models are listed (provider key valid and model visible per DL-36). |
| DL-45 | History has a type filter (All, Images, Videos) and a separate Favorites toggle that combines with it (DL-57, H12). Favorites mark a single output (take). |
| DL-46 | Amended by DL-57: Home generation is built in redesign slice S5, after the canvas rework and the remaining canvas features. |
| DL-57 | Home generation follows `home-generation.md` and the `home-a-*` screens (variant A): "Refine with Claude"; image, video and audio references; a type filter plus a separate Favorites toggle. |

## 3. Screens

```mermaid
flowchart LR
  subgraph Frame[App frame — 13 §14]
    SB[Sidebar<br/>Home · Projects list · Settings] --- TOP[Top bar]
    TOP --- MAIN[Main: Studio]
    MAIN --- SBAR[Status bar]
  end
  MAIN --> PB[Composer: references, prompt, type/model/option chips]
  MAIN --> HIST[History: filters + live cards]
  HIST -.-> OV[Detail overlay, studio mode: Unspecified Q9]
  SB --> PRJ[Project root canvas]
```

### 3.1 Sidebar (replaces the Home project grid)

| Element | Behavior |
|---|---|
| Home | First nav row; opens the Studio. Selected by default at launch |
| Projects section | Header "Projects" with **Import project** and **New project** icon buttons (`aria-label`s as in `home-a-history.html`). One row per project (`app.db.projects`, `kind = 'project'` only), sorted by `last_opened_at`; shows name, paused badge, missing badge |
| Project row actions | Click: open (focus its window if already open). Context menu: Rename, Export film folder…, Move to trash, Locate… (missing film only); Import film in the Films header (`project.import`, `project.locate`, V16-T10, DL-96). Same commands as the old Home (`project.*`, 13 §3); no Duplicate (DL-11) |
| Progress | Film icon, project name and its progress as a percentage, or "Done" when complete (`home-a-history.html`; value from `progress_json`) |
| Settings | Last nav row |

The Studio library is never listed here.

### 3.2 Studio — prompt box

The composer (A: hero above history) shows the heading "What do you want to generate?" and "One image or video, no project needed. Use a project when you want a whole film." (`home-a-history.html`). The composer bar and model menu follow `home-spec.html`.

| Control | Behavior | Source |
|---|---|---|
| Prompt | Multi-line, `--text-sm`, grows to 8 lines then scrolls; placeholder "Describe what to generate". **Prompt and references stay in the composer for the next run** (H7) | `home-a-history.html` |
| Type | Segmented **Image · Video**; the model list is filtered to that type. If the selected model is not of that type, the first configured model of the new type is selected (H1, assumption A-1) | manifest `modality` |
| Model | Menu of **usable** models for the type: only providers with a saved key (provider key `valid`), model visible (DL-36), not deprecated (DL-02); grouped by provider; a model turned off on the Providers page (`models.disabled`, PV2) is not listed; selected item checked; each row shows display name + one-line hint in the reference format ("Video · 15 s · 1080p", "Image · up to 4K") with values from the manifest (DL-07), not from home-spec's illustrative values; **Manage providers** is the last row (H3) | `catalog.models` |
| Option chips | One chip per manifest `params` entry (aspect ratio, duration, resolution, audio, image count, size, seed), label = current value (`16:9`, `10 s`, `720p`, `Audio on`). Enum → menu; bool → toggle; int range → menu with presets + custom input. A **More options** chip (`aria-label="More options"`) exists; its menu contents: Unspecified (owner): §8.1 Home row. Rules DSL disables or hides chips and shows the rule message as the chip tooltip. Changing the model replaces the chips with that model's options; a value the new model does not support falls back to its default and a toast reports it as the option and its new value, in option-label words only (H2, G3, A-11) | 05 §4 manifest, DL-07, DL-44 |
| Draft | Not drawn on the composer (the reference lists Seedance options as aspect, duration, resolution 480p/720p/1080p, audio, seed). Draft as a resolution choice or a chip: Unspecified (owner): Q4 | 04 §4 |
| Image count | Image models show the manifest's image-count option (reference: "Images 1 to 4"); n outputs = n history items (DL-16). No variants chip for video | manifest |
| References | Horizontal, sideways-scrolling strip above the prompt: tiles for **image**, **video** (poster with play icon) and **audio** (waveform), each with a tag and a remove (x) button, plus an **Add** tile (host file picker opened by the engine when `studio.attach` has no `path`; the file is copied into the library); drag-drop onto the strip also adds, the preload resolving each dropped file's path (H4, A-56). Roles and limits come from the selected model's manifest (`capabilities.refs`, `frames`). Counter with the model's limits, e.g. "4 of 9 images · 1 of 3 videos · 1 of 3 audio"; adding beyond a limit is blocked with the counter in `warning-text` (H4). Tag menu: **First frame**, **Last frame**, **Reference**, **Remove**; First and Last appear only when the model supports them and each is used once (choosing it again moves the tag); never shown in Image mode (H5). Remove (x) removes the tile immediately (H6). No paperclip (no SCREEN-MAP key). **Use as input** from a studio image: Unspecified (owner): §8.1 Home row. Mutually exclusive modes follow the manifest rules (e.g. Seedance frame vs omni-reference, SE-1) | DL-43, DL-57, 05 §7 |
| Refine with Claude | Optional; icon button `aria-label="Refine prompt with Claude"` (no pressed state drawn). A Skills picker beside it (SK1, DL-68) saves the step's skills in the app setting `skills.selection.studio.refinePrompt`. When on, the history card starts in Refining prompt (H8). Default state and memory: Unspecified (owner): Q6 (until answered, DL-42 applies: on, remembered). Disabled with tooltip when no LLM backend is usable (`llm.status`); generation then sends the raw prompt | DL-42, DL-57 |
| Send | Button (`aria-label="Generate video"` in Video mode). Send key: Unspecified (owner): Q9; until answered, send by button only. Creates the history card immediately, then submits (H7). Disabled while the prompt is empty, no model is usable, or a pre-flight rule blocks. Inline pre-flight messages under the box (05 §9 rules that apply without a shot: prompt length after formatting, refs counts/roles, duration/resolution validity, mode exclusivity) | `studio.preflight` |
| Result shape | `catalog.models` returns `{ models, availability, optionSpecs }`; `optionSpecs[modelId]` lists the model's basic, editable `params` (not `fixed`, `hidden` or `advanced`) as `{ key, type, label, default, options?, min?, max?, step? }`. The renderer shows one chip per spec and applies the H2 fallback with `default` | `option-specs.ts` |
| Memory | Last type, model per type and options per model persist in `app.db.settings` (`studio.lastUsed`); the Refine toggle's memory follows Q6 | — |
| No usable model | The model chip shows "No model"; clicking it opens Manage providers (H1) | — |

### 3.3 Studio — history

| Element | Behavior |
|---|---|
| Header | Title "History" and the count line "<n> generations · saved on this computer" ("<n> favorites · saved on this computer" with Favorites on); type filter **All · Images · Videos** plus a separate **Favorites** toggle that combines with it; default All types, favorites off; the count reflects the filtered set (H12, `home-spec.html`) |
| Grid | Virtualized responsive grid, newest first, cursor-paged (`studio.history`). One card per **output** (take); a ×2 submission shows two cards with the same submission marker |
| Card (image/video) | Poster with **status badge** (§5); favorite star on **ready cards only** (toggles, `aria-pressed` reflects it, the filled star uses `warning`, H11); duration or "Image" label; prompt (2 lines); "model · option" (e.g. "Seedance 2.5 · 10 s"); relative time ("Just now", "1 min ago"). Ready video cards play a muted proxy on hover (`useHoverPlayer`, shared player pool), ≤4 players, leaving stops it (H10, 13 §9). The card updates in place; it does not move or re-mount (H8) |
| Card menu | Not drawn. Card context menu (Re-run, Edit & resubmit, Download, Reveal, Delete): Unspecified (owner): Q9; not built until decided |
| Click | Click or double-click on a card: Unspecified (owner): Q9; click does nothing new until decided |
| Empty | No history: "Nothing generated yet" / "Generate a single image or video without a project. Results are saved here.", three steps ("Pick a type and model", "Add references and a prompt", "Watch it in History") and "Making a full film?" with **New project**; it replaces the grid, and the first submit swaps it for the grid (H16, `home-a-empty.html`). Per-filter empty states: Unspecified (owner): §8.1 Home row |
| New item | Appears at the top **at submit time** (node-first), before refinement or provider submit (H7) |

### 3.4 Detail overlay — studio mode

**Unspecified (owner): Q9.** No reference screen draws a studio overlay, and card click is not designed. The table below is the pre-design plan, held (not built) until the owner decides.

Reuses 13 §6 with these differences:

| Area | Studio mode |
|---|---|
| Main | Same viewer (zoom/pan, scrub/frame-step/loop, proxy ⇄ original); ←/→ moves through the current filtered history |
| Right panel | User prompt · refined prompt (or "Sent without refinement: <reason>") · model, provider, every option value · references with roles · live status timeline (§5, each transition with time) · timing · provider-reported usage (DL-17) · provider job ID · file location · errors |
| Actions | ☆ Favorite · Re-run · Edit & resubmit · **Finalize** (native-draft drafts; DL-04 rules incl. expiry) · Download · Reveal · Delete · Use as input (images) · Copy prompt |
| Failed | **Retry as is** / **Submit with changes** (09 retry UX) |
| Not shown | Project-only actions (select as take, approve/reject, chain, use last frame as next start) |

## 4. Data (Studio library, DL-41)

| Item | Decision |
|---|---|
| Location | `<projectsRoot>/_studio/` (fixed name, created at first launch after onboarding; the fixed films root, DL-95). Same layout rules as 10: atomic writes, sidecar JSON per output, proxies, posters |
| Database | `_studio/project.db`, created and migrated with the **same** project migrations as any project (02 §7) |
| Registry | `app.db.projects` gains `kind TEXT NOT NULL DEFAULT 'project'` (`'project' \| 'studio'`); exactly one `studio` row. Sidebar and project commands filter `kind = 'project'` |
| Lifecycle | The engine opens the library at startup and keeps it open (independent of project windows); lock file per 10 like any project |
| Node | One fixed node `type = 'studio'`, `canvas = 'studio'`, `idem_key = 'studio'` holds every studio card (node-first rule unchanged) |
| Card | `card.kind` adds `'studio'`; `look_id`/`shot_id` stay null |
| `studio_submission` (new table) | `id` PK, `card_id` FK UNIQUE, `modality` (`image`\|`video`), `model_id`, `user_prompt`, `refine` (bool), `refine_state` (`pending`\|`running`\|`done`\|`skipped`\|`failed`), `refine_note` NULL (reason when skipped/failed), `refined_prompt` NULL, `llm_run_id` NULL, `options_json` (validated against the model manifest), `attachments_json` (references: `[{assetId, kind: 'image'\|'video'\|'audio', role}]`), `created_at`, `deleted_at` NULL |
| Take | One take per output (variants, DL-16). `take.request_json` = full snapshot as today (final prompt sent, options, refs). New column `favorite INTEGER NOT NULL DEFAULT 0` (used by studio; harmless in projects) |
| Assets | References: role `import` copied under `_studio/inputs/`; outputs role `take` |
| Folder naming | `_studio/generations/<YYYY-MM>/<submissionId8>_<model-slug>/T01_<draft\|final\|standard>_<res>.<ext>` + sidecar; folders named once (10 §3) |
| Indexes | `take(card_id)` exists; add `studio_submission(created_at DESC)`, `studio_submission(modality, created_at DESC)`, partial `take(favorite) WHERE favorite = 1` |
| Media | `app-media://p/<studioLibraryId>/<assetId>` — unchanged protocol (03 §7) |
| Storage tool | Studio library shown as its own entry ("Studio") with the same cleanup actions; delete never touches favorites unless chosen explicitly |

## 5. Status: what the card shows

The card status = studio phase + attempt state (04 §3). Card copy is exactly as drawn in `home-spec.html` (H8, H13–H15) (card-states region of the screen). Cancelled and Lost have no card design and keep their engine states (the table below).

Display order (H8): Refining prompt (only when Refine with Claude is on), then Submitting, Waiting, Generating (elapsed time), Downloading (percent), Ready; exits Failed, Paused, Unknown. The engine order below (waiting for a limiter slot before submitting, 04 §3) differs from the H8 list; flagged for the owner to confirm the display order (A2 §3 row 5).

```mermaid
stateDiagram-v2
  [*] --> refining: submit (refine on)
  [*] --> waiting: submit (refine off)
  refining --> waiting: prompt ready / refinement skipped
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
| `refining` | Refining prompt | "Claude is rewriting your prompt" |
| `waiting` | Waiting | "Waiting for a free slot" |
| `submitting` | Submitting | "Sending to provider" |
| `generating` | Generating | elapsed from `submitted_at` ("0:42") |
| `downloading` | Downloading | percent ("64%"), volatile `download.progress` |
| `ready` | Ready (badge hidden on hover) | duration ("10 s") or "Image" |
| `paused` | Paused | "Offline. Resumes when you reconnect." Offline is a pause, not an error; resumes automatically when back online (H15) |
| `unknown` | Unknown | "Submit not confirmed. Check status before retrying." + **Retry**; Retry first checks status, never resubmits blindly (H14, 07 §unknown-submits) |
| `failed` | Failed | red border, one-line reason (e.g. "Content filter rejected the prompt."), **Retry**; content-filter failures are never auto-retried (H13) |
| `cancelled` / `lost` | Not drawn | Unspecified (owner): §8.1 Home row; engine states kept, no card design |

| Rule | Detail |
|---|---|
| Provider status passthrough | On the card: not drawn, Unspecified (owner): §8.1 Home row (the card shows "Generating" + elapsed only). Engine: `attempt.updated` gains `providerStatus` (the provider's status string only, e.g. `queued`, `running`, `processing`, `submitted`; never URLs or raw bodies — 03 §2 rule kept). Emitted when the string changes |
| Refinement status | `studio.updated` carries `refineState`, `refineNote` |
| Every transition | Persisted with its timestamp (attempt row + event log), so the overlay timeline replays after restart |
| Restart | A refinement interrupted by quit, crash or connection loss is never re-run automatically (LLM calls are not auto-retried, 09); the submission proceeds with the raw prompt and the note "Refinement interrupted" |

## 6. Submit flow

```mermaid
sequenceDiagram
  participant R as Renderer
  participant E as Engine
  participant L as LLM backend (claude-cli)
  participant P as Provider
  R->>E: studio.generate {cmdId, modality, modelId, prompt, options, references, refine}
  E->>E: validate (manifest + preflight); tx: submission + card + n takes + attempts(waiting), refine_state
  E-->>R: result {submissionId, takeIds}; frame: studio.updated, take.upserted
  Note over R: prompt and references stay (H7); cards appear at top
  alt refine on and backend usable
    E->>L: step studio.refinePrompt
    L-->>E: {prompt, negativePrompt?}
    E->>E: tx: refined_prompt, refine_state=done, request snapshot
  else off / unusable / failed
    E->>E: refine_state=skipped|failed + note; raw prompt formatted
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
| Node-first | Submission, card, takes and attempts are committed before refinement or any provider call (04 §2) |
| Formatting | Final text sent = refined (or raw) prompt passed through the model adapter's formatter for syntax/limits (05 §6); references mapped to provider roles by the adapter (05 §7) |
| Limits | Studio jobs share the provider limiter with project jobs (07 §5: limits are per account). Scheduling order across studio and projects = creation time |
| Offline / errors | Unchanged: 09 taxonomy, pause/resume, unknown-submit reconcile, auto-retry ≤3 for transient only |
| Retry | On Failed and Unknown cards (H13, H14); Unknown checks status first and never resubmits blindly |
| Re-run, Edit & resubmit, Delete, Finalize | Unspecified (owner): Q9 (card menu and overlay not designed); the four rows below are the pre-design plan, held |
| Re-run | New submission with the same `options_json`, references and **user** prompt; refinement runs again if it was on |
| Edit & resubmit | Fills the prompt, type, model, chips, references and Refine toggle from the item; nothing is submitted until Send |
| Delete | Soft-deletes submission/take; files → OS trash (`shell.trashItem`); a running job is cancelled where the provider allows (04 §3) or its result is discarded |
| Finalize | Native-draft only; creates a `final` take on the same card (04 §4) and a new history item |

## 7. Claude refinement step `studio.refinePrompt` (Refine with Claude)

Backend-agnostic step (08 §7) run by the default LLM backend (V1 `claude-cli`).

| Field | Value |
|---|---|
| Requires | `vision: optional` (if the backend has vision, reference images are passed as project-relative paths for Read; else their roles are described in text) |
| Input | user prompt, modality, model **capability card** (08 §9: prompt max/recommended chars, ref syntax, durations, ratios, frames, audio, negative mode), option values, reference kinds and roles |
| Output schema | `{ prompt: string, negativePrompt?: string, charCount: number, notes?: string }` |
| Instructions | Keep the user's intent and every concrete detail; add cinematographic precision (subject, action, camera, lens, lighting, mood) suited to the modality; respect `prompt.maxChars`; use the model's reference syntax for references; invent no characters, brands or text the user did not ask for |
| Tools / turns / effort | `Read,Glob,Grep` when vision is used, else none · max turns 3 · effort `medium` |
| Timeout | 60 s; on timeout → raw prompt, note "Refinement timed out" |
| Validation | zod; retry once on invalid output (08 §5); still invalid → raw prompt, note |
| Context | No film context (no project). The skills saved in `skills.selection.studio.refinePrompt` (Home picker, 11 §5, DL-68) are passed as `LlmRequest.skills` |
| Concurrency | Shares the LLM queue (2 processes, 08 §6) |

## 8. API additions (03)

| Kind | Name | Payload / result |
|---|---|---|
| command | `studio.generate` | `{modality, modelId, prompt, options, references[{assetId, role}], refine}` → `{submissionId, takeIds[]}` (output count from the image-count option) |
| command | `studio.preflight` (not built, PLAN Open item, A-V17-1) | same input → `{issues[]}` (no side effects; used live by the box) |
| command | `studio.attach` | `{source: 'file', path?}` → `{assetId, kind: 'image'\|'video'\|'audio', width?, height?, durationMs?}` or `null` (copies into `_studio/inputs/`; no `path`: the engine opens the host file dialog, `null` when cancelled, A-56); `source: 'take'` (Use as input): Unspecified (owner): §8.1 Home row |
| command | `studio.favorite` | `{takeId, favorite: boolean}` |
| command | `studio.retry` | `{takeId}`: Retry on Failed / Unknown cards (Unknown checks status first, H14) |
| command | `studio.rerun` · `studio.delete` · `studio.download` | Unspecified (owner): Q9 (card menu); not added until decided |
| existing | `take.finalize`, `attempt.retry`, `attempt.confirmUnknown`, `media.reveal` (`card.cancel` is not built, PLAN Open item, A-V17-2) | reused unchanged for studio items |
| query | `studio.history` | `{type: 'all' \| 'image' \| 'video', favorites: boolean, cursor?, limit≤60}` → `{items[{takeId, submissionId, modality, modelId, status, providerStatus, favorite, posterAssetId, outputAssetId, promptHead, createdAt}], nextCursor, total}` (`total` = filtered count, H12) |
| query | `studio.item` | Overlay detail, held: Unspecified (owner): Q9. `{takeId}` → full detail (user/refined prompt, options, references, status timeline, usage, job id, file path for display) |
| query | `studio.library` | `{}` → `{projectId}` (app stream): the library's project id; the engine opens `_studio` at start (idempotent). Home sends every `studio.*` call and the studio take's Report issue on `project:<projectId>` (PL-73) |
| query | ~~`studio.models`~~ (struck, A-V17-1: Home uses `catalog.models`) | `{modality}` → usable models (DL-44; saved-key providers only, grouped by provider) with their chip specs and defaults resolved from the manifest |
| event | `studio.updated` | submission fields: `refineState`, `refineNote`, `refinedPrompt` (on done), `deletedAt` |
| event | `take.upserted` | adds `favorite` |
| event | `attempt.updated` | adds `providerStatus` |

Stream: the Studio library has its own `project:<studioLibraryId>` stream; the Home renderer subscribes to it at startup.

## 9. Onboarding & navigation changes

| Where | Change |
|---|---|
| Wizard step 5 (13 §2) | "Open Kine" lands on **Home (Studio)**; no project is created (DL-58, DL-63) |
| Launch | Opens Home (Studio) in the main window; projects open in their own windows (01 §1) |
| Screen map (13 §1) | `Home[Home: projects]` → `Home[Home: Studio]`; project management via sidebar |

## 10. Performance budgets (added to 13 §10)

| Budget | Target |
|---|---|
| History with 10,000 items | Scroll at 60 fps; first page < 200 ms |
| Status update | Re-renders only that card (selector per `takeId`) |
| Send → card visible | < 100 ms (node-first; before refinement) |
| Prompt box typing | < 16 ms input latency; `studio.preflight` debounced 250 ms |

## 11. Tests (14)

| Level | What |
|---|---|
| Unit (core) | submission state machine incl. refinement fallback paths; history paging/filter queries; favorites; chip spec resolution from manifests; registry `kind` filtering |
| Contract | `studio.refinePrompt` against the fake backend (ok, invalid→ok, timeout, signed out); provider status passthrough for each provider fixture |
| e2e | Fake provider + fake claude: send video with Refine on → card shows Refining prompt → Submitting → Waiting → Generating → Downloading → Ready; prompt and references stay after send (H7); Refine off; Claude signed out → raw prompt sent and the card says so; references and roles; type filter + Favorites toggle; restart mid-generation resumes; sidebar projects list and Home without project grid. Re-run, edit & resubmit, delete and finalize wait for Q9 |
| Perf | Seeded studio library with 10,000 items (14 §8 generator extension) |

## Open items

| # | Item |
|---|---|
| ST-1 | "Send to a project" (copy a studio result into a project as reference/sheet/take) — not chosen for V1 of the feature. |
| ST-2 | Search, tags, albums in history. |
| ST-3 | ~~Skills for `studio.refinePrompt`~~ Closed by DL-68: the Home Refine picker chooses them (S6-T29). |
| ST-4 | Audio generation type when an audio model exists. |
| ST-5 | Whether a studio item can be "promoted" into a new project as its starting material. |
