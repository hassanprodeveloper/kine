# Providers and Skills pages

Artboards: "Kine providers" (list with the BytePlus detail panel), "providers empty", "providers add" (dialog), "Kine skills" (list with the editor), and "Kine providers and skills spec". Both pages open from the sidebar and use the app shell. CSS: `k-setup` rows (with `--sel`, `--bad`), `k-inspector`, `k-detail`, `k-model`, `k-switch`, `k-dialog`, `k-banner`.

## Providers

| ID | Behavior | Src |
| --- | --- | --- |
| PV1 | One row per provider: Connected, Paused, Rejected or Not connected, always a word and an icon. | D |
| PV2 | Only models from connected providers appear in model menus. Turning a model off hides it from the menus. | S, A |
| PV3 | Keys are masked with only the last four characters shown. Test key, Replace and Remove key live in the detail panel. Remove key asks for confirmation. | S, D |
| PV4 | Out of credits or an invalid key pauses that provider only. A banner names it, unsent jobs stay waiting, Resume re-tests the key. | S |
| PV5 | Spend is shown only when the provider reports it, never estimated. | S |
| PV6 | Offline pauses key tests and the row says so. Not a failure. | S |
| PV7 | Add provider is a dialog: choose a provider, paste a key, Test and save. | D |

## Skills

| ID | Behavior | Src |
| --- | --- | --- |
| SK1 | Skills are reusable instructions Claude follows in Rewrite with Claude and in the Generate with AI sheet panel. | S |
| SK2 | Built-in skills are read-only and can be duplicated. The user's own skills can be edited and deleted after confirmation. | A |
| SK3 | The enable switch applies at once. A disabled skill disappears from skill pickers. | A |
| SK4 | Editing uses an explicit Save skill button, and Cancel discards. | A |
| SK5 | Import adds skills from a file the user picks. | A |

## Unspecified

Whether skills are Claude Code skills or a Kine-only format, the import file format, scopes beyond Prompt rewrite and Sheet prompts, order when several skills apply, per-project skills and sharing, what Remove key does to running generations, providers beyond BytePlus, Kling, MiniMax and Higgsfield, concurrency limits and a default model per type. Spend and counts in the mockups are placeholders.
