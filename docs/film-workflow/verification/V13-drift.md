# V13 drift sweep

Checked cards V13-T01..T16 against spec 03, 05, 13, 16 and PLAN.md. Spec sentences for shot.writePrompts, lesson.upserted, studio.library, attempt.confirmUnknown, project/scene.resume already match the code.

Changes:
- `13-ui.md` keyboard line: Backspace no longer removes nodes (`CANVAS_DELETE_KEY_CODE` is `null`, PL-38); `GenerationCard.tsx:511` citation became path + handler.
- `PLAN.md` PL-36, PL-58, PL-68: `path:line` citations replaced by path + symbol/description.

No "(not built)" markers needed.
