# Slice 5 — Voices

> **Superseded (redesign, DL-49).** This plan predates the approved design. The canonical workflow is `docs/kine-system-design-handoff/design/docs/workflow-requirements.md`; the work is planned in `docs/redesign/PLAN.final.md`. Do not execute tasks from this file as written. DL-15 is quoted below as amended by DL-51 (no Style node).

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task. PLAN rows: `docs/spec/PLAN.md` § Slice 5 (5.01–5.05); schedule: `docs/spec/PLAN.md` § Group B **combined waves** (authoritative, DL-23).
Branch: `slice/05-voices` · Base: `main` after slice 3 PASS and B.00 merged (planned against `9093a53`; refreshed by `kine-build-slice`) · Max parallel: 4 group-wide (PLAN § Group B "Builders"; pending K-5)
Task branches / worktrees: `task/05/<id>` at `.worktrees/05-<id>` (`scripts/guard.sh` G8 strips the leading zero and reads `docs/plans/slice-5.md`, `scripts/guard.sh:56-58`).

## Goal

Voices (PRD §5, DL-15): each speaking character gets a short voice reference clip (uploaded or recorded) stored on its look sheet; dialogue lines from extraction sit under their shots and can be edited; when a shot is generated on a native-audio model (Seedance 2.5 in Group B), the voice reference of every speaker in that shot is sent automatically as an audio reference within the model's limits (2.5: ≤10 audio refs, total ≤30 s); the detail overlay lets the user play the reference against the take's audio and reject a take with reason "voice". Slice e2e: "Voice ref attached as audio reference" (`docs/spec/14-testing.md` §7).

## Global constraints

Decision log (verbatim, `docs/spec/README.md`):
- DL-05: V1 supports **AI-generated characters only**. A locked look is registered in the BytePlus **private asset library** (needs ModelArk Advanced Creation Rights + Access Key/Secret Key); Seedance requests reference `asset://<id>`, never the sheet image/URL. Without asset-library access, the user picks another provider for shots with characters.
- DL-07: Every option, limit and rule is per model in its manifest. The form shows only that model's fields; no shared "generic" option is shown for a model that lacks it.
- DL-08: The app follows each provider's documented limits (RPM, concurrency, refs, durations); user can lower, never raise above documented maximum unless provider docs say the limit depends on the account (then user sets it).
- DL-15: *Amended by DL-51:* there is no Style node (style data stays in `project.style_json` / `scene.style_override_json`); voice reference lives on the character (look) sheet. ElevenLabs is out of V1 (also removed from Settings → Providers).
- DL-22: Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs. Process: `docs/process/parallel-work.md`.
- DL-23: Slices 4, 5, 6, 7, 8 run concurrently as **Group B** after slice 3 is verified: one branch, plan, verification and Traject entry per slice; tasks scheduled on combined waves with ownership disjoint across slices; group schema changes land first as task B.00; slices merge to `main` in order of PASS. All other slices stay one at a time.
- DL-26 (context): S1 paid runs NOT RUN; nothing about Seedance audio references was exercised live (S1 has no audio probe: `spikes/byteplus/lib.ts:145` sends `generate_audio: false`, no `audio_url` item anywhere in `spikes/byteplus/*.ts`).

AGENTS.md "Fixed architecture" (verbatim):
- `packages/schema` (zod contracts) · `packages/core` (headless engine, no `electron`/`react` imports) · `apps/desktop` (Electron shell + React renderer).
- Engine runs in an Electron utilityProcess; renderer talks to it only through commands/queries/events over the typed bridge; media only via `app-media://<id>`.
- Provider keys live in the OS-protected vault in the main process; never in the renderer, logs, project files or events.
- Node-first rule: create and persist the node/card before starting its work.

Group B rule (`docs/spec/PLAN.md` § Group B): no task in this slice owns DB schema files or migrations; B.00 added every table/column (02 lists `look.voice_ref_asset_id` "characters only (slice 5)" and `dialogue_line`).

Shared exact values (each with source; Seedance audio facts are "docs 2026-11-28, not exercised" plus owner production integration, 2026-11-28, Q-5-29):

