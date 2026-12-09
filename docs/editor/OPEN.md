# Editor open questions

## 1. Questions (defaults apply until the owner rules)

| ID | Question | Default |
|---|---|---|
| Q-E0-1 | Does enabling the editor change the `active-plan` file? | No. `docs/process/active-plan` stays on the UI-kit plan until the owner switches it; run this plan with an explicit plan argument or after the switch. |
| Q-E5-1 | Is a Freesound API key supplied by the user or by Kine? | By the user (vault, like provider keys). Without a key the library tab explains how to add one; local import still works. |
| Q-E7-1 | Is WebGPU/WebGL available in the shipped Electron build for opencut-wasm? | Spike in E7-T01; fall back to the canvas renderer if not. |

## 2. Assumptions

| ID | Assumption | Source |
|---|---|---|
| A-E0-1 | Upstream commit to port from is pinned in E0-T01 (latest `opencut-classic` main at that time) and recorded here. | `cf5e79e919144200294fb9fed22a222592a0aeea`, 2026-05-17T18:07:21+02:00, `licenses/opencut-classic/README.md` |
| A-E1-1 | The editor project is stored by the engine as one JSON document per film plus a schema version; migrations are written from version 1. | design doc |
| A-E0-2 | E0-T01 gets the upstream by `git clone https://github.com/opencut-app/opencut-classic out/upstream/opencut-classic` (a source checkout into gitignored `out/`, like a package install, not a web lookup) and pins `HEAD`. If the clone fails the card stops BLOCKED and the parent supplies a checkout. | E0 cut; README § Resources ("the parent points at the pinned checkout") |
| A-E0-3 | `THIRD_PARTY` for copied OpenCut code = `licenses/opencut-classic/LICENSE` (verbatim upstream MIT text) + `licenses/opencut-classic/README.md` (SHA, paths per slice, per-file copy log every porting card appends to) + one line in the `notices.mjs` head. `licenses/THIRD_PARTY_NOTICES.txt` is generated and covers npm packages only. | E0 cut; precedent `R/ui/kit/LICENSE`, spec 15 §8 |
| A-E0-4 | Library versions are pinned exact at build time (`pnpm view`). If `opencut-wasm` is not on npm or is not MIT, E0-T02 adds mediabunny only and E7-T01 sources opencut-wasm. | E0 cut; DL-134 (5) |
| A-E0-5 | `editor_project` document v1: tracks `{main, overlay[], audio[]}`, elements `video\|image\|audio\|text` with `startTime/duration/trimStart/trimEnd` in ticks, `origin` on every element, source link on `video`, markers. It has no fps field; the fps is read from the project's `timelineFps` (default 24). Later slices add fields by bumping `version`. | E0 cut; design § Data model, CONVENTIONS |
| A-E0-6 | Storage is a single-row table `editor_project (id='editor', version, doc_json, rev, updated_at)` in the film's project DB, migration 0024. A missing row reads as the empty project at rev 0. | E0 cut; A-E1-1 |
| A-E0-7 | `editor.save {project, baseRev, origin}` refuses a stale `baseRev` (`stale_rev:`) and any non-ready or unknown asset (`asset_not_ready:`). Meta is safe, no approval, reversible, spend none. | E0 cut; CONVENTIONS (ready assets only) |
| A-E0-8 | `editor.updated` carries `{rev, origin}` only, never the document (03 §2 patch rule). The renderer refetches `editor.get`. | E0 cut; 03 §2 |
| A-E0-9 | The editor view is the third `ViewSwitch` item "Editor". In the editor view the switch moves into the editor toolbar. Entering the editor clears the selection so the right slot is empty. Sizes: Media 240 px (Outline width), Properties 320 px (inspector width), Timeline `minmax(200px, 35%)`. The Outline "Video editor" row opens the editor instead of panning. | E0 cut; 13-ui `:11`, `:99` |
| A-E0-10 | "Open editor" is enabled once the film has at least one selected take (the Film node's clip count, `filmKey`). The node sub reads `<clips> clips · <scenes> scenes`. The static `canvas-full-pipeline` fixture keeps the handoff's planned node; only the live node changes (precedent U13-T01). | E0 cut; 13-ui `:99` |
| A-E0-11 | `docs/editor/` has no `DESIGN-CHECKS.md`; builders use `docs/ui-kit/DESIGN-CHECKS.md` and `docs/ui-kit/CONVENTIONS.md` § Shots, copying shots into `docs/editor/verification/<ID>-shots/`. Q-E0-1 is moot: `docs/process/active-plan` already names `docs/editor` (commit 7cf3a681). | E0 cut |
| A-E2-1 | A shot that has no ready take gets a placeholder slot of the shot's `duration_sec`. | design doc |

## 3. UNVERIFIED external facts

| Fact | Needed by | Resolved by |
|---|---|---|
| Freesound search endpoint, token auth, rate limit, licence field values, preview URL terms | E5 | `kine-researcher` (`kine-external-facts`) before E5 code |
| mediabunny API surface used (probe, thumbnails, demux) | E1 | builder reads the pinned package types; contract test |
| opencut-wasm API and WebGPU requirements | E7 | spike E7-T01 |
