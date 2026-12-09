# Editor conventions (every task)

Abbreviations are defined in `README.md`. Derived from `docs/ui-kit/CONVENTIONS.md` (kit, spacing, feel, tests, shots, commits); where this file is silent, that file applies. Commit scope is `editor`: `<type>(editor): <task-id> <title>`.

## Architecture (DL-134)

- Pure editor logic with no DOM (timeline model, commands, assembly plan, reconciler, snapping math) lives in `CE/` and is tested first (superpowers `test-driven-development`). `packages/core` imports neither `electron` nor `react`.
- Canvas, WebAudio, WebCodecs, `<video>` and mediabunny live in `RE/`. The renderer reaches the engine only through typed commands, queries and events; media only through `app-media://p/<projectId>/<assetId>`.
- Time is integer `MediaTime` ticks (120 000 per second). Frame rate comes from the project's `timelineFps`. Never store float seconds in the editor project.
- Media elements reference Kine asset ids. Every auto-assembled clip stores `{ shotId, cardId, takeId, assetId }` and `origin: 'auto' | 'user'`; the first user edit sets `origin: 'user'`.
- Auto (sync) commands are tagged `origin:auto`, batched per store frame, and never enter the user's undo stack.
- Only `asset.state = ready` assets are placed on the timeline (the protocol returns 404 otherwise).

## Porting rules

- Copy from the pinned `opencut-classic` commit only the files a card cites. Keep the MIT header and add the file to `THIRD_PARTY`. Record in the card's report which upstream path each file came from and what was changed.
- Do not copy Next.js, auth, DB, Radix, Tailwind, OPFS or IndexedDB code. Storage goes through the engine; UI uses `K/` components (DL-128).
- mediabunny and opencut-wasm are used unmodified. A patch is a stop-and-ask.

## Performance and safety

- Playback must hold 24 fps preview on the fixtures film; the A/V clock is the audio clock.
- Export never buffers the whole file in memory.
- No network call from the editor except the Freesound search (E5), made from the main process with the vault key; transcription models download only on explicit user action.

## Tests

- Core logic: unit tests first, in `packages/core`. UI: behavior specs on role and name selectors with the kit helpers. Never launch Electron; check on the fixtures server. A "done" claim quotes the command and its output.