| Value | Source |
|---|---|
| Voice ref input: recording, `.wav`, `.mp3`, `.m4a`, 2–15 s; always stored as WAV `pcm_s16le` 48 kHz, original not kept | `docs/spec/PLAN.md` § Slice 5 row 5.01; 10 §6; Q-5-3 |
| Voice ref file path: `sheets/characters/<subject>/<look>/voice_ref_v{NN}.{ext}`, e.g. `voice_ref_v01.wav` | `docs/spec/10-storage-media.md` §1 tree + §3 Naming (wins over PLAN's `audio/voices/<character>/`, Q-5-10) |
| Asset row: `kind = 'audio'`, `role = 'voice_ref'`; `look.voice_ref_asset_id` (characters only) | `docs/spec/02-domain-model.md` § asset, § look |
| Command `look.setVoiceRef` in namespace `subject`; zod payload in `packages/schema/src/commands/subject.ts` | `docs/spec/03-api-contract.md` §3 |
| Event `look.upserted` (fields of look) on change; `asset.updated` for the new asset | 03 §2 Event catalogue |
| `dialogue_line(id, scene_id, shot_id NULL, speaker_subject_id, order_key, text, parenthetical)` | 02 § shot |
| `script.extract` scene `dialogue[{speaker, text, parenthetical}]`; `scene.splitShots` per shot `dialogueLineIds: string[]` | `docs/spec/08-llm-backends.md` §7 (`script.extract` fields table, splitShots JSON schema) |
| `ShotSpec.dialogue: [{speakerSubjectId, line, delivery: string\|null}]`; reference role enum includes `'voice'` | `docs/spec/05-provider-layer.md` §5 |
| Voice ref auto-attach rule: "Speaker has a dialogue line in the shot and `nativeAudio ≠ none` and refs.audios > 0" → "Seedance/MiniMax `reference_audio`" | 05 §7 |
| Ref order: "keyframes and chain frame, then characters (in order of appearance), props, location, voice"; `image_n_text` tokens "Image 1", "Video 1", "Audio 1" | 05 §6 steps 1–2 |
| Dialogue section: native-audio models only, never dropped by budget (05 §6 steps 3, 5). Text form for Seedance superseded by Q-5-4: `<Name> uses the voice timbre from Audio n.` + `<Name> says in <Language>: {<text>}` | 05 §6; `docs/research/2026-11-28/Q-5-4.md` |
| Seedance audio content item: `{type:"audio_url", audio_url:{url}, role:"reference_audio"}`; url = URL, base64 data URI `data:audio/<format>;base64,` or `asset://`; wav/mp3, <15 MB | `docs/research/2026-11-27/Q-S-4.md` §1 (official https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md); 05 §7 transport table |
| Seedance 2.5 ref limits 30 images / 10 videos / 10 audios; "audio-only allowed" | `docs/spec/06-model-manifests.md` §1 row 12, §3.1 manifest table |
| SE-6 "Audio refs: wav/mp3 ≤15 MB, each 2–30 s (2.5) / 2–15 s (2.0), totals as video" (2.5 video total ≤30 s, SE-5) | 06 §3.1 Rules (source list: https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api) — docs, not exercised (Q-5-7) |
| SE-4 "Audio refs require ≥1 image or video ref" — 2.0 series only (not in Group B; 2.0 manifests are slice 9) | 06 §3.1 |
| Request body ≤64 MB | 05 §7 transport table |
| Finalize must not resend `audio_url` (nor prompt, other refs, duration, ratio, seed, generate_audio, `omni_reference_task_type`) | 05 §10; Q-S-4 §2 |
| `generate_audio` bool param, default true | 06 §3.1 common params |
| Pre-flight: PF-REFS "Ref counts ≤ images/videos/audios/elements/total; byte sizes within limits" (block); PF-AUDIO "Dialogue present but model `nativeAudio = none`" (warn) | 05 §9 |
| `take.reject {reason}`; `reject_reason` values `face` \| `action` \| `camera` \| `lighting` \| `voice` \| `other` + note | 03 §3; 02 § take; 13 §6 Actions |
| Overlay: "keyframes and dialogue audio" in right panel; action "Voice compare (slice 5)"; data source `take.detail` only | `docs/spec/13-ui.md` §6 |
| Permissions: "`session.setPermissionRequestHandler`: deny all; allow `media` with `mediaTypes=['audio']` from app origin (voice recording, slice 5)" | `docs/spec/12-security.md` §3 |
| CSP `media-src 'self' app-media: blob:`; `connect-src 'self'` (renderer `fetch('app-media://…')` is blocked) | 12 §3; 03 §7 "CSP interplay" |
| Media URL `app-media://p/<projectId>/<assetId>[?v=proxy\|poster\|original]` | 03 §7 |
| Command payload cap 4 MB per message | 03 §1 Rules |
| `omni_reference_task_type: "reference"` on the 2.5 family whenever reference items are present (else `InvalidParameter.TaskTypeConstraint`); omitted on finalize | owner production integration, 2026-11-28 (Q-5-29); 05 §10 |
| `ProjectSettings.dialogueLanguage`, default `"English"` | Q-5-27 (parent edits 02) |
| WAV transcode args (bundled LGPL ffmpeg, verified): `-c:a pcm_s16le -ar 48000` | `docs/spikes/S3.md:133-134` (S3.3, run 2026-11-27) |
| ffmpeg spawn rules: `spawn(ffmpegPath, argsArray, {shell:false})`; `-nostdin -hide_banner -loglevel error`; outputs `<target>.tmp.<ext>` → ffprobe check → rename | 10 §5 Spawn rules, 10 §4 |
| Error codes: `invalid_request`, `preflight_failed`, `locked` | `docs/spec/09-offline-errors.md` taxonomy |
| Contract fixtures path `packages/core/test/fixtures/<provider>/<model>/<scenario>.json`; request goldens per manifest | 14 §4 |
| e2e: Playwright Electron, fake provider server (`KINE_TEST_MODE=1`), fake `claude`, `KINE_USER_DATA` per test | 14 §7 |
| Unfinished UI behind `settings.dev.flags.<flag>` until the slice's last task flips it; flags removed by end of slice | PLAN § Rules |

Consumed contracts (built by slices 1–3 and B.00, not on `main` yet; names exactly as the spec gives them; the parent re-checks each against real code in the `kine-build-slice` refresh step and fills the bracketed file names):

| Contract | Producer | Spec cite |
|---|---|---|
| `look` row with `voice_ref_asset_id`; `subject.kind`; `dialogue_line` table | 2.02 / 1.17 / **B.00** | 02 § look, § shot |
| `subject` namespace command files under `core/commands/subject/` and zod file `packages/schema/src/commands/subject.ts`; per-verb file naming used by 2.02 | 2.02 | 03 §3; DL-22 |
| File-pick → engine transport used by `sheet.upload` (main dialog path vs bytes) | 2.07 | not in spec — reused as-is (Q-5-11) |
| Asset creation + atomic import copy (`.part` → verify size + sha256 → rename) and `storage/paths.ts` | 1.17 / 1.28 / 2.07 | 10 §1, §4 |
| ffmpeg/ffprobe runner `core/media/ffmpeg.ts` | 1.29 | 10 §5 |
| `script.extract` scene dialogue persistence (whether rows land in `dialogue_line`) | 1.22 / 2.01 | 08 §7 |
| `scene.splitShots` step `core/llm/steps/split-shots.ts` + its result handler under `core/commands/shot/` (whether it sets `dialogue_line.shot_id` from `dialogueLineIds`) | 3.02 | 08 §7 |
| `shot.writePrompts` step `core/llm/steps/write-prompts.ts` (writes `ShotSpec.dialogue`) | 3.03 | 08 §7, §9 |
| ShotSpec zod `packages/schema/src/shotspec.ts`; formatter `core/providers/format/*` (`formatPrompt`, `ResolvedRef`) | 3.01 | 05 §5, §6 |
| `core/domain/refs.ts` auto-attach (locked looks → refs, `asset://` for identities) | 2.12 | 05 §7 |
| `core/domain/preflight.ts` (PF-* rules) | 2.13 | 05 §9 |
| Seedance adapter `core/providers/byteplus/seedance.ts` (`buildPayload`, `finalizeFromDraft`) + data-URI worker | 1.26 / 3.05 | 05 §3, §7, §10 |
| Manifest schema `packages/schema/src/manifest.ts`; `core/providers/byteplus/models/seedance-2-5.ts` | 1.16 | 05 §4.1 |
| `take.detail` query (request snapshot incl. refs with roles + asset IDs); `take.reject {reason}` incl. `voice` | 3.06 / 3.20 | 03 §3–4; 02 § take |
| Detail overlay `desk/renderer/overlay/*` and its actions/right-panel mount point [file named at refresh] | 1.32 / 3.20 | 13 §6 |
| `SheetNode` `desk/renderer/nodes/SheetNode.tsx` look row | 2.03 | 13 §4 |
| `desk/renderer/sheets/` folder (CropEditor) | 2.09 | PLAN 2.09 |
| Renderer store entities + `KineClient.command` | 1.09 / 1.06 | 13 §7; 03 §6 |
| `settings.dev.flags.<flag>` mechanism | slice 1 | PLAN § Rules |
| `media.resolve` + `app-media://` handler serving `kind='audio'` originals with correct mime | 1.30 | 03 §7 |
| Fake provider HTTP server exposing received request bodies; fake `claude` scenarios for extract/split/writePrompts with dialogue | 1.36 / 3.22 | 14 §7 |
| `apps/desktop/src/main/security.ts` `applySecurityHandlers` (on `main`: permission handler denies all, `security.ts:110-112`) | 1.05 ✅ | 12 §3 |
| Seams: `manifest.ts` `refs.audio`; `seedance-2-5.ts` audio values + `unverified[]`; `ProjectSettings.dialogueLanguage`; stubs `resolveVoiceRefs(...) → []` (`core/domain/refs-voice.ts`, appended last by `refs.ts`), `audioContentItems(refs) → []` + `referenceTaskType(content) → {}` (`core/providers/byteplus/seedance-audio.ts`, merged by `seedance.ts`), `audioRefIssues(ctx) → []` (`core/domain/preflight-audio.ts`, called by `preflight.ts`) | **B.01a** (G0) | `docs/plans/group-B.md` Q-GB-1 items 1–3, 6–8 |
| Overlay actions folder `overlay/actions/*.tsx` (each exports `{ order, Action }`), host file dialogs (cond.), fake provider recording request bodies (cond.) | **B.01b** (G0) | group-B.md Q-GB-1 B.01b items 1, 4, 5; Q-GB-13, Q-GB-18, Q-GB-21 |

## Waves

Schedule = `docs/plans/group-B.md` § Combined waves (overrides PLAN's per-slice and Group B tables, Q-GB-1), with the splits of Q-5-9. Ownership below matches `docs/plans/group-B.md` § Ownership matrix → Slice 5 and § Unit B (G0) and shared seams.

| Wave | Tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| G0 (on `main`, unit B) | — | B.00 (owns `look.voice_ref_asset_id`, `dialogue_line`); **B.01a** lands the slice-5 seams: `manifest.ts` `refs.audio` (Q-5-5), `seedance-2-5.ts` `refs.audio` values + audio `unverified[]` (Q-5-25, Q-5-7, Q-5-29), `ProjectSettings.dialogueLanguage` (Q-5-27), stubs `refs-voice.ts`, `seedance-audio.ts`, `preflight-audio.ts` wired into `refs.ts`/`seedance.ts`/`preflight.ts`, open-map dev flags (cond.); **B.01b**: overlay actions folder (cond.), host file dialogs (cond.), fake provider request recording (cond.). Parent G0 hot-file edit: `apps/desktop/electron-builder.yml` `mac.extendInfo.NSMicrophoneUsageDescription` (no entitlement, DL-30; Q-GB-14) | Slice branch `slice/05-voices` is cut from `main` after unit B PASS |
| G1 | 5.01a, 5.02 | none | Disjoint: 5.01a = subject command + voice-ref media module; 5.02 = dialogue domain |
| G2 | 5.01b, 5.03a, 5.03b, 5.04 | none (electron-builder moved to G0, Q-GB-14) | 5.03a fills `preflight-audio.ts` only; 5.03b fills `refs-voice.ts` + `seedance-audio.ts` + formatter dialogue section; no import between them. 5.04 depends only on 5.01a + spec ref shape. Dispatch order (group-B): 5.03b → 5.01b → 5.04 → 5.03a |
| G3 | 5.05 | none | Slice e2e + flag-read removal. **Named gate before slice-5 verification: "mic-real" (Q-5-1): recording works on a packaged ad-hoc mac build (manual, DL-30) + Windows CI e2e. Pre-release (not slice verification): Q-5-7 live audio-ref check (DL-32)** |

Files this slice touches that other units also touch (all resolved in `docs/plans/group-B.md`):

| File | Slice-5 task | Resolution |
|---|---|---|
| `packages/schema/src/commands/subject.ts` | 5.01a (G1) | slice 5 only in Group B (group-B.md § Q-GB-27 list) |
| split-shots result handler under `core/commands/shot/` (cond.) | 5.02 (G1) | 5.02 only; 6.04 normalises at read time (Q-GB-20) |
| `core/llm/steps/write-prompts.ts` (cond., dialogue copy only) | 5.02 (G1) | 5.02 only |
| `apps/desktop/src/main/security.ts` (+test) | 5.01b (G2) | 5.01b only |
| `apps/desktop/src/renderer/nodes/SheetNode.tsx` | 5.01b (G2) | no clash (Q-GB-6) |
| `core/domain/preflight-audio.ts` | 5.03a (G2) | B.01a stub, 5.03a fills; `preflight.ts` not edited (Q-GB-3) |
| `core/domain/refs-voice.ts`, `core/providers/byteplus/seedance-audio.ts` | 5.03b (G2) | B.01a stubs, 5.03b fills; `refs.ts`/`seedance.ts` not edited (Q-GB-11). 6.02 (G3) must not edit them; its frame-mode filter in `refs.ts` drops `voice` refs too (Q-GB-23) |
| formatter dialogue section in `core/providers/format/` | 5.03b (G2) | 5.03b only (7.05 works in `rewrite`/`skills`, Q-GB-27) |
| `apps/desktop/src/renderer/overlay/actions/VoiceCompareAction.tsx` | 5.04 (G2) | own file in the discovered actions folder; no registry edit (Q-GB-13) |
| e2e fake provider | — | 5.05 never edits it (Q-GB-21) |
| `apps/desktop/electron-builder.yml` | — | parent G0 edit on `main` (Q-GB-14) |

Not edited by slice 5: `manifest.ts`, `seedance-2-5.ts`, `refs.ts`, `seedance.ts`, `preflight.ts`, ProjectSettings zod, any `desk/renderer/form/*` file (Q-5-13, Q-GB-12), `ShotCardNode`, scheduler, take command files, dev-flag definition (Q-GB-8), fake provider, migrations, `docs/spec/**` (Q-GB-22).

## Answers & rulings

Binding for every task. Classes A/B answered by the planner; C/D answered by the parent/human (2026-11-28). No open questions remain.

- Q-5-9 [B] (planner) PLAN rows 5.01 and 5.03 are each too large for one reviewable commit (5.01 = engine command + media normalisation + renderer recorder + main-process permission + Playwright; 5.03 = manifest schema + preflight + refs + adapter + formatter + goldens).
  → Split: **5.01a** engine (`look.setVoiceRef`, probe/normalise/store, G1) and **5.01b** renderer `VoiceRef.tsx` + recording + mic permission (G2, depends on 5.01a). **5.03a** audio-ref limits in manifest + preflight (G2) and **5.03b** auto-attach + Seedance `audio_url` payload + prompt tokens (G2, parallel with 5.03a, disjoint files). Commit lines: 5.01a/5.01b both derive from PLAN's `feat: add character voice references` (a: `feat(core): store character voice references`, b: `feat(desktop): upload and record character voice references`); 5.03a `feat(core): enforce audio reference limits`, 5.03b keeps PLAN's `feat: send voice references to native-audio models`. Applies to: 5.01, 5.03, matrix. Cost if wrong: two extra commits; the matrix moves 5.01b to G2 (no other slice owns its files there except the shared lines listed above).
- Q-5-10 [A] (5.01a) Where is the voice ref stored? PLAN 5.01 says `audio/voices/<character>/`; spec 10 §3 says `…/{look}/voice_ref_v{NN}.{ext}` under `sheets/characters/<subject>/<look>/` (and 10 §1 tree shows `voice_ref_v01.wav` there).
  → `sheets/characters/<subject-slug>/<look-slug>/voice_ref_v{NN}.{ext}`, NN = next free 2-digit version in that folder. Spec outranks PLAN (AGENTS.md "Sources of truth"); DL-15 + 02 (`look.voice_ref_asset_id`) agree the ref is per look. Conflict reported to the parent: PLAN 5.01 Files/Acceptance should be corrected via `kine-spec-change` (PLAN wording only). `audio/voices/` stays unused in V1. Source: `docs/spec/10-storage-media.md` §1, §3. Applies to: 5.01a, 5.05.
- Q-5-14 [B] (5.01a) May a voice ref change on a locked look that shots use?
  → Yes. 04 § Look (sheet) lock makes only "sheet/description" immutable while used; the voice ref is not listed. A change writes a new versioned file + asset; the old asset is kept (takes reference it in `request_json`). Applies to: 5.01a. Cost if wrong: add a `locked` guard in one handler.
- Q-5-15 [B] (5.01a) Validation and errors.
  → Look's subject must be `kind='character'`; duration (ffprobe) must be 2–15 s inclusive; decodable audio stream required. Any violation → `invalid_request` with a user-readable message (09 taxonomy). Payload `{lookId, source: {kind:'recording', bytes: Uint8Array, mime: string} | {kind:'file', …as 2.07's upload transport…} | null}`; `null` clears `voice_ref_asset_id` (asset kept). Applies to: 5.01a, 5.01b. Cost if wrong: payload reshape in one schema file + two callers.
- Q-5-16 [B] (5.01b) Recording transport and limits.
  → Renderer records with `getUserMedia({audio:true})` + `MediaRecorder` (whatever container `MediaRecorder` produces), auto-stops at 15 s, refuses to send under 2 s, and sends the bytes in the `look.setVoiceRef` payload (`kind:'recording'`; a 15 s Opus clip is far below the 4 MB cap, 03 §1). The engine converts it (Q-5-3). Preview before saving plays from a `blob:` URL (allowed by `media-src … blob:`, 12 §3). Uploads use 2.07's file-pick transport. Applies to: 5.01b. Cost if wrong: renderer-only change.
- Q-5-17 [B] (5.01b, 5.05) How is recording tested without a microphone on CI?
  → The permission decision is a pure exported function in `security.ts`, unit-tested (allow only `media` + audio-only + app origin; deny video, deny other origins, deny everything else). The Playwright test replaces `navigator.mediaDevices.getUserMedia` in the page with a stream from a Web Audio `OscillatorNode` → `MediaStreamAudioDestinationNode` (`page.evaluate` before clicking Record). No Chromium fake-device switches (`--use-fake-device-for-media-stream` / `--use-fake-ui-for-media-stream` are UNVERIFIED and not needed). The real OS/permission path is covered by the "mic-real" gate (Q-5-1). Applies to: 5.01b, 5.05. Cost if wrong: one test file.
- Q-5-18 [B] (5.03b) Which shots get voice refs, in which order, and what if limits are exceeded?
  → Attach per 05 §7 only when the take's `generate_audio` is true (where the manifest declares that param). Speakers = distinct `ShotSpec.dialogue[].speakerSubjectId` (what the prompt actually says), ordered by first line; one ref per speaker = the voice ref of that speaker's `shot_look` look (fallback: Q-5-6). Refs get role `voice`, are ordered last (05 §6 step 1), tokens "Audio 1…n". No silent dropping: over-count / over-duration / over-size is reported by pre-flight (block, 5.03a), and the user removes refs in the form. Applies to: 5.03a, 5.03b. Cost if wrong: one function in `refs.ts`.
- Q-5-19 [A] (5.03b) Seedance payload for a voice ref.
  → `{ "type": "audio_url", "audio_url": { "url": "data:audio/wav;base64,<…>" }, "role": "reference_audio" }` (format = file format lowercase; per Q-5-3 every voice ref is WAV). Encoded in the existing data-URI worker (05 §7 "encodes data URIs in a worker thread"). Finalize (`finalizeFromDraft`) never includes `audio_url`. Source: `docs/research/2026-11-27/Q-S-4.md` §1–2; 05 §7, §10. Applies to: 5.03b.
- Q-5-12 [B] (5.01b, 5.04, 5.05) Dev flag.
  → Flag `settings.dev.flags.voices`. The mount points (SheetNode look row, overlay action/panel) render the slice-5 components unconditionally; each component reads the flag and returns `null` when off. 5.05 removes the flag reads from those slice-5 files only, so it touches no file another G3 task owns. Applies to: 5.01b, 5.04, 5.05. Cost if wrong: two lines per component.
- Q-5-13 [B] (5.03b) Does slice 5 edit the generation form?
  → No. 5.03b feeds voice refs through `refs.ts` (role `voice`, kind audio); the form's references list (3.04) renders whatever `refs.ts` returns. If the refresh finds the 3.04 list cannot show an audio ref, that is parked in `PLAN.md` Open items, not fixed here (the form is a G2/G3 hot spot: 4.02, 7.05). Acceptance is the request payload + the overlay's references list. Cost if wrong: one follow-up task on the form after Group B.
- Q-5-20 [B] (5.04) Voice compare design (spec open item UI-3, 13).
  → V1 has no waveform. Voice compare = for each `voice` ref in the take's request snapshot (`take.detail`), an `<audio src="app-media://p/<projectId>/<assetId>?v=original">` player next to the take player, with an A/B toggle (A = reference, B = take audio from the take's video element; switching pauses the other and keeps the take's playhead) and a speaker picker when several refs exist; a "Reject: voice" shortcut calls `take.reject {reason:'voice'}`. Waveforms would need a new engine peaks query (renderer cannot `fetch` `app-media://`, 03 §7) — left in UI-3. The parent updates UI-3 at verification. Applies to: 5.04. Cost if wrong: additive component later.
