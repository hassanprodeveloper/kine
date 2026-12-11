# E5 drift sweep

Checked the E5 spec sentences (03 `editor`, `editor.get`, `editor.waveform`, `editor.saveWaveform`, `sound`, `media`, host RPC; 02 asset role `waveform`; 09 Freesound rows; 10 waveform and imports; 12 Freesound and allowlist; 13 `editor` row Audio, Speed, Waveform, Sounds) against `packages/schema`, `packages/core`, `apps/desktop`.

Changes:
- `docs/spec/03-api-contract.md`, `editor.get` row: `retime` is now `{rate 0.01..5, maintainPitch?: boolean}` (`EditorRetimeSchema`); `maintainPitch` (E5-T04c) was missing.

No `path:line` citations in E5 sentences; no unbuilt promises found, so PLAN.md is unchanged.
