# PRD — Kine

> **Product direction update (owner, 2026-12-03):** the canvas is a raw, expert video-making tool for any kind of video, short or long form; built-in skills per video type and an agent that drives the same workflow (Layer 2) come later. The user picks a video type at project creation and sets every input the director uses. Plan: [`docs/film-workflow/`](film-workflow/README.md).

Nov 27, 2026 · @Muhammad Hassan · Status: Draft v0.1

**Kine: script to final cut, with characters that stay the same in every shot.**

Kine is an open-source AI film studio for long-form work (20 minutes to 2 hours), not another clip generator.

## Decisions, risks and open questions

This is an open-source Electron desktop app, built as a portfolio project and not sold. All work runs on the user's machine with their own provider keys and their own Claude Code login. There is no server, no web app and no account with us.

**Decisions (2026-11-27)**

| Area | Decision |
| --- | --- |
| Business model | Free and open source from day one; portfolio project |
| License | MIT; ships an LGPL ffmpeg build with OS hardware encoders for H.264 / H.265 |
| V1 user | Long-form filmmakers and series creators (20 min to 2 hr); defaults are 16:9 and screenplay format |
| Platform | Electron desktop app for macOS and Windows; no server, no web app |
| LLM work | The user's own Claude Code CLI, launched by the app; no MCP server in V1 |
| Providers | Multiple providers through per-model adapters: V1: BytePlus (Seedance, Seedream), Kling, MiniMax, Google Gemini (Nano Banana) and OpenAI (GPT Image), 25 models in total (see V1 models) |
| Voices | V1 uses the video model's native audio, guided by a voice reference per character; ElevenLabs comes later |
| Autonomy | The user approves script, sheets and each scene; a video generates only when the user presses Generate or Generate drafts |
| MOV | Import, preview and export, including ProRes |
| Character verification | Both real actors (BytePlus real-person verification) and AI-generated characters |
| Video editor | v1.1–1.2, built on OpenCut; V1 exports clips plus an EDL / FCPXML timeline |

**Risks**

1. **Claude Code CLI: run it, never read its credentials.** If the user is already signed in, the app uses the CLI with no extra prompt. It checks sign-in by running the CLI, never by opening Claude's credential files or keychain entry. Reading or reusing that token directly breaks Anthropic's terms and risks the user's account. Anthropic's terms also tie running Claude Code inside a product to its Commercial Terms; check this once before public release.
2. **UI speed is the top requirement.** Many generations running in parallel, each sending status updates, must never slow or re-render the canvas. Covered under Architecture → Performance.
3. **Scale.** One hour of film is 240–720 shots and about 700–2,000 generations including re-rolls. Status tracking, storage and the canvas must handle this from day one.
4. **Providers reject jobs beyond their limits instead of queuing them.** Each account has concurrency and rate limits, and requests over the limit return errors. The app needs a light per-provider limiter and retry, not a full job queue.
5. **Real-person verification can't be automated.** The real person completes it themselves through a BytePlus login and QR code. The app starts the request, tracks it and uses the resulting asset.
6. **Disk use.** Every generated asset is downloaded and kept; ProRes MOV is many times larger than MP4. A 2-hour film can need hundreds of GB, so the app needs storage settings and a cleanup tool.
7. **Data honesty.** Nothing reaches us, but prompts and reference images go to the chosen providers and Anthropic. The README and onboarding must say so plainly.

## Problem, users and goals

A 20–30 minute AI film takes 2–3 weeks today, because creators move work by hand between 4–5 tools. We put script to final cut on one canvas, where the creator's job is to approve outputs, not to move files.

**Today's workflow (per the founder's observation of creators)**

1. Generate character sheets one by one in an image tool (Higgsfield, Dreamina).
2. Break the script into scenes by hand, and write prompts in an LLM chat.
3. Generate clips per scene in a video tool (Kling, Seedance), copying prompts and references across.
4. Merge clips into scenes, then scenes into the film, in a separate editor.

**Target users**

| User | Output length | Primary need |
| --- | --- | --- |
| AI filmmaker / series creator (primary) | 30 min – 2 hr | Consistency across hundreds of clips |
| Ad creator (secondary) | 15s – 3 min | Speed, aspect-ratio variants, brand and product consistency |

**Goals**

- One place for every asset: script, characters, locations, voices, keyframes, clips, final cut.
- Every generation is a review-and-approve step; nothing is copy-pasted between tools.
- Consistency comes from locked references attached automatically to every shot.
- Open source and local-first: users bring their own BytePlus key and their own Claude Code login, and film files stay on their machine.
- As many generations in parallel as the user's provider limits allow.

**Success metrics**

| Metric | Target (hypothesis) |
| --- | --- |
| Time from script to rough cut, 20-minute film | ≤ 3 days (from 2–3 weeks) |
| Generations per approved shot | ≤ 3 |
| Shots needing re-roll for character drift | < 20% |
| Users who reach export on their first film | ≥ 40% |

## Onboarding and films

A first-run wizard gets the user from install to a working setup in under 5 minutes: Claude Code CLI ready, at least one provider key saved, and default image and video models chosen. Each step can be re-run later from Settings.

**Onboarding wizard**

