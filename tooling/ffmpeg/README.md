# tooling/ffmpeg

LGPL FFmpeg builds (spike S3.1; findings in `docs/spikes/S3.md`).

- `build-mac.sh <arm64|x86_64> [--no-asm] [--no-vpx]`: builds libvpx (unless `--no-vpx`, or no `pkg-config`) and FFmpeg 9.1 from pinned, SHA-256-verified tarballs. Output: `${KINE_FFMPEG_PREFIX:-$KINE_SPIKE_OUT/ffmpeg/darwin-<x64|arm64>}` with `buildconf.txt`, `encoders.txt`, `LICENSE.ffmpeg.txt`, `SOURCE.txt`. `KINE_SPIKE_OUT` defaults to `<repo>/.spike-out` (gitignored).
- `check-lgpl.sh <ffmpeg>`: fails on `--enable-gpl|nonfree|version3` in `-buildconf` or a non-LGPL `-L`; checks the required encoders.
- `.github/workflows/ffmpeg.yml`: `mac-arm64`, `mac-x64`, `win-x64` jobs (manual + nightly). To run later: trigger the workflow (`workflow_dispatch`).
