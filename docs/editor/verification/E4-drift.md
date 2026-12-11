# E4 drift sweep
Checked 03 §3 (`export.editor`, host RPC), 10 §7 (fast and render rows), 13 §4 (Export dialog), 02 (`editor_project`, `export_job` kind `editor`), 12 (render-path sink) against `commands/export/editor.ts`, `media/export-runner.ts`, `media/editor-export.ts`, `schema/commands/export.ts`, `schema/export-render.ts`, `renderer/editor/export/`.
Result: no changes. Names, payloads, error forms (`empty_timeline:`, 60 s start watchdog, one-frame duration check), in-flight limit (2) all match. No `path:line` citations in E4 sentences. No "(not built)" items; no PLAN.md change.