1. **Welcome:** what runs locally, and what is sent to model providers and Anthropic. Nothing is sent to us.
2. **Claude Code CLI (auto-detected):**
   - Finds `claude` on the PATH, checks its version, and runs a minimal `claude -p` test.
   - **Already signed in:** shows a green check and moves on, with no extra prompt.
   - **Installed but signed out:** shows guided steps and a button that opens a terminal running `claude`, so the user signs in through Anthropic's own flow. Recheck when done.
   - **Not installed:** shows the install command for the user's OS, with copy and Recheck buttons.
   - The app never opens Claude's credential files or keychain entry; it only runs the CLI.
   - Skippable: without the CLI, LLM steps are off and the user pastes the script and writes prompts by hand.
3. **Providers and keys:**
   - Pick providers (BytePlus, Kling, MiniMax, Google, OpenAI, …), paste each key, then press Test.
   - Saved keys go to the OS keychain through Electron `safeStorage` (Keychain on macOS, DPAPI on Windows).
   - A saved key shows only its last 4 characters. It is never written to film files, logs or crash reports.
4. **Models:**
   - Choose a default image model and video model from the ones the saved keys unlock.
   - Set default aspect ratio, resolution, duration and draft mode.
5. **Storage:** no folder choice (DL-95). Films live in a fixed folder under the app data folder; the Ready step shows its path, the free disk space and a Reveal data folder button.
6. **Done:** create the first film, blank or from a sample script.

Settings shows a setup checklist (CLI, each key, default models) with a pass/fail status and a fix button for each.

**Films**

- Home generates one image or video without a film; films are listed in the sidebar.
- Actions: create, open, rename, move to trash, and import/export a film folder.
- Each film has its own folder, its own canvas and its own default settings, which override the app defaults.

## Canvas flow

Pipeline: **Idea** (optional) → **Script** → **Elements** + **Scenes** → one **Shots** node per scene → **Film** → **Video editor** (planned). The canonical workflow is [`workflow-requirements.md`](kine-system-design-handoff/design/docs/workflow-requirements.md); this document links to it and does not repeat it.

The approved script creates two kinds of node at the same time: the scene list, and one Elements node with a card for every character, prop and location (DL-70). Locked sheet variants and voices are attached automatically to every shot, so the creator never copies a reference by hand.

## Node requirements

Each node produces assets, and the user approves them before the next node unlocks. Approved assets are locked and passed automatically to every downstream generation. Nodes marked NEW were not in the original brief; consistency fails without them.

**Node first, then work.** When the user continues to the next step, the app creates that step's node first and saves it in `project.db`. Only then does it start the work (Claude calls, image or video generations) inside the node. Every step therefore has a place to show progress, partial results, errors and a Retry button.

- A new node starts in a **preparing** state; it moves to working, then ready, failed or interrupted.
- If the work fails, the node stays, with the error and Retry, so the user resumes from that node.
- Pressing Continue twice never creates a duplicate node; a second press focuses the existing one.
- If the app quits mid-step, the node is still there on relaunch, marked interrupted, with Retry.
- The same rule applies inside nodes: a generation card is created before its job is submitted.

### 1. Idea (optional)

- Input: a free-text premise plus genre, tone, target length and audience.
- The LLM expands it into a logline, synopsis and act structure.
- A Skip button goes straight to the Script node in paste mode.

### 2. Script

- **Coming from Idea:** Claude writes the full script; the user can edit it inline or regenerate it.
- **Idea skipped:** a text area where the user pastes the script as plain text or Markdown. Other formats (Fountain, Final Draft, PDF) come in a later version.
- On approval, Claude extracts scenes, characters, props and locations into structured data. Any detail Claude can't find in the script is left empty and marked for the user to fill in; nothing is invented.
- **Locked after approval:** once the script is approved and scenes exist, it becomes read-only. Changes go through **Duplicate as new version** on the Script node (W6). Whether that creates a new script version or a new film: Unspecified (owner): U27/Q3.

### 3. Sheets: characters, props, locations

- Built at the same time as the scene list: one Elements node with a card per character, prop and location extracted from the script; a card opens the Element panel (DL-71). The node is view only for now: adding or deleting an element by hand is an open item (PL-40).
- **Character details from the script:** name, role, age range, look and personality, plus a voice description where the script gives one. Missing fields are left empty for the user to fill in.
- **Character sheet: one image, three views:**
  1. Full body from the front, without the head (the face comes only from view 3)
  2. Full body from the back, with the head
  3. Headshot
- **Looks:** a character can have several looks (e.g. suit, injured, disguise). Each look is its own three-view sheet under the same character, and each shot picks which look it uses.
- **Prop sheet:** one image with the object from several angles (front, side, back, detail).
- **Location sheet:** one wide establishing image per location.
- **Two ways to create any sheet:**
  - **Upload:** pick an existing image from disk. It's copied into the film's folder structure.
  - **Generate with AI:** name, free-text description, any number of references, skills, model; Claude writes the sheet prompt, editable before **Generate sheet**.
- The user reviews the sheet, regenerates if needed, then locks it. A locked sheet can't change while shots use it.
- **Verify for Seedance** checkbox on each character look, with two flows:
  - **Real actor:** the app starts a BytePlus real-person verification. The actor completes it themselves (BytePlus login and QR code). The app polls for status and stores the verified asset ID.
  - **AI character:** the app registers the locked sheet in the BytePlus digital character library through the API, if one exists (spike first), and stores the asset ID.
