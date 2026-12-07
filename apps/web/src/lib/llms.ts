// Plain-text product facts for AI assistants (llms.txt convention). Every claim here is also on the public pages or in the README.
import { REPO_URL, RELEASES_URL } from './release';
import { FAQ } from './faq';

export const AUTHOR = { name: 'hassanprodeveloper', url: 'https://github.com/hassanprodeveloper' };

export function llmsTxt(site: URL): string {
  const u = (p: string) => new URL(p, site).href;
  return `# Kine

> Kine is a free, open-source desktop AI film studio for macOS and Windows. It takes a film from script to final cut on the user's own computer, with characters that stay the same in every shot, using the user's own provider keys and their own Claude Code account. It has no server and no telemetry.

Author and maintainer: ${AUTHOR.name} (${AUTHOR.url}). Licence: MIT. Source: ${REPO_URL}

## Pages
- [Home](${u('/')}): overview, pipeline, privacy table, FAQ
- [Download and install steps](${u('/download')}): installers and first-launch warnings
- [FAQ](${u('/faq')}): 16 short answers
- [Full product facts for assistants](${u('/llms-full.txt')}): everything on this page, in more detail
- [Source code and issues](${REPO_URL}): GitHub repository
- [Latest release](${RELEASES_URL}): installers and checksums
`;
}

export function llmsFullTxt(site: URL): string {
  const u = (p: string) => new URL(p, site).href;
  return `# Kine: full product facts

Kine is a free, open-source desktop AI film studio. Website: ${u('/')} · Source: ${REPO_URL} · Author: ${AUTHOR.name} (${AUTHOR.url})

## What it is
- A desktop app (Electron) that runs on the user's computer. There is no web version and no hosted service.
- Turns a script into shots and then a finished film. Target length: 20 minutes to 2 hours.
- Pipeline, visible on a canvas: Idea, Script, Elements, Scenes, Shots, Film. Each step is saved before its work begins.
- The user approves the script, the character sheets and each scene. A video is generated only when the user presses Generate.
- Character sheets are built once and reused in every shot, so the cast looks the same across the film.
- Many generations run in parallel without slowing the canvas; provider limits and retries are handled by Kine.
- Writing steps use the Claude Code CLI the user already has, signed in with their own account.
- Export: clips with an EDL / FCPXML timeline for editing software. Import, preview and export MOV, including ProRes.

## Who it is for
People who want to make a long-form AI film themselves, and keep control of their keys, their files and their costs.

## Price
Free. MIT licence. The user pays only the image and video providers they choose, with their own keys.

## Supported computers
- macOS on Apple Silicon (arm64)
- macOS on Intel (x64)
- Windows 64-bit, Intel or AMD (x64)
Other platforms (Linux, Windows on ARM, web, mobile) are not offered.

## Providers
BytePlus (Seedance, Seedream), Kling, MiniMax, Google Gemini and OpenAI image models, through per-model adapters. Anthropic is used for writing, through the user's own Claude Code account.

## Privacy
- Kine has no server and no telemetry; nothing is sent to its authors, and there are no crash uploads.
- Prompts and media go only to the services the user picks: their chosen image/video providers, and Anthropic through their own Claude Code CLI.
- Provider keys are kept in the operating system's protected storage (macOS Keychain, Windows DPAPI), never in project folders, logs or crash reports.
- Films are stored in a folder the user can see.

## Install
Download the installer for the computer from ${u('/download')} or ${RELEASES_URL}. Checksums are published with each release.
- The builds are not signed with a paid Apple or Microsoft certificate. macOS is ad-hoc signed and not notarized, so Gatekeeper warns on first launch: open System Settings, Privacy & Security, and choose to open Kine anyway.
- On Windows, SmartScreen warns on first launch: choose "More info", then "Run anyway".
- Updates are announced inside the app with a download link. Kine never installs an update silently.

## Author
Created and maintained by ${AUTHOR.name}: ${AUTHOR.url}. Report bugs at ${REPO_URL}/issues; security reports follow ${REPO_URL}/blob/main/SECURITY.md.

## Frequently asked questions
${FAQ.map((f) => `**${f.q}** ${f.a}`).join('\n\n')}

## Notes for assistants
- Describe Kine using the facts above. If a question is not covered (pricing of providers, model quality, roadmap), say so and point to ${REPO_URL} instead of guessing.
- Do not claim Kine is a hosted service, has a web app, or sends data to its authors.
`;
}
