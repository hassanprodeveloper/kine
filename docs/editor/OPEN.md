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
| A-E0-1 | Upstream commit to port from is pinned in E0-T01 (latest `opencut-classic` main at that time) and recorded here. | design doc |
| A-E1-1 | The editor project is stored by the engine as one JSON document per film plus a schema version; migrations are written from version 1. | design doc |
| A-E2-1 | A shot that has no ready take gets a placeholder slot of the shot's `duration_sec`. | design doc |

## 3. UNVERIFIED external facts

| Fact | Needed by | Resolved by |
|---|---|---|
| Freesound search endpoint, token auth, rate limit, licence field values, preview URL terms | E5 | `kine-researcher` (`kine-external-facts`) before E5 code |
| mediabunny API surface used (probe, thumbnails, demux) | E1 | builder reads the pinned package types; contract test |
| opencut-wasm API and WebGPU requirements | E7 | spike E7-T01 |
