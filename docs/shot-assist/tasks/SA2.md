### SA2 Fix issues with Claude (rows)

DL-131 (2)–(4). Each lint or Check issue of a shot can be fixed by Claude with one press; Fix all; a custom prompt is replaced only after a confirm.

| ID | Goal | Files (indicative) | Depends | Acceptance headline |
|---|---|---|---|---|
| SA2-T01 | Step and command `shot.fixIssues`: schema, step, command, undo, registry, meta | `packages/schema/src/commands/shot.ts`, `C/llm/steps/shot-fix-issues.ts`, `C/llm/steps/registry.ts`, `C/commands/shot/fix-issues.ts` + tests | SA1-T01 | unit tests: only named fields change, forbidden fields rejected, undo restores, override returned as a proposal |
| SA2-T02 | Issues section: Fix per issue, "Fix all with Claude", busy and error states, preflight refresh, Undo toast | `R/canvas/ShotIssuesLive.tsx`, `R/cards/shot-issues.tsx` + specs | SA2-T01 | behavior spec: lint issue "cool" is fixed and leaves the list; Fix absent on stale-chain issues |
| SA2-T03 | Custom prompt confirm: "Replace your custom prompt?" AlertDialog applying `overrideProposal` through `shot.update {prompt}` | `R/canvas/ShotIssuesLive.tsx`, `R/cards/shot-issues.tsx` + specs | SA2-T02 | behavior spec: confirm replaces, cancel keeps; multi-cut refusal shown |
