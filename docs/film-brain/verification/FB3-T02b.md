# FB3-T02b review

Gate: `out/gate/FB3-T02b/summary.txt` is green (verify ok, behavior 17 passed, PASS). No probe.txt: the card names no --static/--live screen.

## Checks
1. Schema: `packages/schema/src/queries/brain.ts:32` adds required `status: z.enum(["installed","outdated"])`. Met.
2. Core: `packages/core/src/queries/brain-options.ts:16-21` takes `status` from `detect()` and skips `not_installed`. Met.
3. Renderer: `BrainDialog.tsx:11` keeps `'unavailable'` local to the renderer. `brainAvailable` is at :31 and `brainRowText` appends ` · Not available: film steps are paused` at :37. `providerLabel` (:41-44) copy matches the card. Save is untouched. Met.
4. Fixture: `seed.ts:1135` gains `status: 'installed'`. Met.
5. Tests:
   - `brain.test.ts:76,86-91` covers both installed and the outdated case; the not_installed case was already covered.
   - `set-brain.test.ts:109` already registers the fake backend as a second backend and sets `fake`/`anything`, so it needed no change (the file is on the card).
   - `BrainDialog.test.tsx:44-60` covers the "(update needed)" label, "gone (not available)", `brainAvailable` and the row suffix.
   - `FilmSettingsNode.test.tsx:54-59` covers the row text.
   Met.
6. Docs: 03 and 13 are updated in the same commit (`03-api-contract.md:157`, `13-ui.md:98`). Met.
7. Scope and Data/IPC: only card files changed. The change is the `status` field on `brain.options`, with no new command, query or event. No raised baseline row. No new A- or DL rows.
8. Grounding: the status values come from `BackendStatusSchema`, and the copy is exact as the card gives it.
9. Kit: the Provider select uses the kit `Select`/`SelectItem`. No custom component, no new CSS. Shots `brain-row-{dark,light}.png` and `brain-dialog-{dark,light}.png` are present. I opened the dark row shot and the light dialog shot. The look is unchanged for an installed backend.
10. Other specs: grep of `tests/behavior` finds only specs that read the installed-backend path (DL134 and others). The new copy appears only for an outdated or unlisted backend, so they still hold. The gate's behavior run passed.

## Advisory
- The Brain row text in the Film settings node already overflows the card in the shot ("…Rebuilt: guide changed" runs past the edge). The new suffix makes it longer in the unavailable state. Pre-existing, and the unavailable state is not shot (report says so). Suggest wrapping or truncating in a later card.
- The unavailable state has unit coverage only.

RESULT: PASS
