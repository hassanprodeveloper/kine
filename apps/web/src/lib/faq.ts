// Question-and-answer facts, one source for the FAQ page, its structured data and /llms-full.txt.
// Every answer restates something on the home page, the README or the spec decision log.
export const FAQ: { q: string; a: string }[] = [
  { q: 'What is Kine?', a: 'Kine is a free, open-source desktop AI film studio. You write or import a script and Kine helps you turn it into scenes, shots and a finished film, on your own computer.' },
  { q: 'Is Kine free?', a: 'Yes. Kine is free and open source under the MIT licence. You pay only the image and video providers you choose to use, with your own keys.' },
  { q: 'Which computers does Kine run on?', a: 'Macs with Apple Silicon, Intel Macs, and 64-bit Windows PCs (Intel or AMD). Kine is a desktop app and has no web version.' },
  { q: 'Does Kine run in the browser or in the cloud?', a: 'No. Kine runs on your computer and has no hosted service. Films are stored in a folder you can see.' },
  { q: 'Do my films and prompts leave my computer?', a: 'Kine has no server and no telemetry, and sends nothing to its authors. Prompts and media go only to the services you pick: your chosen image and video providers, and Anthropic through your own Claude Code account.' },
  { q: 'Which AI providers does Kine support?', a: 'BytePlus (Seedance, Seedream), Kling, MiniMax, Google Gemini and OpenAI image models, through per-model adapters. You use your own keys.' },
  { q: 'Where are my API keys stored?', a: 'In your operating system\'s protected storage (macOS Keychain, Windows DPAPI). Keys never go into project folders, logs or crash reports.' },
  { q: 'Do I need a Claude account?', a: 'Kine\'s writing steps use the Claude Code CLI with your own sign-in. Kine does not host or resell Claude access.' },
  { q: 'How does Kine keep characters looking the same?', a: 'You build character sheets once and Kine reuses them in every shot, so the cast looks the same from the first scene to the last.' },
  { q: 'Does Kine generate video without asking me?', a: 'No. You approve the script, the character sheets and each scene, and a video is generated only when you press Generate.' },
  { q: 'How long can a film be?', a: 'Kine is built for long form, from about 20 minutes up to 2 hours, with many generations running in parallel.' },
  { q: 'Can I export to my video editor?', a: 'Yes. Export clips with an EDL / FCPXML timeline for your editing software. Kine imports, previews and exports MOV, including ProRes.' },
  { q: 'Why does my computer warn me when I open Kine?', a: 'The installers are not signed with a paid Apple or Microsoft certificate, so macOS Gatekeeper and Windows SmartScreen show a first-launch warning. The steps to open Kine anyway are on the download page.' },
  { q: 'How do I download and verify Kine?', a: 'Download the installer for your computer from the download page or the GitHub Releases page. Each release lists SHA-256 checksums you can compare against.' },
  { q: 'Who makes Kine?', a: 'Kine is created and maintained by hassanprodeveloper (https://github.com/hassanprodeveloper) and is open source on GitHub.' },
  { q: 'How do I report a bug or a security issue?', a: 'Open an issue on the GitHub repository. Security reports follow the SECURITY.md policy in the repo.' },
];
