# Handoff change requests (Q-O1)

The handoff under `docs/kine-system-design-handoff/` is read-only. Until the owner applies or rules on these rows, the V0 decision-log rows win for these surfaces (Q-O1 default, DL-65 precedent). `H` = `docs/kine-system-design-handoff/design/docs`.

| # | File:line | Quote | Contradicting decision | Proposed new wording | Waits | Status |
|---|---|---|---|---|---|---|
| 1 | H/workflow-requirements.md:37 (W19) | "approving locks scene text, characters, looks and location, cannot be undone, and starts no generation" | DL-107 (reopen) | "approving locks scene text, characters, looks and location until the scene is reopened, and starts no generation" | V2-T04 | waits for owner (Q-O1) |
| 2 | H/workflow-requirements.md:36 (W18) | "Edit with Claude exists before approval only. ... After approval it is replaced by a lock note." | DL-107 (4): a reopened scene is editable again | "Edit with Claude exists while the scene is not approved (draft or reopened). After approval it is replaced by a lock note with Reopen." | V2-T04 | waits for owner (Q-O1) |
| 3 | H/workflow-requirements.md:12 (W4) | "Approved nodes show Locked and are read-only." | DL-107 | "Approved nodes show Locked and are read-only until reopened; a reopened scene shows needs review on downstream nodes." | V2-T09 | waits for owner (Q-O1) |
| 4 | H/workflow-requirements.md:57 | "approved Scene content (text, characters, looks, location) is immutable." | DL-107 | "approved Scene content is immutable until the scene is reopened; reopening keeps text, takes and files." | V2-T04 | waits for owner (Q-O1) |
| 5 | H/workflow-requirements.md:67 (OPEN-2) | "scene approval is irreversible as drawn. If the owner wants an unapprove path, the design changes first." | DL-107 (owner ruled Q6) | Mark OPEN-2 resolved: reopen path added, DL-107. | V2-T04 | waits for owner (Q-O1) |
| 6 | H/canvas-nodes.md:62 | "You can't unapprove or edit the scene afterwards." | DL-107 | "You can reopen the scene later. Reopening marks its shots and later stages as needing review." | V2-T04 | waits for owner (Q-O1) |
| 7 | H/canvas-nodes.md:61 | "Edit with Claude (before approval only) ... After approval this section is replaced by a lock note." | DL-107 | Same as row 2; the lock note carries a Reopen button. | V2-T04 | waits for owner (Q-O1) |
| 8 | H/canvas-nodes.md:65 | "Scene row states: Not approved ..., Approved without Shots node ..., In progress, All approved." | DL-107 | Add the state "Reopened" (editable, downstream needs review). | V2-T09 | waits for owner (Q-O1) |
| 9 | H/canvas-nodes.md:27 | "Statuses: Not approved, Approved, In progress, All approved." | DL-107 | Add "Reopened" to the status list. | V2-T09 | waits for owner (Q-O1) |
| 10 | H/behavior-and-motion.md:66 (R3) | "Opens the confirmation dialog stating approval cannot be undone." | DL-107 | "... stating approval can be reopened later." | V2-T04 | waits for owner (Q-O1) |
| 11 | H/behavior-and-motion.md:67 (R4) | "Edit section is replaced by a lock note. Generate videos unlocks." | DL-107 | Add: "The lock note offers Reopen." | V2-T04 | waits for owner (Q-O1) |
| 12 | H/canvas-nodes.md:23-28 (node table) | Script, Scenes, Shots rows only; no Sequence level | DL-106 (script → sequence → scene) | Add a Sequences grouping: the sequence heading, with its act label, appears in the Script surface and the Scenes list (no node); hidden when only the implicit sequence exists (DL-106, spec 13). | V2-T09 | waits for owner (Q-O1) |
| 13 | H/canvas-nodes.md:28 | "Body: strip of video cards in script order" (one card per shot) | DL-105 (shot holds cuts) | Note that a shot card may hold several cuts; one cut looks as today. | V2-T09 | waits for owner (Q-O1) |
