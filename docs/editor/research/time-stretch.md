# Time-stretch library licence: soundtouchjs (checked 2026-12-11)

Kine allows only MIT/Apache/BSD/ISC/MPL in production dependencies.

| Fact | Value | Source |
|---|---|---|
| npm `soundtouchjs` latest | 0.3.0, licence `LGPL-2.1` (every version listed in the registry shows `LGPL-2.1`) | https://registry.npmjs.org/soundtouchjs/latest , https://registry.npmjs.org/soundtouchjs |
| Repository | https://github.com/cutterbl/SoundTouchJS (default branch `master`) | registry `repository.url`: `git+https://github.com/cutterbl/SoundTouchJS.git` |
| Repo licence today | MPL-2.0. README: "MPL-2.0 — see LICENSE for details." and "With significant rewrites, we have now moved off of the LGPL to the MPL-2.0" | https://github.com/cutterbl/SoundTouchJS |
| Repo LICENSE file | "Mozilla Public License Version 2.0" / "1. Each file in this project is licensed under the terms of the Mozilla Public License, v. 2.0." | https://raw.githubusercontent.com/cutterbl/SoundTouchJS/master/LICENSE |
| New scoped packages | `@soundtouchjs/core` 2.1.1 `MPL-2.0` (one dependency, `@soundtouchjs/interpolation-strategy-lanczos` 2.1.1); `@soundtouchjs/audio-worklet` 2.1.1 `MPL-2.0` (depends on core, worklet-base, interpolation-strategy-lanczos); 11 packages in the repo | https://registry.npmjs.org/@soundtouchjs/core/latest , https://registry.npmjs.org/@soundtouchjs/audio-worklet/latest , https://github.com/cutterbl/SoundTouchJS |

## Verdict (item 4): CONFIRMED, with a split result

- The unscoped npm package `soundtouchjs` (latest 0.3.0) is **LGPL-2.1**. For Kine that is a **blocker**: LGPL is not on the allowed list.
- The upstream repo has moved to **MPL-2.0**, but that change ships in the scoped `@soundtouchjs/*` packages (2.1.1), not in `soundtouchjs`. MPL-2.0 is allowed.
- Do not install `soundtouchjs`. If upstream SoundTouch time-stretch is wanted, the candidate is `@soundtouchjs/core` and `@soundtouchjs/audio-worklet`.

## UNVERIFIED
- Licences of the other scoped packages (worklet-base, interpolation-strategy-lanczos, stretch-phase-vocoder, etc.): only core and audio-worklet were read on the registry. The repo LICENSE says each file in the project is MPL-2.0, but each package's own `license` field was not read.
- Whether the npm.com page for `soundtouchjs` states the same: npmjs.com returned HTTP 403 to the fetch tool. The npm registry JSON (npm's own API) was used instead.
- The registry output for the full version list was truncated after 0.2.0; the 0.2.x entries were not seen, only "every version shown" is LGPL-2.1.
- Whether the MPL-2.0 packages meet A-E5-7 on quality (pitch-keeping, offline render): not a licence fact; not assessed. README mentions `processOffline()` in `@soundtouchjs/audio-worklet` for rendering an AudioBuffer without a live audio device.
- Note: the `kine-researcher` gave no recommendation; choice is the parent's.
