# Workflow requirements (canonical)

This file is the testable form of the approved workflow. When any project doc, PRD or code disagrees with it, this file and the approved screens win and the other source is updated. Tag meanings as in `behavior-and-motion.md`: S stated, D from the artboard, A assumption.

## Pipeline

| ID | Requirement | Src |
| --- | --- | --- |
| W1 | Nodes are exactly: Idea (optional), Script, Sheet nodes (character, prop, location), Scenes, one Shots node per scene, Film, Video editor (planned). No other node types. | S |
| W2 | Sheet nodes hang off Script. They are not wired to Shots. Their locked variants and voices attach to video cards automatically and show as lettered avatars. | S |
| W3 | A node is created and saved before its work starts. Pressing Continue a second time focuses the existing node. | S |
| W4 | Node states: preparing, working, ready, with exits failed and interrupted. Failed and interrupted nodes keep their output and show Retry. Approved nodes show Locked and are read-only. | S |
| W5 | Idea is optional. Skip goes straight to Script in paste mode. | S |
| W6 | Once approved, Script is read-only. Changes happen through Duplicate as new version. | S |
| W7 | Video editor is planned for v1.1: dashed, no fill, disabled button. Do not build editor behavior in V1. | S |
| W8 | Layout columns at 100% zoom: Idea 0, Script 380, Sheets 800, Scenes 1160, Shots 1640, Film 2568, Video editor 3108. Top row y=0; Sheets start y=150 with 24 px gaps; Shots stack with 62 px gaps. Ports on the header centre line, 22 px from the top. | S |
| W9 | Below 40% zoom nodes render header-only. | S |

## Sheets

| ID | Requirement | Src |
| --- | --- | --- |
| W10 | Three sheet types: character, prop, location. Each node has variants; each variant is exactly one image. Never split a variant into several images or tiles. | S |
| W11 | Character variant (a look) is one image showing front without head, back with head, and face. Prop variant is one image of the object from several angles (as drawn: front, side, back, detail). Location variant is one wide 16:9 establishing image. | S |
| W12 | Add a variant by Generate with AI (name, free-text description, any number of reference images, skills, model; Claude writes the sheet prompt, editable before Generate sheet; the node's locked variants attach automatically) or Upload from this computer (PNG or JPG copied into the project folder; the user names the variant). | S |
| W13 | A node with no sheet shows both choices in place of the image. | S |
| W14 | Every path ends the same: review, regenerate if needed, lock. A locked variant cannot change while shots use it. | S |
| W15 | A character look can carry a voice reference and a Verify for Seedance state. | D |

## Scenes

| ID | Requirement | Src |
| --- | --- | --- |
| W16 | Scenes node: a row per scene (number, slugline, characters, location, duration, status). Statuses: Not approved, Approved, In progress, All approved. Footer: Add scene. | S |
| W17 | Clicking a row opens the 420 px right panel: heading, slugline, duration, character count, location, summary, scene text, characters with their locked sheet image and the look used, location sheet and variant, props with variant, film look, Edit with Claude, footer. | S |
| W18 | Edit with Claude exists before approval only. Requests and replies stay in the panel, changed fields show as chips, Undo is available. After approval it is replaced by a lock note. | S |
| W19 | Approve opens a confirmation: approving locks scene text, characters, looks and location, cannot be undone, and starts no generation. Buttons: Cancel, Approve scene. | S |
| W20 | Generate videos is disabled until approval, with a note saying so. After approval it is primary in the panel and appears on the scene row. It creates the scene's Shots node (Preparing, then Claude splits the scene into shots). Twice focuses the existing node. | S |
| W21 | Nothing generates automatically. A video generates only when the user presses Generate on a video card or Generate drafts on a Shots node. | S |

## Shots and Film

| ID | Requirement | Src |
| --- | --- | --- |
| W22 | One Shots node per scene. Body is a horizontal strip of video cards in script order, about 4.5 visible, scrolling sideways, chain icon between chained shots. Footer: approved count, Generate drafts, Finalize approved. | S |
| W23 | A card chained to the previous shot shows waiting with a lock until that shot is approved. | S |
| W24 | Video card shows poster, status badge, duration, take count, shot id, two-line prompt, reference avatars and quality (Draft 480p or Final). States: preparing, not generated, waiting, submitting, generating (elapsed), downloading (percent), ready, approved, paused, failed (red border, error, Retry), unknown. | S |
| W25 | Video is drafted at 480p first, then finalized. | S |
| W26 | Film node lists one row per scene with a strip of the selected take of every shot, in scene then shot order. Footer: Export clips, Export timeline (EDL, FCPXML). Film to Video editor edge is dashed. | S |
| W27 | Film is derived from selected takes. It stores no content of its own. | A |

## Domain invariants the data model must be able to express

Names below are concepts, not field names. The analyst maps them to the existing schema.

- Project has one Script with versions; an approved Script version is immutable.
- Scene belongs to a Script version; has an approval state; approved Scene content (text, characters, looks, location) is immutable.
- Sheet belongs to the project; has a type; has Variants; a Variant has exactly one image, a name, a source (generated or uploaded) and a locked flag.
- A Shot belongs to one Scene, has an order, an optional chain-to-previous link, a quality level, and Takes; exactly zero or one Take is selected; a Shot has an approval state.
- A Take has a provider job with the states waiting, submitting, generating, downloading, ready, paused, failed, unknown.
- A Shots node exists only after its Scene is approved; creating it spends nothing.
- A Variant cannot be unlocked or replaced while any Shot uses it.

## Open questions for the owner

- OPEN-1: the owner first said a prop shows three angles; the approved design shows four (front, side, back, detail). Build four unless told otherwise.
- OPEN-2: scene approval is irreversible as drawn. If the owner wants an unapprove path, the design changes first.
