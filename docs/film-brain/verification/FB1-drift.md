# FB1 drift sweep
Checked cards FB1-T01a/T01b/T02/T03 against specs 02, 03, 08, 13, 18 and code.
Changes:
- 18 §2 "Change": `film.setBrain` has no `projectId` (project stream); added result, event; refusal prefix `film_busy:`; FB1 stores only (rebuild is FB2).
- 18 §2 "Provider list": `demo` backend marked (not built); `brain.options` lists installed backends only, dialog adds current one. Added PLAN Open item.
Verified unchanged: 02 line 50, 03 rows (event, film.setBrain, brain.state/options, project.create), 08 `LlmRequest.fromFilm`, `modelLabels`, flag rows, 13 Brain rows.
No path:line citations found in FB1 sentences.
