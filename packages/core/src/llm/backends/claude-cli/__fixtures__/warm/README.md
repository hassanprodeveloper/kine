# Warm-session fixtures

This folder receives the owner's `--record` output from `scripts/spikes/film-brain-warm.sh` (`<run>-<turn>.json`, 15 files, sanitized: `$HOME` is `<home>`, session ids are `<session-a|b|c>`, `uuid` and `request_id` fields are left out).

No file here exists until the owner runs the script (`docs/spikes/film-brain-warm.md`).

Files are shape references for FB2-T02. Tests must not read numbers from synthetic data as measurements (`docs/film-brain/CONVENTIONS.md` "Grounding"); the stub in `packages/core/test/fixtures/claude-cli/warm/` is synthetic.