- Verified asset IDs are attached automatically to every Seedance shot that uses that look.

### 4. Style data (not a node)

- One film-wide style block: lens, lighting, palette and film look, added automatically to every image and video prompt.
- Can be overridden per scene (e.g. a flashback look).
- There is no Style node on the canvas. The film look is shown in the scene review panel (W17). Where the style data is edited: Unspecified (owner): U25/Q2.

### 5. Voices

- **V1: native model audio.** Each speaking character gets a short voice reference clip (uploaded or recorded by the user), stored with their sheet.
- That voice reference and the character's dialogue lines are attached automatically to every shot where they speak, as audio references (Seedance 2.5 accepts up to 10).
- The detail overlay lets the user compare a take's voice against the reference. A drifting voice is a rejection reason, like face drift.
- **Later: ElevenLabs.** Persistent voice profiles, dialogue generated before video, and a redub option for takes whose native voice drifted.

### 6. Scenes

- One list node with every scene Claude extracted: number, slugline, summary, characters present, location, estimated duration. Fields Claude couldn't fill are left empty for the user.
- Each scene is reviewed in the scene panel and approved on its own, with a confirmation; an approved scene can be reopened later (DL-107).
- After a scene is approved, its card shows a **Generate videos** button that creates the scene's Shots node (Preparing, then Claude splits the scene). A second press focuses it.
- Per-scene status: not approved / approved / in progress / all shots approved.

### 7. Shots (one node per scene)

- Created by **Generate videos** on an approved scene. Holds one video card per shot, in script order.
- The LLM splits the scene into shots no longer than the selected model's max duration, with a recommended length of 10–20s.
- Each video card has: an LLM-written prompt (editable), references auto-attached from the sheets (with the chosen look for each character), dialogue audio, duration, model and settings.
- **Keyframe:** Unspecified (owner): U2/Q1. The design has no keyframe UI; whether keyframes stay in V1, and where, is the owner's decision.
- **Generation order:** cards run in script order. A card chained to the previous shot (its first frame is the previous shot's last frame) waits for that shot to be approved. Independent cards run in parallel, up to the provider's parallel-job limit.
- Draft-to-final loop: a low-res draft (e.g. Seedance 2.5 480p), then approve, then render the final with the same seed and settings.
- Every take is kept per card; one is marked as the selected take.
- Batch actions: generate drafts for all cards, finalize all approved cards.

### Generation cards and detail view

Every image or video generation, whether a sheet variant, keyframe or shot take, shows as a preview card on its node. Clicking a card opens a detail overlay with the full generation and everything that produced it.

**Generation form**

- Opens as a side panel from any node: model picker, the model's own form fields, references, skills, prompt and settings.
- Prefilled from the shot, its sheets and the film defaults; the user only adjusts what's different.

**Preview card (on the node)**

- Thumbnail for images; poster frame for videos, playing muted from the proxy on hover.
- States: preparing, not generated, waiting, submitting, generating (elapsed), downloading (percent), ready, approved, paused, failed, unknown.
- Take count, and a marker on the selected take.

**Detail overlay (on click)**

- **Main area:** a large preview. Images can be zoomed and panned. Videos get a player with scrubbing, frame-step and loop, a proxy / original toggle, and side-by-side compare with another take.
- **Right side panel**, with everything about this generation:
  - Final prompt sent to the model, plus the prompt before any skill rewrite.
  - References, as thumbnails with their role (e.g. `[Image1]`: character Ali, variant "jacket"); clicking one opens it.
  - Skills applied, with their versions.
  - Model, provider and settings: aspect ratio, resolution, duration, seed, draft or final.
  - Keyframes and dialogue audio used.
  - Timing (submitted, finished, duration), cost where known, provider job ID.
  - File location, with Reveal in Finder / Explorer.
  - Error details, if it failed.
- **Actions:** select as take, re-roll (same settings, new seed), edit and regenerate (opens the form prefilled), finalize from draft, use last frame as the next shot's start, copy prompt, export, delete take.
- A strip along the bottom shows every take of the card; arrow keys move between takes, Esc closes.
- All details come from `project.db` and the local files, never from the provider, so they stay available after provider links expire.

### 8. Export and editor

- Import: MOV (including ProRes), MP4 and image files as references or takes. ffmpeg creates H.264 preview copies for the canvas; originals are kept untouched.
- Export: selected takes as MP4 (H.264 / H.265) or MOV (ProRes 422 / 422 HQ), named `S{scene}_SH{shot}_T{take}`, plus an EDL / FCPXML timeline for Premiere, Resolve and Final Cut.
- Built-in editor: see Video editor (v1.1–1.2). V1 exports clips plus an EDL / FCPXML timeline.

## Video editor

In build (DL-134, plan `docs/editor/`). The last stage is a built-in, multi-track editor with the full OpenCut feature set, built by porting OpenCut's editing core rather than written from scratch. It opens with the film already assembled (every scene in script order, each scene's selected takes in shot order), so the user starts from a rough cut, not an empty timeline.

**Auto-assembly**

- On first open, and on **Rebuild from canvas**, the timeline is built from `project.db`: scenes in order, each scene's selected takes in shot order. Each scene is a labelled group with a marker.
- Dialogue lines are placed under their shots. The model's native audio goes on its own track, so it can be muted.
- Choosing a different take on the canvas offers to swap it in the timeline, keeping trims and effects where they still fit. Manual edits are never overwritten without asking.

