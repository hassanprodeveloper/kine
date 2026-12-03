# Docs sync brief

You make the documentation say what the approved design and the shipped code say. Inputs: `docs/redesign/A2-docs.md`, `docs/kine-system-design-handoff/design/docs/workflow-requirements.md`, and the slice's commits.

1. Apply every conflict fix from A2 that belongs to the slice. Edit the existing docs in place; keep their structure and voice. Do not create parallel docs that duplicate the handoff.
2. Make `workflow-requirements.md` the referenced canonical workflow from the PRD and any plan or agent guideline; do not copy its tables into other files, link to them.
3. Update agent guidelines (CLAUDE.md, AGENTS.md or equivalent) so future agents read the handoff folder first, follow its source-of-truth order, and use the verification scripts.
4. Remove or mark superseded any statement about the old workflow (for example three images per character, no per-scene review, automatic generation after approval).
5. Verify by grep that none of the old statements remain, and that every changed doc statement matches the code on the branch.
6. Write `docs/redesign/DOC-SYNC.md`: files changed, statements replaced, statements deliberately left, and open owner questions. Reply in at most 80 words.
