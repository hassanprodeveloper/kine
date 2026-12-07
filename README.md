# Kine

Kine is an open-source desktop AI film studio: script → shots → export. It runs on your computer, uses your own provider keys and your own Claude Code account, and keeps your films in a folder you can see.

[![Watch the Kine intro (40 s, narrated)](docs/media/kine-intro-poster.jpg)](docs/media/kine-intro.mp4)

**Download:** [macOS (Apple Silicon and Intel) and Windows installers](https://github.com/hassanprodeveloper/kine/releases/latest) · MIT licensed

## What Kine does

- Turns a script into scenes, shots and a finished film, from 20 minutes to 2 hours.
- Keeps characters the same in every shot with reusable character sheets.
- Works with BytePlus (Seedance, Seedream), Kling, MiniMax, Google Gemini and OpenAI image models, using your own keys.
- Writes with the Claude Code CLI you already have.
- Exports clips with an EDL / FCPXML timeline, and imports, previews and exports MOV including ProRes.

## What leaves your machine

Kine has no server. Nothing is sent to the people who make Kine: no telemetry, no crash uploads. Your prompts and media do go to the services you pick, as in this table:

| Destination | What is sent | When |
|---|---|---|
| Image/video providers (BytePlus, Kling, MiniMax, OpenAI, Google) | prompts, reference images/videos/audio, settings | each generation / identity registration |
| Anthropic (through the user's own Claude Code CLI and their account) | script text, film context, shot specs, skills, sheet images and draft frames read by Claude | each LLM step |
| Kine authors | **nothing** — no server, no telemetry, no crash uploads | never |

Provider keys are kept in your operating system's protected storage (macOS Keychain; Windows DPAPI). On Windows, DPAPI protects keys from other users, but not from other apps running as the same user. Keys never go into project folders, logs or crash reports.

## Install

Download the installer for your system from the project's GitHub Releases page.

- **macOS:** the build is ad-hoc signed and **not notarized**, so Gatekeeper shows a warning the first time you open it. Open System Settings → Privacy & Security and choose to open Kine anyway.
- **Windows:** the build is **unsigned**, so SmartScreen shows a warning the first time. Choose "More info", then "Run anyway".
- **Updates** are announced inside the app with a download link. Kine never installs an update silently.

## Licences

Kine is released under the [MIT licence](LICENSE). Third-party notices are generated at build time into `licenses/THIRD_PARTY_NOTICES.txt` and shown under Settings → About. Kine bundles an unmodified LGPL build of FFmpeg; the licence text, source links, checksums and configure flags are in [`licenses/ffmpeg/`](licenses/ffmpeg/SOURCE-OFFER.md).

## Develop

`pnpm install`, then `pnpm verify` (lint, typecheck, tests, build, guards). `pnpm verify` runs the headless walkthrough of every stage (`packages/core/src/walkthrough/walkthrough.test.ts`) with a guard that fails on any outbound provider request. Project rules are in `AGENTS.md`; the specification is in `docs/spec/`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports go through [SECURITY.md](SECURITY.md); everyone follows the [code of conduct](CODE_OF_CONDUCT.md).