**Editing (v1.1)**

- **Tracks:** several video tracks (for overlays), audio tracks (dialogue, music, sound effects) and a text track.
- **Clips:** add, remove, split, trim, ripple delete, drag to reorder, duplicate, snapping, speed change.
- **Frame:** crop, scale, position and rotate per clip, plus film aspect-ratio presets (16:9, 9:16, 1:1, 2.39:1).
- **Transitions:** cut, crossfade, dip to black or white, wipe, slide.
- **Effects:** brightness, contrast, saturation, LUT import, blur, fade in/out, and keyframes for opacity, position, scale and volume.
- **Audio:** import music and sound effects (WAV, MP3, AAC, M4A), volume per clip and track, fades, mute and solo, music ducking under dialogue, loudness normalization on export.
- **Text:** titles and subtitles, with SRT import and export.
- **Import:** any video, image or audio file from disk; it's copied into the film like every other asset.
- Undo/redo, markers, a scene navigator, and standard shortcuts (J/K/L, I/O, S to split).

**Preview and export**

- Preview plays proxies in real time, with effects previewed in WebGL. Export renders from the originals with ffmpeg, so final quality never depends on the preview.
- **Presets:** MP4 (H.264 / H.265), MOV (ProRes 422 / 422 HQ), resolution, frame rate, audio stems. Export the whole film, one scene or a range.
- Renders run in the background with progress and cancel. The film is rendered scene by scene and then joined, so a crash only redoes the current scene.
- EDL / FCPXML export stays available for users who finish in Premiere, Resolve or Final Cut.

**Open-source building blocks**

