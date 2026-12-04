# V10 drift sweep
Checked spec 02 (settings_json), 03 (project row), 05 §6 steps 0/1a, 14 §11, PLAN Open items against code in packages/core/src/{eval,domain,prompt}, packages/schema/src, tooling/eval.
Changes:
- 05 §6 steps 0 and 1a: `promptSwitchesOf(settings)` -> `promptSwitchesOf(sqlite)` (reader takes the project db).
- 14 §11 Settings: `style_policy` -> `stylePolicy` (field name in `EVAL_SETTINGS`).
No path:line citations in V10 sentences; no unbuilt behaviour found; DL rows untouched.
