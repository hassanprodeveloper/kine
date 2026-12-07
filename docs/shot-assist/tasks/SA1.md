### SA1 Write prompt for one shot (rows)

DL-131 (1). A shot with no prompt gets a "Write prompt" button in the video inspector, and `shot.writePrompts` can write one shot.

| ID | Goal | Files (indicative) | Depends | Acceptance headline |
|---|---|---|---|---|
| SA1-T01 | `shot.writePrompts {sceneId, shotIds?}`: schema, command and step write only the listed shots | `packages/schema/src/commands/shot.ts`, `C/commands/shot/write-prompts.ts`, `C/llm/steps/shot-write-prompts.ts` + tests | none | unit tests: subset written, others untouched and sent as context, unknown id refused |
| SA1-T02 | Inspector: "Write prompt" button in the empty Prompt and Next prompt states | `R/canvas/InspectorLive.tsx`, `R/canvas/ShotPromptLive.tsx`, `R/canvas/design/Inspector.tsx` + specs | SA1-T01 | behavior spec on the fixtures server; dark and light shots |