- Q-5-21 [B] (5.02, 5.03b) Source of "speaker has a dialogue line in the shot" for auto-attach.
  → `ShotSpec.dialogue` of the shot (the lines the prompt actually contains), not a separate query of `dialogue_line`. Under Q-5-2 option (a) the two are kept identical by the engine; under (b) ShotSpec is the source after split. Applies to: 5.03b. Cost if wrong: one function.
- Q-5-22 [B] (all) Media for audio assets in the renderer uses `?v=original` explicitly (03 §7 defines defaults only for video and images). Cost if wrong: URL string.

Parent answers (2026-11-28):

- Q-5-1 [C] ANSWERED (asked by Task 5.01b) Exact Electron / macOS API facts for mic access (PL-6): permission-request `details` field names (`mediaTypes`, requesting-origin field), whether `setPermissionCheckHandler` must also allow `media` for `getUserMedia` in Electron 45, macOS `systemPreferences.getMediaAccessStatus/askForMediaAccess('microphone')`, `NSMicrophoneUsageDescription` via electron-builder `mac.extendInfo`, hardened-runtime entitlement `com.apple.security.device.audio-input`.
  → ANSWERED 2026-11-28 (source `docs/research/2026-11-28/Q-5-1.md`; the parent adds these facts to 12 §3 with URLs):
    - `ses.setPermissionRequestHandler(handler(webContents, permission, callback, details))`; for `'media'`: `details.mediaTypes` (`'audio'`|`'video'`), `details.securityOrigin` (requesting origin), `details.requestingUrl`, `details.isMainFrame` (https://www.electronjs.org/docs/latest/api/session, https://www.electronjs.org/docs/latest/api/structures/media-access-permission-request).
    - `ses.setPermissionCheckHandler(handler(webContents, permission, requestingOrigin, details))`, `details.mediaType` (singular). Whether `getUserMedia` needs it is UNVERIFIED → implement **both**: allow only permission `'media'`, `mediaTypes` exactly `['audio']` (request) / `mediaType === 'audio'` (check), origin === app origin `app://kine` (dev origin only in dev builds, existing `isAppOrigin`), main frame; deny everything else.
    - macOS: `systemPreferences.getMediaAccessStatus('microphone')` → `not-determined`|`granted`|`denied`|`restricted`|`unknown`; `systemPreferences.askForMediaAccess('microphone')` → `Promise<boolean>` (macOS only; no prompt once denied) (https://www.electronjs.org/docs/latest/api/system-preferences).
    - Packaging (parent G0 edit on `main`, Q-GB-14, `apps/desktop/electron-builder.yml`): `mac.extendInfo.NSMicrophoneUsageDescription`; entitlement `com.apple.security.device.audio-input` (hardened runtime only — dropped by DL-30, below) (https://www.electron.build/docs/mac/, https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.device.audio-input).
    - Windows: only the global "Let desktop apps access your microphone" toggle; prompt behaviour UNVERIFIED.
    - `app` scheme is already registered `secure: true` (`apps/desktop/src/main/index.ts:20-22`, read 2026-11-28), so the secure-context question is moot.
    - **DL-30 (2026-11-28): no Developer ID, hardened runtime off, no notarization** → the `com.apple.security.device.audio-input` entitlement is **not** needed (it applies to hardened runtime) and is not added; `mac.extendInfo.NSMicrophoneUsageDescription` is still required for the macOS mic prompt.
    - **Named gate "mic-real" for 5.01b/5.05 (before slice-5 verification):** manual check that recording works on a packaged **ad-hoc-signed** macOS build (DL-30), plus Windows CI e2e green; covers the remaining UNVERIFIED items (check-handler need, Windows prompt, signed-build mic). Applies to: 5.01b, 5.05, G2 wave-prep, verification.
- Q-5-2 [D] ANSWERED (human 2026-11-28, DL-33) (asked by Task 5.02) Dialogue source of truth and editing path. Options: (a) `dialogue_line` rows are the truth, new commands `dialogue.create|update|delete|assign` + events `dialogue.upserted|removed` (spec 03 change), engine projects rows → `ShotSpec.dialogue`; (b) rows record extraction; after split `ShotSpec.dialogue` is the truth, edited through the existing form via `shot.update`, no new commands/events.
  → **(b)**: `ShotSpec.dialogue` is the source of truth after split, edited via `shot.update`; `dialogue_line` is the extraction record. No `dialogue.*` commands or events. Source: human 2026-11-28, DL-33. Speaker sub-question [B, parent]: `dialogue_line.speaker_subject_id` stays NOT NULL (02); slice 2 task 2.01 makes every dialogue speaker a character subject (parent tells planner 2); B.00 unchanged. Cost if wrong: low. Applies to: 5.02, 5.03b.
- Q-5-3 [B, parent] (asked by Task 5.01a) Voice-ref file normalisation and `.m4a`.
  → (a): every input (recording, `.m4a`, `.mp3`, `.wav`) is converted to WAV with `-c:a pcm_s16le -ar 48000` (`docs/spikes/S3.md:133`) and only the WAV is stored as `voice_ref_v{NN}.wav`; the original is not kept. Cost if wrong: low. Applies to: 5.01a, 5.01b, 5.03b.
- Q-5-4 [C] ANSWERED (asked by Task 5.03b) Where the "Audio N" token goes in a Seedance prompt, and whether PF-PROMPT requires it.
  → ANSWERED 2026-11-28 (source `docs/research/2026-11-28/Q-5-4.md`; parent writes the facts into 05 §3/§6 and 06 SE-6 as a fact correction; all "docs 2026-11-28, not exercised" until the Q-5-7 probe):
    - Token form `Audio n` (also `@Audio n`), numbered by audio upload order like images; asset IDs must not replace tokens (https://docs.byteplus.com/docs/en/modelark/seedance-2-5-prompt-guide.md, https://docs.byteplus.com/docs/en/modelark/seedance-2-0-prompt-guide.md).
    - Documented binding sentence, e.g. "Image 1 depicts the protagonist John and uses the voice timbre from Audio 1." Dialogue lines go inside `{}`; name the language before non-Chinese lines. The spec 05 §6 `<Name> says: "…" (delivery)` form is **not** the documented form.
    - Limits (https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md): wav|mp3, ≤15 MB per file, body ≤64 MB; count 2.5: 10, 2.5 flash: 5, 2.0: 3; per clip 2–30 s (2.5), 2–15 s (2.0); total ≤30 s (2.5), ≤15 s (2.0); flash durations UNVERIFIED. Base64 `data:audio/<lowercase fmt>;base64,…` accepted (large files discouraged); URL and `asset://` too. 2.5 accepts audio without images; 2.0 needs ≥1 image/video ref. `generate_audio` default true; effect of `false` on reference audio UNVERIFIED (Kine sends `true` whenever audio refs are attached — consistent with Q-5-18: refs are attached only when `generate_audio` is true).
    - **Formatter ruling [B, parent]** for 5.03b: per speaking character with a voice ref, one binding sentence `<Name> uses the voice timbre from Audio n.` (prefixed `Image k depicts <Name> and` when that character's look ref is attached, as in the guide); each dialogue line as `<Name> says in <Language>: {<text>}`, with delivery/parenthetical as a short preceding clause (e.g. `<Name>, whispering, says in English: {…}`). Exact template fixed in the formatter golden test. Cost if wrong: low (golden file). Language source: Q-5-27. PF-PROMPT checks that every `Audio n` token is present. Applies to: 5.03b.
- Q-5-5 [B, parent] (asked by Task 5.03a) Manifest schema has no audio-ref limit fields.
  → Add `refs.audio { minSec, maxSec, totalMaxSec, maxBytes, formats }` to `ModelManifest` (spec completion of 05 §4.1 required by DL-07; the parent edits 05 §4.1). Owner: 5.03a, editing `packages/schema/src/manifest.ts` (created by 1.16) in G2 — flagged for the Group B matrix. Applies to: 5.03a.
- Q-5-6 [D] ANSWERED (human 2026-11-28, DL-33) (asked by Tasks 5.03a, 5.03b) Speaker whose shot look has no voice ref. Options: (a) fall back to the most recently set voice ref on another look of the same character, plus new warn `PF-VOICE` "no voice reference; the model will invent a voice"; (b) warn only, no fallback; (c) neither.
  → **(a)**: fall back to the most recently set voice ref of another look of the same character, plus warn `PF-VOICE`. Source: human 2026-11-28, DL-33. Applies to: 5.03a, 5.03b.
- Q-5-7 [B, parent; amended by DL-32] (pre-release gate) Live audio-reference probe.
  → **DL-32 (2026-11-28): no BytePlus key yet, so this probe is a pre-release live check, not a gate before slice-5 verification.** Slice 5 verifies on docs + owner production evidence, with the audio values in `unverified[]`. Original ruling, kept for the probe's content: one Seedance task (480p, 4 s, one image + one WAV data-URI `reference_audio`) is added to the S1 live re-run scope (PL-4, within the ≤10-task cap) and is a **named gate before slice-5 verification**. Building proceeds against the docs; the Seedance 2.5 manifest lists the `refs.audio` values and the `audio_url` payload path in `unverified[]` until the probe passes. Timing follows K-3. Applies to: 5.03a, 5.03b, release checklist.
- Q-5-10 [A] (see above) confirmed by the parent: 10 §3 path wins; the parent fixes the PLAN 5.01 Files cell.
- Q-5-23 [B, parent; superseded by Q-GB-6/Q-GB-13] (Tasks 5.01b, 5.04; matrix) Overlay mount (5.04 vs 4.02) and SheetNode (5.01b vs 7.04) clashes are resolved by the Group B matrix planner. Preference: a convention-discovered overlay actions folder (one file per action, DL-22). Final (group-B.md): SheetNode has no clash (Q-GB-6); 5.04's action is `overlay/actions/VoiceCompareAction.tsx`, exporting `{ order, Action }`, in the folder B.01b provides if 3.20a lacks it; 5.04 makes no registry edit (Q-GB-13). Cost if wrong: one mount line.

- Q-5-27 [B, parent] ANSWERED 2026-11-28 (asked by Task 5.03b) Where does `<Language>` in `<Name> says in <Language>: {…}` come from? No spec field holds the dialogue language (02 `ProjectSettings`, 05 ShotSpec, 08 `script.extract` have none). Options: (a) a project setting `dialogueLanguage` in `ProjectSettings` (`project.settings_json`, zod only, no migration), default `"English"`, editable in project settings later; (b) `script.extract` returns a script language (08 schema change, slice-1/2 files); (c) omit the language clause (documented guidance says to name it for non-Chinese lines).
  → **(a)**: `ProjectSettings.dialogueLanguage: string`, default `"English"`, stored in `project.settings_json` (zod only, no migration); the parent edits 02. 5.03b adds the zod field (with default) and the formatter reads it. Cost if wrong: low. Applies to: 5.03b.

- Q-5-29 [A] (asked by Task 5.03b) Owner production evidence for Seedance refs. Source: owner production integration, 2026-11-28.
  → (1) Content item `{type:"audio_url", audio_url:{url}, role:"reference_audio"}` is used in production on 2.5, 2.5 flash, 2.0 and 2.0 fast (confirms Q-5-19's shape). (2) `asset://` audio refs are used in production. The **base64 data-URI** form Kine sends is still docs-only (Q-S-4 §1, Q-5-4) and stays in `unverified[]` until the pre-release check (Q-5-7). (3) **`omni_reference_task_type: "reference"` must be sent on the 2.5 family whenever reference items (image/video/audio `reference_*` roles) are present, else `InvalidParameter.TaskTypeConstraint`.** 5.03b's builder sets it in that case. Finalize still omits it (05 §10, SE-3). This replaces the manifest default `auto` (06 §3.1) for ref-mode requests; the parent records it as a fact correction in 06 §3.1. (4) Frame modes and reference modes cannot be mixed (confirms SE-1/PF-MODE; no change). **Matrix note: 6.02 (G3, frames on `seedance.ts`) must keep this behaviour: send `reference` only for ref mode, never on frame-mode payloads.** Applies to: 5.03b, 6.02.

- Q-5-30 [B, parent] Group B matrix rulings Q-GB-* accepted (`docs/plans/group-B.md`), binding here: Q-GB-1 (B.01a/B.01b seams on `main`), Q-GB-3 (5.03a owns only `preflight-audio.ts`), Q-GB-6, Q-GB-8 (flags are an open map; flag name `voices` only in slice-5 files), Q-GB-11 (5.03b owns `refs-voice.ts` + `seedance-audio.ts`, never `refs.ts`/`seedance.ts`; 5.03a owns no manifest file), Q-GB-9 (ProjectSettings field in B.01a), Q-GB-13 (`VoiceCompareAction.tsx`), Q-GB-14 (electron-builder in G0), Q-GB-20, Q-GB-21, Q-GB-22 (spec edits on `main` by the parent only), Q-GB-23 [A]: in first-frame mode voice refs are dropped together with look refs (frame and reference modes cannot be mixed: SE-1 + owner production integration, 2026-11-28; DL-34 frames win); the parent adds the clause to 06 SE-1. Slice 5's `resolveVoiceRefs` stays mode-agnostic; 6.02's `refs.ts` filter does the dropping.
- Q-5-31 [B, parent] Fixture folder = `packages/core/test/fixtures/byteplus/seedance-2-5/` (manifest `shortName`, 10 §3 "`model-short` = manifest `shortName` (e.g. `seedance-2-5`)"). Applies to: 5.03b. Note: `docs/plans/group-B.md` (matrix rows and Q-GB-24) still says `seedance-2-5/`; the parent aligns the matrix.

Planner rulings that follow from the answers:

- Q-5-24 [B] (5.01a) Asset fields for a converted voice ref: `kind='audio'`, `role='voice_ref'`, `origin='imported'` (user-supplied content; the converted file is the only copy, so no `parent_asset_id`), `mime='audio/wav'`, `codec='pcm_s16le'`, `container='wav'`. Cost if wrong: one field value.
- Q-5-25 [B] (5.03a) Seedance 2.5 `refs.audio` values: `minSec: 2`, `maxSec: 30`, `totalMaxSec: 30`, `formats: ['wav','mp3']` (06 SE-5/SE-6; Q-S-4 §1); `maxBytes: 15000000` ("<15 MB"; decimal MB is the stricter reading). Cost if wrong: one constant.
- Q-5-28 [B] (5.01b) When is the macOS OS prompt shown? → Inside the permission **request** handler: after the pure decision allows (`media`, audio-only, app origin, main frame), on macOS call `systemPreferences.getMediaAccessStatus('microphone')`; `granted` → `callback(true)`; `not-determined` → `callback(await systemPreferences.askForMediaAccess('microphone'))`; `denied`/`restricted`/`unknown` → `callback(false)`. Non-macOS → `callback(true)`. The renderer shows "Microphone access is off — enable it in system settings" when `getUserMedia` rejects. No new preload surface (03 §6 keeps `window.kine` as is). Cost if wrong: one function in `security.ts`.
- Q-5-26 [B] (5.02) A dialogue line whose speaker matches no subject (a 2.01 contract breach under Q-5-2) is not written into `ShotSpec.dialogue`; it is logged at `warn` with scene id and line id, and a unit test covers it. Cost if wrong: one branch.
- Q-5-11 [B] (5.01a/b) How does an uploaded file reach the engine?
  → The same way 2.07 `sheet.upload` does it (the spec doesn't define this). The refresh step writes the concrete payload variant into Q-5-15. Cost if wrong: one payload variant.

## Tasks

### Task 5.01a — Store character voice references (engine)

- **Implements:** `docs/spec/PLAN.md` 5.01 "Voice ref upload/record … WAV/MP3 2–15 s stored"; `docs/spec/03-api-contract.md` §3 `subject` namespace "`look.setVoiceRef`"; `docs/spec/02-domain-model.md` § look "`voice_ref_asset_id` | TEXT NULL | characters only (slice 5)"; `docs/spec/10-storage-media.md` §3 "Voice ref | `…/{look}/voice_ref_v{NN}.{ext}` | `voice_ref_v01.wav`"; 10 §4 "Imports | copy to `.part` in the destination folder (same volume) → verify size + sha256 → rename"; DL-15.
- **Exact values:** path/naming (10 §3, Q-5-10); asset fields per Q-5-24 (`kind='audio'`, `role='voice_ref'`, `origin='imported'`, `mime='audio/wav'`; 02 § asset); every input converted to WAV, original not kept (Q-5-3); duration 2–15 s (PLAN 5.01); transcode `-c:a pcm_s16le -ar 48000` (S3.md:133) with spawn rules of 10 §5; errors `invalid_request` (09); events `look.upserted`, `asset.updated` (03 §2); payload per Q-5-15.
- **Interfaces:** creates `LookSetVoiceRefPayload`/result zod in `packages/schema/src/commands/subject.ts`; handler `core/commands/<look ns>/setVoiceRef.ts` (directory per slice-2 layout); `core/media/voice-ref.ts` exporting `probeVoiceRef(path) → {durationMs, codec, container}` and `normaliseVoiceRef(src, dst)` (ffmpeg runner from 1.29). Consumes 2.07 upload transport, `storage/paths.ts`, asset creation.
- **Depends on:** B.00 (columns), slices 1–3 merged.
- **Owns:** `packages/schema/src/commands/subject.ts` (add one command), `packages/schema/src/commands/subject.test.ts` (or the existing test file for that namespace), `packages/core/src/commands/<look ns>/setVoiceRef.ts` + test (directory per the slice-2 layout, group-B.md matrix), `packages/core/src/media/voice-ref.ts` + `voice-ref.test.ts` (integration, real ffmpeg on lavfi `sine` input), test fixtures generated at test time (no binary files committed).
- **Needs deps:** none.
- **Files:** Owns + read: `core/commands/sheet/upload.ts` (2.07), `core/media/ffmpeg.ts` (1.29), `core/storage/paths.ts`, `core/storage/*` atomic helpers.
- **Steps:** (TDD) 1. failing schema round-trip test for the payload; 2. failing handler tests: rejects non-character look, rejects 1.5 s and 16 s clips, accepts 2 s/15 s, writes `voice_ref_v01.*` then `v02`, sets `look.voice_ref_asset_id`, emits `look.upserted`, idempotent replay by `commandId` emits nothing, `null` clears; 3. failing integration test for `probeVoiceRef`/`normaliseVoiceRef` on lavfi-generated WAV, MP3, M4A (AAC) and Opus-in-WebM inputs (Opus fixture via native `opus -strict -2`, `docs/spikes/S3.md:100`) → each yields a `pcm_s16le` 48 kHz `.wav`; 4. implement; 5. `pnpm verify`.
- **Acceptance:** `look.setVoiceRef` on a character look with a 2–15 s WAV or MP3 stores the converted file under `sheets/characters/<subject>/<look>/voice_ref_vNN.wav` (atomic), creates an `audio`/`voice_ref` asset in state `ready` with duration/mime/sha256, sets `look.voice_ref_asset_id`; out-of-range or non-character → `invalid_request`, nothing written; every input (recording, wav, mp3, m4a) is stored only as `voice_ref_vNN.wav`, PCM s16le 48 kHz.
- **Test:** `pnpm --filter @kine/schema test` and `pnpm --filter @kine/core test -- voice-ref set-voice-ref` (all pass); `pnpm verify` green.
- **Review:** light (no provider/keys/schema migration; protocol payload is additive).
- **Commit:** `feat(core): store character voice references`
- **Known questions:** Q-5-3, Q-5-10, Q-5-11, Q-5-14, Q-5-15, Q-5-24.

### Task 5.02 — Dialogue lines per shot

- **Implements:** PLAN 5.02 "Lines from extraction mapped to shots; editable"; 02 `dialogue_line(id, scene_id, shot_id NULL, speaker_subject_id, order_key, text, parenthetical)`; 08 §7 `script.extract` scene `dialogue[{speaker, text, parenthetical}]` and `scene.splitShots` `dialogueLineIds`; 05 §5 `ShotSpec.dialogue`; 03 §4 `scene.snapshot` returns "dialogue".
- **Exact values:** table/column names above; `ShotSpec.dialogue` item `{speakerSubjectId, line, delivery}` with `delivery ← parenthetical` (B: 02 has `parenthetical`, 05 has `delivery`; cost if wrong: one mapping line); fractional `order_key` (02 §1). Commands/events: **none** (Q-5-2 (b), DL-33) — lines are edited as `ShotSpec.dialogue` through the existing form (`shot.update`, 03 §3). Every speaker is a character subject (2.01, Q-5-2 sub-ruling); unmatched speakers per Q-5-26.
- **Interfaces:** `core/domain/dialogue.ts`: `resolveSpeaker(name, subjects) → subjectId | null` (case-insensitive, trims script extensions like `(V.O.)`, `(O.S.)`, `(CONT'D)` — B), `assignLinesToShots(splitResult)`, `dialogueForShot(shotId) → ShotSpec['dialogue']` (used once at split/writePrompts; afterwards `ShotSpec.dialogue` is the truth).
- **Depends on:** B.00; slices 1–3 (3.02 split handler, 3.03 writePrompts).
- **Owns:** `packages/core/src/domain/dialogue.ts` + `dialogue.test.ts`; edits to the split-shots result handler under `packages/core/src/commands/shot/` [file named at refresh] and `packages/core/src/llm/steps/write-prompts.ts` (only the dialogue-copy lines) — each only if the refresh shows 3.02/3.03 do not already map lines.
- **Needs deps:** none.
- **Files:** Owns + read: `core/llm/steps/script-extract.ts`, `core/llm/steps/split-shots.ts`, `schema/shotspec.ts`.
- **Steps:** (TDD) 1. refresh: record what 1.22/2.01/3.02/3.03 already do with dialogue (rows written? `shot_id` set? spec.dialogue copied from rows or LLM-written?) in the task brief; 2. failing tests for `resolveSpeaker` and `assignLinesToShots` (every extracted line ends up in exactly one shot of its scene or stays `shot_id NULL` when no shot claims it; unknown `dialogueLineIds` ignored and logged); 3. failing test: after split + writePrompts, `ShotSpec.dialogue` of each shot equals its lines in `order_key` order with speaker ids from rows (never LLM-invented speakers); 4. failing test: `shot.update` of `spec.dialogue` (edit text, delivery, speaker; remove a line) persists and the formatter output changes accordingly; unmatched speaker → skipped + warn (Q-5-26); 5. implement; 6. `pnpm verify`.
- **Acceptance:** for a fixture scene with 3 speakers and 6 lines split into 3 shots, each line is attached to its shot (`dialogue_line.shot_id`), `ShotSpec.dialogue` matches, `scene.snapshot` returns the lines; the user can edit a shot's dialogue (text, delivery, speaker, add/remove) through `ShotSpec.dialogue` in the existing form (Q-5-2 (b)), and the shot's formatted prompt reflects it.
- **Test:** `pnpm --filter @kine/core test -- dialogue` pass; `pnpm verify` green.
- **Review:** light.
- **Commit:** `feat: attach dialogue lines to shots`
- **Known questions:** Q-5-2, Q-5-21, Q-5-26.

### Task 5.01b — Upload and record voice references (renderer + mic permission)

- **Implements:** PLAN 5.01 "`desk/renderer/sheets/VoiceRef.tsx` … mic permission only for this"; 12 §3 "Permissions | `session.setPermissionRequestHandler`: deny all; allow `media` with `mediaTypes=['audio']` from app origin (voice recording, slice 5)"; 13 §4 `SheetNode` "per look … voice ref (slice 5)"; PRD §5 "voice reference clip (uploaded or recorded by the user), stored with their sheet".
- **Exact values:** permission name `media`; request handler `details.mediaTypes` exactly `['audio']`, `details.securityOrigin`, `details.isMainFrame`; check handler `(webContents, permission, requestingOrigin, details)` with `details.mediaType === 'audio'`; origin via existing `isAppOrigin(url, devUrl)` (`apps/desktop/src/main/security.ts:25-35`); macOS `systemPreferences.getMediaAccessStatus('microphone')` / `askForMediaAccess('microphone')` per Q-5-28 (all Q-5-1, sources there); recording limits 2–15 s (Q-5-16); flag `settings.dev.flags.voices` (Q-5-12); media URL `app-media://p/<projectId>/<assetId>?v=original` (03 §7, Q-5-22).
- **Interfaces:** `security.ts`: `export function mediaRequestAllowed(permission: string, details: {mediaTypes?: string[]; securityOrigin?: string; isMainFrame?: boolean}, devUrl?: string): boolean` and `export function mediaCheckAllowed(permission: string, requestingOrigin: string, details: {mediaType?: string; isMainFrame?: boolean}, devUrl?: string): boolean`; `applySecurityHandlers` installs both `setPermissionRequestHandler` (with the macOS OS-prompt step of Q-5-28, platform and `systemPreferences` injected for tests) and `setPermissionCheckHandler`. Renderer: `VoiceRef({lookId})` (upload button, Record/Stop with countdown, preview, Save, Remove, current ref player); hidden for non-character subjects.
- **Depends on:** 5.01a; Q-5-1 (answered 2026-11-28).
- **Owns:** `apps/desktop/src/main/security.ts`, `apps/desktop/src/main/security.test.ts`, `apps/desktop/src/renderer/sheets/VoiceRef.tsx` (+ `VoiceRef.test.tsx` if renderer vitest exists), `apps/desktop/src/renderer/sheets/useVoiceRecorder.ts`, `apps/desktop/src/renderer/nodes/SheetNode.tsx` (one mount line in the look row), `apps/desktop/e2e/voice-ref.spec.ts`. Not owned: `electron-builder.yml` (`mac.extendInfo.NSMicrophoneUsageDescription`) is the parent's G0 edit on `main` (Q-GB-14); no entitlement (DL-30).
- **Needs deps:** none.
- **Files:** Owns + read: `apps/desktop/src/main/index.ts:25-47` (devUrl, handler wiring), store selectors for looks/subjects/assets.
- **Steps:** 1. failing unit tests for `mediaRequestAllowed`/`mediaCheckAllowed`: allow `media` + audio-only + `app://kine` + main frame; deny `['video']`, `['audio','video']`, `mediaType 'video'`, sub-frames, foreign origin, dev origin only when `devUrl` set, every other permission (existing deny-all assertions stay); macOS status matrix of Q-5-28 with a fake `systemPreferences`; 2. wire both handlers in `applySecurityHandlers`; 3. `useVoiceRecorder` (MediaRecorder, 15 s auto-stop, min 2 s) + `VoiceRef` UI behind the flag; 4. Playwright spec: flag on, upload a lavfi WAV fixture → ref shown and playable; stubbed `getUserMedia` (Q-5-17) record 3 s → Save → `voice_ref_v02` asset; 1 s recording → Save disabled; a prop subject shows no voice ref control; 5. `pnpm verify` + `pnpm --filter @kine/desktop e2e -- voice-ref`.
- **Acceptance:** request and check handlers grant only audio-only `media` from the app origin's main frame and deny everything else (unit); macOS asks the OS only when status is `not-determined` (unit); the sheet look row of a character shows the voice ref control (flag on), upload and record both store a ref via `look.setVoiceRef`; non-character subjects show none.
- **Test:** `pnpm --filter @kine/desktop test -- security` pass; `pnpm --filter @kine/desktop e2e -- voice-ref.spec.ts` pass on mac (+ Windows CI); `pnpm verify` green.
- **Review:** **full** (security: permission handler).
- **Commit:** `feat(desktop): upload and record character voice references`
- **Known questions:** Q-5-1 (answered; "mic-real" gate before verification), Q-5-28, Q-5-3, Q-5-12, Q-5-16, Q-5-17, Q-5-22, Q-5-23.

### Task 5.03a — Audio reference limits in manifest and pre-flight

- **Implements:** 06 §3.1 SE-6 "Audio refs: wav/mp3 ≤15 MB, each 2–30 s (2.5) / 2–15 s (2.0), totals as video"; SE-5 total ≤30 s (2.5); 06 §1 row 12 audios = 10; 05 §9 PF-REFS "Ref counts ≤ … audios … byte sizes within limits" (block), PF-AUDIO (warn); DL-07/DL-08 (limits live in the manifest).
- **Exact values:** Seedance 2.5: `refs.audios = 10` (06 §1), per-file 2–30 s, total ≤30 s, ≤15 MB each, formats wav/mp3 (06 SE-6; Q-S-4 §1); manifest field `refs.audio { minSec, maxSec, totalMaxSec, maxBytes, formats }` (Q-5-5) with Seedance 2.5 values `{minSec: 2, maxSec: 30, totalMaxSec: 30, maxBytes: 15000000, formats: ['wav','mp3']}` (Q-5-25); list the `refs.audio` paths and the audio data-URI transport in the manifest's `unverified[]` until the pre-release live check (Q-5-7, DL-32) (06 intro: "Values marked UNVERIFIED go into `manifest.unverified[]`"). PF-VOICE warn "no voice reference; the model will invent a voice" (Q-5-6 (a), DL-33).
- **Interfaces:** reads `ModelManifest.capabilities.refs.audio` (added by B.01a, Q-5-5) and fills `audioRefIssues(ctx) → PreflightIssue[]` in `core/domain/preflight-audio.ts` (B.01a stub, already called from `preflight.ts`); `preflight.ts` gains audio checks reading only manifest values (no literals): count, per-file duration, total duration, per-file bytes, format; issue ids `PF-REFS` (block) and `PF-VOICE` (warn; Q-5-6 (a), fired when a speaker gets no voice ref even after fallback).
- **Depends on:** B.01a (on `main`); slices 1–3; Q-5-5, Q-5-6 answered (Q-GB-3, Q-GB-11).
- **Owns:** `packages/core/src/domain/preflight-audio.ts` + `preflight-audio.test.ts` only (Q-GB-3). The `manifest.ts` field and the `seedance-2-5.ts` values and `unverified[]` entries are B.01a's (Q-GB-11); `preflight.ts` is not edited.
- **Needs deps:** none.
- **Files:** Owns + read: 05 §4.1, 06 §3.1.
- **Steps:** (TDD) 1. refresh: confirm B.01a's `refs.audio` values and `unverified[]` entries are on `main` (else `NEEDS_CONTEXT`); 2. failing `preflight-audio` tests: 10 refs × 3 s OK; 11 refs → block; 3 refs × 12 s (36 s) → block; a 1.5 s ref → block; a 16 MB ref → block; dialogue + `nativeAudio='none'` → PF-AUDIO warn (existing or new); speaker without any voice ref → PF-VOICE warn; `Audio n` token check only if PF-PROMPT does not already check every token generically (Q-GB-3); 3. implement; 4. `pnpm verify`.
- **Acceptance:** pre-flight blocks any Seedance 2.5 request whose audio refs exceed count 10, total 30 s, per-file 2–30 s or 15 MB, with values read from the manifest only.
- **Test:** `pnpm --filter @kine/core test -- preflight-audio` pass, existing `preflight` tests unchanged; `pnpm verify` green.
- **Review:** full (pre-flight of a provider request).
- **Commit:** `feat(core): enforce audio reference limits`
- **Known questions:** Q-5-5, Q-5-6, Q-5-7, Q-5-18, Q-5-25, Q-5-30.

### Task 5.03b — Send voice references to native-audio models

- **Implements:** PLAN 5.03 "Speaking characters' refs attached within limits (2.5: ≤10, total ≤30 s)"; 05 §7 voice ref row; 05 §6 steps 1–3 (order, "Audio 1" tokens, dialogue section); 05 §10 finalize omits refs; 14 §4 request goldens.
- **Exact values:** content item `{type:"audio_url", audio_url:{url:"data:audio/wav;base64,…"}, role:"reference_audio"}` (Q-5-19); ref role `voice` (05 §5); token text `Audio <n>` numbered by audio order (Q-5-4); prompt text per the Q-5-4 formatter ruling (binding sentence + `<Name> says in <Language>: {<text>}`), language from `ProjectSettings.dialogueLanguage` (default `"English"`, Q-5-27); `omni_reference_task_type: "reference"` whenever reference items are present, omitted on finalize (Q-5-29); `generate_audio: true` whenever voice refs are attached (Q-5-4); attach conditions (05 §7, Q-5-18); fixtures `packages/core/test/fixtures/byteplus/seedance-2-5/<scenario>.json` (Q-5-31) with base64 redacted as `<B64:sha256>` (14 §4).
- **Interfaces:** fills B.01a stubs: `resolveVoiceRefs(...)` in `core/domain/refs-voice.ts` returns `ResolvedRef[]` with `role:'voice'`, `kind:'audio'`, `assetId`, `subjectId`, `lookId` (appended last by `refs.ts`); `audioContentItems(refs)` and `referenceTaskType(content)` in `core/providers/byteplus/seedance-audio.ts` (merged by `seedance.ts`'s payload builder) — `audioContentItems` maps role `voice` → `audio_url` items, `referenceTaskType` returns `{omni_reference_task_type:'reference'}` iff any `reference_*` item is present on a 2.5-family manifest, else `{}` (Q-5-29, Q-GB-11); formatter dialogue section emits audio tokens per Q-5-4; take `request_json.refs` records voice refs with asset IDs (02 § take).
- **Depends on:** B.01a (stubs, `dialogueLanguage`, on `main`); 5.01a (asset shape), 5.02 (ShotSpec.dialogue speakers); Q-5-4 (answered 2026-11-28); Q-5-27 (answered); Q-5-6 (a): fallback to the most recently set voice ref on another look of the same character. Runs parallel with 5.03a: no import between them (pre-flight reads the ref list shape that already exists; 5.03b adds entries of an existing role).
- **Owns:** `packages/core/src/domain/refs-voice.ts` + `refs-voice.test.ts`, `packages/core/src/providers/byteplus/seedance-audio.ts` + `seedance-audio.contract.test.ts`, the formatter dialogue section in `packages/core/src/providers/format/` (3.01's `sections.ts` or per refresh) + its golden, fixtures `packages/core/test/fixtures/byteplus/seedance-2-5/{voice-refs-two-speakers,voice-refs-generate-audio-off,finalize-with-voice-draft}.json` (Q-5-31). **Must not edit** `refs.ts`, `seedance.ts`, `seedance-2-5.ts`, `manifest.ts` or the ProjectSettings zod file (B.01a's; Q-GB-9, Q-GB-11).
- **Needs deps:** none.
- **Files:** Owns + read: `schema/shotspec.ts`, `core/providers/byteplus/models/seedance-2-5.ts`.
- **Steps:** (TDD) 1. failing `refs-voice.test.ts`: shot with two speakers (one line each) + locked looks with voice refs → two voice refs after images, in first-line order; speaker without line → none; `generate_audio=false` → none; manifest with `refs.audios=0` or `nativeAudio='none'` → none; speaker's shot look has no voice ref but another look of the same character does → that one (most recently set) is used (Q-5-6 a); 2. failing request golden: Seedance 2.5 body has `audio_url` items with `role:"reference_audio"` after image items, prompt contains, per speaker, `<Name> uses the voice timbre from Audio n.` (with the `Image k depicts <Name> and` prefix when the look ref is attached) and each line as `<Name> says in English: {…}` (delivery as a preceding clause); PF-PROMPT fails if an `Audio n` token is missing; ref-mode body carries `"omni_reference_task_type": "reference"`, a text-only body does not change from the 1.26 golden; finalize body has no `audio_url` and no `omni_reference_task_type`; 3. implement inside the stub files (data URI via the existing worker); all pre-existing Seedance goldens pass byte-for-byte; 4. `pnpm verify`.
- **Acceptance:** a Seedance 2.5 standard/draft request for a shot where two characters speak carries exactly their two voice refs as `audio_url`/`reference_audio` items (golden equal), the prompt references them per Q-5-4, `take.request_json` lists them with role `voice` and asset IDs, finalize never resends them.
- **Test:** `pnpm --filter @kine/core test -- refs-voice seedance-audio seedance format` (new + existing contract and golden suites) pass; `pnpm verify` green.
- **Review:** **full** (provider adapter).
- **Commit:** `feat: send voice references to native-audio models`
- **Known questions:** Q-5-3, Q-5-4, Q-5-27, Q-5-29, Q-5-30, Q-5-31, Q-5-6, Q-5-7, Q-5-13, Q-5-18, Q-5-19, Q-5-21.

### Task 5.04 — Compare take voice with reference in the overlay

- **Implements:** PLAN 5.04 "A/B reference vs take audio; 'voice' reject reason"; 13 §6 "keyframes and dialogue audio" (right panel), "Reject (reason: face, action, camera, lighting, voice, other + note)", "Voice compare (slice 5)", "Data source | `take.detail` query only"; PRD §5 "compare a take's voice against the reference. A drifting voice is a rejection reason".
- **Exact values:** `take.reject {reason:'voice'}` (03 §3; 02 § take); `app-media://p/<projectId>/<assetId>?v=original` for the ref, take audio from the overlay's existing video element (proxy carries AAC 128 kbps stereo, 10 §5); design per Q-5-20; flag per Q-5-12.
- **Interfaces:** `VoiceCompare({takeId})` reading `take.detail` refs with role `voice`; speaker picker; A/B toggle; "Reject: voice" button.
- **Depends on:** B.01b overlay actions folder (on `main`, cond.); 5.01a (voice_ref assets exist); spec ref shape (05 §5 role `voice`) — not on 5.03b's code.
- **Owns:** `apps/desktop/src/renderer/overlay/voice/VoiceCompare.tsx`, `apps/desktop/src/renderer/overlay/voice/useAbPlayback.ts` (+ tests), `apps/desktop/src/renderer/overlay/actions/VoiceCompareAction.tsx` (exports `{ order, Action }`; no registry edit, Q-GB-13), `apps/desktop/e2e/voice-compare.spec.ts`.
- **Needs deps:** none.
- **Files:** Owns + read: `desk/renderer/overlay/*` (3.20), store take/asset selectors.
- **Steps:** 1. failing unit test for `useAbPlayback` (switching pauses the other, take playhead kept); 2. component + `VoiceCompareAction.tsx` (flag-gated inside the component); 3. Playwright: seeded take whose request snapshot has one voice ref (fake provider returns an MP4 with a `sine` audio track) → overlay shows Voice compare, A plays the ref, B plays the take, "Reject: voice" sets `reject_reason='voice'`; take without voice refs → control hidden; 4. `pnpm verify`.
- **Acceptance:** in the overlay of a take generated with voice refs, the user can switch between reference and take audio per speaker and reject with reason `voice`; takes without voice refs show no compare control.
- **Test:** `pnpm --filter @kine/desktop test -- voice`; `pnpm --filter @kine/desktop e2e -- voice-compare.spec.ts` pass; `pnpm verify` green.
- **Review:** light.
- **Commit:** `feat(desktop): compare take voice with reference`
- **Known questions:** Q-5-12, Q-5-20, Q-5-22, Q-5-23.

### Task 5.05 — Slice e2e: voices

- **Implements:** 14 §7 scenario "Voice ref attached as audio reference | 5"; PLAN § Rules (flags removed by the end of the slice).
- **Exact values:** fake provider + fake `claude` (14 §7); `KINE_USER_DATA` per test; Seedance 2.5 request body assertions per Q-5-19; flag `voices` removed (Q-5-12).
- **Interfaces:** none new.
- **Depends on:** 5.01a, 5.01b, 5.02, 5.03a, 5.03b, 5.04; B.01b fake-provider request recording (on `main`).
- **Owns:** `apps/desktop/e2e/voices.spec.ts`; never the e2e fake provider or shared slice 1–3 helpers (Q-GB-21, Q-GB-26); flag-read removal in `apps/desktop/src/renderer/sheets/VoiceRef.tsx` and `apps/desktop/src/renderer/overlay/voice/VoiceCompare.tsx`; e2e fixtures under `apps/desktop/e2e/fixtures/voices/` (generated at test time where possible).
- **Needs deps:** none.
- **Steps:** 1. scenario: script with two speaking characters (fake `claude` extract/split/writePrompts fixtures) → lock looks → upload a voice ref for A, record one for B (stubbed mic) → generate the shot on Seedance 2.5 → assert the fake server received `audio_url` items with `role:"reference_audio"` for both speakers and the dialogue in the prompt → take ready → overlay voice compare visible → reject with `voice`; 2. remove the flag reads; 3. run on mac + Windows CI.
- **Acceptance:** the scenario passes end to end with the flag removed; `grep -rn "flags.voices" apps packages` returns nothing.
- **Test:** `pnpm --filter @kine/desktop e2e -- voices.spec.ts` pass (mac + Windows CI); `pnpm verify` green.
- **Review:** light.
- **Commit:** `test(e2e): cover voices`
- **Known questions:** Q-5-1 "mic-real" gate (packaged ad-hoc mac manual check + Windows CI e2e, DL-30); Q-5-7 is pre-release only (DL-32), Q-5-12, Q-5-17.