| Tool | License | Use |
| --- | --- | --- |
| [ffmpeg](https://ffmpeg.org/legal.html) | LGPL (GPL if built with x264 / x265) | Rendering, transitions, crop, audio mixing, ProRes encoding |
| [OpenCut](https://github.com/OpenCut-app/OpenCut) | MIT | Base for the editor (DL-134). Its editing core is ported from the archived `opencut-classic` repo at a pinned commit; the main repo is an unfinished rewrite. Also used: mediabunny (MPL-2.0, unmodified dependency) and opencut-wasm (MIT). |
| [Remotion](https://www.remotion.dev/docs/license/faq) | Free only for individuals and companies of up to 3 people | Not used: users at larger companies would need a paid license |

Licensing note: an ffmpeg build that includes x264 or x265 is GPL, which would force the whole app to GPL. Use an LGPL build, with the OS hardware encoders for H.264 / H.265 (VideoToolbox on macOS, Media Foundation on Windows), unless the app itself is GPL.

## Models, providers and the Claude Code CLI

The app supports many image and video models from many providers, each through its own adapter and request form. The user's own Claude Code CLI handles the LLM steps.

**LLM: the user's Claude Code CLI**

- Auto-detected: if `claude` is installed and signed in, the app uses it right away (see Onboarding).
- Each LLM step runs `claude -p` from the main process with JSON output, the step's skill appended to the system prompt, and shell and write tools turned off, and read-only access to the project folder so it can look at sheets and draft frames.
- The app validates the JSON against a schema per step (script, scenes, shot split, prompts) and retries once on invalid output.
- The app only runs the CLI; it never reads Claude's credentials. Usage counts against the user's own plan.

**Settings → Providers**

- Add a key per provider: BytePlus ModelArk first, then ElevenLabs. A test call validates the key on save.
- Keys are stored in the OS keychain (Electron `safeStorage`) and used only from the main process, never in the renderer.
- Shows each key's status (valid, invalid, quota hit) and spend, where the provider exposes it.

**Model adapter contract** (one per provider + model pair)

- **Capabilities:** modality, min and max duration, resolutions, aspect ratios, reference limits by type, first/last frame, draft mode, extension, native audio, max parallel jobs.
- **Request form:** each model declares its parameters as a schema; the app renders the generation form from it. Models with unusual inputs (e.g. Seedance's 50 tagged references, Kling's elements) get a custom form component.
- **Common job interface:** submit, check status, cancel, fetch result, normalize errors.
- **Pre-submit validation:** a shot whose references exceed the model's limits (e.g. Seedance 2.5: 30 images, 10 videos, 10 audio) is rejected before it costs money.
- Adding a model means adding one adapter + form; no change to the canvas or the engine.

**V1 models**

V1 supports 11 image models and 14 video models from 5 providers: BytePlus, OpenAI, Google Gemini, Kling and MiniMax. Each provider gets one API client; each model is a capability manifest plus a request form on top of it. Claude (through the user's Claude Code CLI) handles all LLM steps.

**Image models**

| Provider | Model | ID |
| --- | --- | --- |
| OpenAI | ChatGPT 2.0 Image | `gpt-image-2` |
| OpenAI | GPT Image 2.5 Flare | `gpt-image-2.5-flare` |
| OpenAI | GPT Image 2.5 Sunburst | `gpt-image-2.5-sunburst` |
| OpenAI | GPT Image 2.6 Flare | `gpt-image-2.6-flare` |
| OpenAI | GPT Image 2.6 Sunburst | `gpt-image-2.6-sunburst` |
| Seedream (BytePlus) | Seedream 5.5 | `dola-seedream-5-5-261028` |
| Seedream (BytePlus) | Seedream 5.0 Pro | `dola-seedream-5-0-pro-260628` |
| Seedream (BytePlus) | Seedream 5.0 Lite | `seedream-5-0-260128` |
| Seedream (BytePlus) | Seedream 5.0 Flash | `dola-seedream-5-0-flash-260915` |
| Gemini | Nano Banana Pro | `gemini-3-pro-image-preview` |
| Gemini | Nano Banana 2 | `gemini-3.1-flash-image-preview` |

**Video models**

| Family | Model | ID |
| --- | --- | --- |
| Seedance (BytePlus) | Seedance 2.5 | `dreamina-seedance-2-5-260628` |
| Seedance (BytePlus) | Seedance 2.5 Flash | `dreamina-seedance-2-5-flash-261115` |
| Seedance (BytePlus) | Seedance 2.0 | `dreamina-seedance-2-0-260128` |
| Seedance (BytePlus) | Seedance 2.0 Mini | `dreamina-seedance-2-0-mini-260615` |
| Seedance (BytePlus) | Seedance 2.0 Fast | `dreamina-seedance-2-0-fast-260128` |
| Seedance (BytePlus) | Seedance 1.5 Pro | `seedance-1-5-pro-251215` |
| Kling | Kling 3.0 Omni | `kling-v3-omni` |
| Kling | Kling 3.0 | `kling-v3` |
| Kling | Kling 2.6 | `kling-v2-6` |
| Kling | Kling 2.5 Turbo | `kling-v2-5-turbo` |
| Kling | Kling 2.1 | `kling-v2-1` |
| Kling | Kling video 01 | `kling-video-o1` |
| MiniMax | MiniMax H3 | `MiniMax-H3` |
| MiniMax | MiniMax H3 Max | `MiniMax-H3-Max` |

Model IDs, limits and parameters are confirmed against each provider's API docs when its adapter is built, and kept in the model manifest, not in UI code.

**Generation settings (every generation)**

- Aspect ratio, resolution / quality, duration, seed, number of variants, draft or final.
- Film defaults, with a per-shot override.
- Spend shown after a generation only when the provider reports it (see Spend log); no estimates.

## Skills

A skill is a Markdown file of the user's own rules, specs or style guidelines, stored in a skills folder in the standard Agent Skills format and managed inside the app. Any skill can be applied wherever the app builds a prompt: every LLM step and every image or video generation form.

**Format and storage**

- Each skill is a folder with a `SKILL.md` file: YAML frontmatter (`name`, `description`, plus `metadata.applies-to`: script, scenes, shots, image, video), then the Markdown body. Optional extra files (reference notes, sample prompts) sit beside it.
- **App skills:** `<app data>/skills/<skill-name>/SKILL.md`, available in every film.
- **Film skills:** `<film>/skills/<skill-name>/SKILL.md`, which override an app skill with the same name.
- Names and descriptions are validated against the standard's rules on save.

**Skill manager (Settings → Skills)**

- List, search and filter skills by where they apply.
- Create, edit, duplicate, rename and delete, in a Markdown editor with live preview and frontmatter fields shown as a form.
- Import a skill folder or zip; export one or all.
- Every save creates a version. Each take records which skill versions shaped its prompt.
- Starter skills: Screenwriter, Storyboard artist, Cinematographer (camera and lens language), Ad copywriter, Character sheet rules.

**Using skills**

- **LLM steps** (script, scenes, shot split, prompt writing): a skill picker on each step. The selected skills are appended to Claude's system prompt.
- **Image and video forms:** the generation form (side panel) has a skill selector. The user can pick several, in order, and choose how they apply:
  - **Rewrite with Claude (default):** Claude rewrites the shot prompt to follow the skills, within the model's prompt length limit. The user sees the final prompt before submit and can edit it.
  - **Append raw:** the skill text is added to the prompt as-is. Only offered when it fits the model's prompt limit; meant for short rule sets.
- **Defaults:** a default skill can be set per step, per model and per film, so it applies without picking it every time.
- If the Claude Code CLI isn't set up, only Append raw is available.

## Claude as orchestrator

Claude, through the user's Claude Code CLI, writes every script, scene breakdown and generation prompt, so the user never writes one by hand. The goal is fewer failed generations: each prompt is precise and complete for its model, and drafts are checked before any final render.

**Film context (one small file per film)**

- `context/film.md` in the film folder, kept short on purpose (target under \~2,000 words):
  - logline, genre, tone, era and setting
  - visual style: lenses, palette, lighting, film look
  - one line per character, prop and location, with its variant names
  - continuity rules (e.g. "the scar is on the left cheek")
  - one line per scene
- Claude updates it after each approved step (script, sheets, scenes). The user can edit it at any time.
- Lessons learned from rejected takes are added only when the user approves, so the file doesn't bloat.

**Context for each call (assembled, not dumped)**

- Every Claude call gets the film context plus only the slice that call needs. For a shot prompt, that means:
  - the scene summary, and the approved prompts of the shots before and after
  - the sheets referenced, with their variant descriptions
  - the selected skills
  - the target model's **capability card**: prompt length limit, reference syntax (e.g. `[Image1]`), supported duration and camera controls
- The full script and the other scenes are left out, which keeps each call fast, cheap and focused.

**Structured shot prompts**

- Claude returns each shot as structured fields: subject and action, shot size, camera angle and movement, lens, lighting, mood, environment, dialogue with speaker, sound, duration, reference mapping, continuity notes, and a negative prompt where the model supports one.
- The model's adapter turns those fields into that model's preferred prompt format, within its length limit. The same shot can be sent to Seedance, Kling or MiniMax without rewriting it.
- The user sees and can edit the fields and the final prompt in the generation form.

**Saving credits**

1. **Pre-flight check** before submit, at no cost:
   - every named character has a reference
   - reference counts are within the model's limits
   - the duration fits
   - nothing contradicts the film context
   - nothing is likely to trip the provider's content filter
2. **Draft first:** the cheap draft mode, where the model has one, is the default.
3. **Draft review:** runs when the user asks for it. The app extracts a few frames from the draft. Claude compares them with the sheets and the prompt and flags face drift, wrong outfit, wrong action or camera. A draft that fails is flagged before anyone pays for the final.
4. **Reject with a reason:** when the user rejects a take, they pick a reason (face, action, camera, lighting, other). Claude uses it to revise the prompt for the re-roll.

**Orchestration**

- Claude drives the canvas step by step: idea → script → sheets and scenes → shot split → prompts → drafts. It stops at each approval gate.
- Nothing generates automatically (W21).

## Error handling and resume

No work is ever lost or regenerated by accident. Every card's state is saved in `project.db` the moment it changes. When something fails, the app pauses only what is affected, says why, and resumes from the exact card where it stopped.

**Card states**

waiting → submitting → generating → downloading → ready, with three exits: **paused** (waiting on the user or a provider), **failed** (needs a decision) and **unknown** (submit result not confirmed). Approved and downloaded takes are never touched by a resume.

**Failure handling**

| Failure | What the app does | How it resumes |
| --- | --- | --- |
| Out of credits or quota | Pauses that provider only. Jobs already running keep being tracked; unsent cards stay waiting. A banner names the provider. | User tops up, presses Resume; the app re-tests the key and continues with the next waiting card. |
| Invalid or revoked key | Pauses that provider; opens the key settings. | Same as above, after the key is fixed. |
| Rate limit | Automatic backoff and retry; no user action. | Automatic. |
| Provider error or timeout | Up to 3 retries with backoff, then failed. | Retry button, or switch the card to another model. |
| Content filter rejection | Failed with the provider's reason; never auto-retried. Claude suggests a rewritten prompt. | User accepts or edits the rewrite, then retries. |
| Submit result lost (network drop mid-submit) | Marked unknown, never resubmitted blindly, to avoid paying twice. The app checks the provider's job list where it can. | Matched automatically, or the user confirms before resubmitting. |
| Download failed | Retried; the provider job ID is kept. | Automatic retry. If the provider link has expired, the take is marked lost and the user can regenerate. |
| Offline | Treated as a pause, never an error. See Offline mode. | Resumes by itself when the network returns. |
| Disk full | Pauses downloads and submits; shows the cleanup tool. | Resume after space is freed. |
| Claude Code CLI signed out or over its usage limit | Pauses LLM steps only; generation of already-written prompts continues. | Resume after the user signs in or their limit resets. |
| App quit or crash mid-run | On next launch, reconciles every job that was in flight. | Automatic, from the saved job IDs. |

**Offline mode**

- **Detection:** the main process checks both device connectivity and whether each provider and Anthropic can be reached. A single failed request doesn't switch the app offline; a short re-check confirms it first.
- **No error popups for network loss.** A request that fails because the network is down is a connectivity pause, not a failure. Cards keep their state (e.g. "generating, status paused"), and nothing is marked failed.
- **Paused while offline:** status checks, downloads and new submits. A job already submitted keeps running at the provider; the app simply stops checking its status until the connection is back, and the card shows "waiting for connection". Claude calls interrupted mid-run (e.g. while writing a script or a prompt) can't continue: that node shows "Interrupted: connection lost" with a \*\*Retry\*\* button, and the user resumes the workflow from that node. Nothing before it is redone, and Claude calls are never retried automatically.
- **Still available offline:** browsing films and canvases, reviewing downloaded takes, editing prompts and sheets, managing skills, and exporting media already on disk.
- **Banner:** a slim banner at the top: "You're offline. Generations will resume when you're back online." It shows the number of paused jobs. If only one provider is unreachable, the banner names that provider and only its jobs pause.
- **Coming back online:** once the connection has been stable for a few seconds, the app:
  1. re-fetches the status of every job that was in flight
  2. resumes interrupted downloads, continuing partial files where the provider allows it
  3. resumes submits in script order

  The banner shows "Back online, syncing N jobs", then disappears.
- Jobs keep running on the provider's side while the app is offline. Any that finished in the meantime are picked up and downloaded on reconnect.

**Failed generations**

- **On the card:** an error state (red border, a one-line reason) with a **Retry** button directly on the card.
- **In the detail overlay:**
  - The full error: the provider's error code and exact message, time, and attempt number.
  - Everything is editable right there: prompt, references (add, remove, reorder), skills, model and settings.
  - Two buttons: **Retry as is** and **Submit with changes**.
- **No retry cap.** The user can resubmit a generation as many times as they want. Each attempt is kept in the card's history (prompt, references, error or result), so nothing is lost between tries.
- A successful attempt becomes the card's current take; earlier failed attempts stay in the history.
- Automatic retries (up to 3, with backoff) apply only to temporary provider errors. Manual retries are always unlimited.

**Spend log**

- Only exact figures the provider reports are shown: a cost, or usage such as tokens or seconds, as returned in the job response. No estimates, no budgets.
- Shown per generation (in the detail overlay) and totalled per scene and per film.
- If a provider reports nothing, the field is left out rather than guessed.
- Cost estimates and budgets: possible later, out of scope for V1.

**Resume points**

- The engine continues already-submitted work from the first unfinished card in script order. Resume button placement: Unspecified (owner): U19.
- The home screen shows each film's paused state and reason.

**Other edge cases**

- Editing a prompt while a take is generating creates a new take; the running one finishes.
- Deleting a card with a running job cancels it at the provider, where the provider supports cancel.
- A sheet variant in use by shots is locked; changing it creates a new variant.
- A model removed from the provider: affected cards are flagged and offered a replacement model.
- Opening a film already open in another window or on another machine is blocked by a lock file.
- A film folder that is moved or on a disconnected drive: the app asks for its new location.

## Architecture, scale and data model

Everything runs in one Electron app. The main process owns jobs, files, keys and the CLI; the renderer only draws the canvas and review UI. Design for a 2-hour film: about 60–120 scenes, 500–1,500 shots and 1,500–4,500 takes in one project.

**Electron processes**

- **Renderer:** React, React Flow canvas, review panels, video preview. No keys and no network calls.
- **Preload:** a typed IPC bridge; the only path between renderer and main.
- **Main:** hosts the headless engine (generation tracker, provider adapters, Claude Code CLI runner, ffmpeg, SQLite, files) and owns the keychain.

**Non-functional requirements**

**Performance (top priority)**

- **Targets:** the canvas pans and zooms at 60fps in a project with 500+ nodes. A status update re-renders only its own card. The UI stays responsive with 100 generations in flight.
- **State:** a normalized store (e.g. Zustand) keyed by ID. Components subscribe through selectors to only the fields they show; no project-wide state is passed down as props.
- **React Flow:** memoized custom nodes, `nodeTypes` defined once, node data holding IDs only (each card reads its own data from the store), only visible nodes rendered, heavy panels lazy-loaded.
- **Video on the canvas:** cards show a poster frame. Video loads only when a card is hovered or opened, always from a proxy, never the original, with a cap on players playing at once.
- **Off the UI thread:** downloads, ffmpeg and hashing run in the main process or worker threads. Long lists are virtualized.
- **Checked in CI** against a seeded test project the size of a 2-hour film.

**Generation status tracking**

- A desktop app has no public URL, so it can't receive provider webhooks; status is polled.
- One poller per provider in the main process, not one per card. It uses batch status endpoints where the provider has them.
- **Adaptive interval:** frequent near a job's expected finish time, slower before that. Polling stops as soon as a job finishes, fails or is cancelled.
- **Coalesced updates:** changes are sent to the renderer at most every \~250ms as one batch of changed IDs and applied in a single store update.
- **Persisted jobs:** each job is saved in SQLite on submit (provider, provider job ID, card ID). Polling resumes after a restart, and a result can never land on the wrong card.
- **No job queue:** providers queue on their side. The app adds only a per-provider concurrency limit and retry with backoff on rate-limit errors.
- **Isolation:** each adapter sees only its own provider's key. Keys and raw provider responses never reach the renderer. Timers and listeners are removed when a job ends, so long sessions don't leak memory.

**Asset storage**

- Every generated asset is downloaded as soon as it's ready; provider URLs are never relied on, since they expire.
- Each download goes to a temp file, its size is checked, then it's moved into place, so there are no half-written files. Failed downloads are retried; each asset shows downloading, ready or failed.
- One folder tree per film, readable by people:

```
<films>/<film-slug>/
  project.db
  script/                 v001.md, v002.md
  sheets/
    characters/<name>/<variant>/   sheet_v01.png
    props/<name>/<variant>/
    locations/<name>/<variant>/
  scenes/S012_<slug>/
    SH03/keyframes/       start_v01.png
    SH03/takes/           T02_draft_480p_seedance-2-5.mp4
  audio/
    voices/<character>/
    dialogue/S012/
  proxies/                previews, safe to delete
  exports/
```

- File names carry scene, shot, take, draft or final, resolution and model. Full metadata (prompt, seed, references, provider job ID, cost, time) lives in `project.db`, with a JSON file beside each take so files still make sense outside the app.
- `project.db` is the source of truth for paths. Folders are named once at creation; renaming a scene in the app doesn't move files.
- Imported files are copied into the film, so a film folder is complete and portable.

**Other requirements**

- **Canvas structure:** the top level shows only the pipeline nodes; each scene has one Shots node on the film canvas with a horizontal strip of video cards.
- **Storage tools:** disk use per film, and a one-click "delete unselected takes".
- **Autosave and undo:** every edit is saved; undo/redo covers canvas and prompt edits.
- **Notifications:** an OS notification when a batch of drafts is ready for review.
- **Distribution:** GitHub releases with auto-update, a signed and notarized macOS build, and a signed Windows build.

**Data model (sketch)**

- Film: settings, style block, default model and settings
  - Script: version history
  - Character / Location / Prop: locked reference images, BytePlus asset ID, verification status
  - Voice: provider voice ID, sample audio
  - Scene: order, slugline, characters, location
    - Shot: order, prompt, duration, model, settings, reference IDs, dialogue line IDs, keyframe IDs
      - Take: provider job ID, seed, draft or final, status, local file path, proxy path, selected flag
  - Timeline: ordered selected takes, audio tracks
- Skill: Markdown, version, node types (app-level, shared across films)
- ProviderKey: provider, keychain reference, status (app-level)

## Built for the V2 mobile remote

V2 adds a React Native app that drives generation on the desktop remotely. V1 doesn't build any of it, but V1's core must not depend on Electron or on the desktop window. Then V2 only adds a second transport and a new client.

**V1 requirements that keep V2 cheap**

1. **Headless engine package.** All business logic (projects, LLM steps, generation tracker, provider adapters, files) lives in `packages/core`, with no Electron or React imports. The Electron main process only hosts it.
2. **One typed API for every client.** Every action is a command and every state change is an event, defined once with zod in `packages/schema`. The desktop renderer uses only this API over IPC. V2 exposes the same commands and events over WebSocket; no new business logic.
3. **Resumable event stream.** Each project's events carry a sequence number, so a client that reconnects asks for "everything after N" and catches up.
4. **Media by ID.** The renderer loads media through a custom protocol (`app-media://<id>`), never by file path. V2 serves the same IDs over HTTP with range requests, as small H.264 proxies.
5. **A client identity on every command.** V1 has one built-in local client. V2 adds paired devices with their own tokens and permissions, without touching command handlers.
6. **Work that doesn't need a window.** Jobs keep running when the window is closed (tray / menu-bar mode), so a phone can drive a desktop that has no window open.
7. **Notifications as events.** "Drafts ready for review" is an event, not a desktop-only call. V1 shows it as an OS notification; V2 turns the same event into a push notification.

**Monorepo layout**

- `packages/schema`: commands, events, entities (zod); shared by every client.
- `packages/core`: the headless engine.
- `apps/desktop`: Electron shell, React renderer and React Flow canvas.
- `apps/mobile` (V2): React Native; review and approve takes, start generations, queue status. No canvas, since React Flow is web-only.

**Open for V2**

- [ ] How the phone reaches the desktop. Same-Wi-Fi pairing by QR code needs no server. Access from anywhere needs a relay, which conflicts with "no server" unless it is optional, end-to-end encrypted and self-hostable.

## Roadmap and scope

Build in vertical slices. Each slice works end to end in the desktop app, and each later slice deepens one stage. Three short spikes come first, because the BytePlus asset API and `claude -p` output decide how slices 1 and 2 are built.

**Spikes (before slice 1)**

- [ ] BytePlus: Seedance 2.5 job API, the real-person verification flow and the digital character library API.
- [ ] Claude Code CLI: `claude -p` with JSON output and tools off; how reliable the structured output is for scene extraction.
- [ ] ffmpeg in Electron: bundling on Mac and Windows, ProRes MOV decode to proxy, ProRes encode on export.

**Slices**

1. **Thin path:** onboarding (CLI check, BytePlus key in the keychain, default models) → new project → paste script → `claude -p` extracts scenes → open one scene → one shot with a manual prompt → Seedance 2.5 via the BytePlus key → take downloaded → proxy plays on the canvas.
2. **Characters and verification:** extract characters and locations, generate and lock sheets with Seedream, verify real actors and AI characters, auto-attach asset IDs to shots.
3. **Shot planning:** LLM shot split and prompts, the draft-to-final loop, takes history, batch drafts per scene, a concurrency setting per provider.
4. **MOV and export:** MOV / ProRes import, export of selected takes as MP4 or ProRes MOV, EDL / FCPXML timeline.
5. **Voices:** a voice reference per character, attached with dialogue lines as audio references to native-audio models. ElevenLabs comes in a later version.
6. **Keyframes and continuity:** start/end frames before video, last-frame chaining between shots.
7. **Skills:** skills folder in Agent Skills format, the skill manager, pickers on LLM steps and on image/video forms (rewrite with Claude or append raw), starter skills.
8. **Idea node:** idea → synopsis → auto script.
9. **More models:** the remaining V1 models: Kling, MiniMax, OpenAI and Gemini clients, plus the other Seedance and Seedream versions.
10. **Built-in editor:** (DL-134, built on OpenCut) auto-assembly by scene and shot, multi-track editing, transitions, effects, crop, imported music and sound effects, titles, and MP4 / ProRes MOV export with ffmpeg.

**Out of scope for V1**

- Web app, hosted server and MCP server.
- Built-in video editor: DL-134, built on OpenCut. V1 exports clips plus an EDL / FCPXML timeline.
- Free-form sandbox nodes (test shots, mood boards); V1 canvas is the fixed pipeline only.
- Script import formats other than pasted text or Markdown (Fountain, Final Draft, PDF).
- Team workspaces and real-time co-editing.
- Paid plans, credits or reselling model access.
- Lip-sync post-pass and AI upscaling.
- Linux build. The mobile remote app is V2 (see Built for the V2 mobile remote).
