# Canvas nodes: exact specification

Build the project canvas from these nodes and no others. Visual reference: the Design canvas artboards "Kine canvas pipeline" (all nodes connected), "Kine canvas app view" (working view at 100%) and "Kine canvas node spec" (sizes, states, every video card state). CSS lives in `components/bundle.css` (`k-node--*`, `k-vcard`, `k-srow`, `k-frow`).

## Pipeline

Idea (optional) → Script → Scenes → one Shots node per scene → Film → Video editor (later).
Sheets (one node per character, prop, location) hang off Script. They are not wired to Shots: their locked variants and voices attach automatically and appear as lettered avatars on each video card.

## Layout rules

- Columns left to right: Idea 0, Script 380, Sheets 800, Scenes 1160, Shots 1640, Film 2568, Video editor 3108 (px, 100% zoom). Column gap 80 to 100 px.
- Top row (Idea, Script, Scenes, Film, Video editor) shares y = 0. Sheets start at y = 150 and stack with 24 px gaps. Shots nodes stack in the Shots column with 62 px gaps in scene order.
- Ports sit on the header centre line: 22 px from the node top. In port on the left edge, out port on the right edge, 10 px circles, 2 px `border-strong` ring, `brand-mark` ring when the node is selected.
- Edges are cubic curves, 1.5 px, `border-strong`. An edge touching a selected or running node uses `brand-mark`. The Film → Video editor edge is dashed.
- Stage labels ("1 · Idea (optional)") are non-interactive overline text 30 px above each column.

## Nodes

| Node | Width | Ports | Content |
|---|---|---|---|
| Idea | 300 | out | Logline, structure (acts, beats), chips for genre, tone, length, audience. Footer: Edit, Regenerate. Skip goes straight to Script in paste mode. |
| Script | 340 | in, out | Mono preview, counts (scenes, characters, locations), read-only note once approved. Footer: Duplicate as new version, Open. |
| Sheet (character) | 280 | in | Variants are looks (Jacket, Suit). Each look is one image with three views: front without head, back with head, face. Verify for Seedance state and voice reference per look. |
| Sheet (prop) | 280 | in | Variants (Intact, Torn). Each variant is one image of the object from several angles: front, side, back, detail. A prop is its own node; add as many as the story needs. |
| Sheet (location) | 280 | in | Variants (Dawn, Night, Storm). Each variant is one wide establishing image. Shows how many scenes use it. |
| Scenes | 360 | in, one port per scene row | Row: number, slugline, characters · location · duration, status badge. Statuses: Not approved, Approved, In progress, All approved. An approved scene without a Shots node shows Generate videos. Footer: Add scene. |
| Shots | 828 | in, out | Header: scene number and name, shot count and duration, status. Body: strip of video cards in script order, 4.5 visible, scrolls sideways, chain icon between chained shots. Footer: approved count, Generate drafts, Finalize approved. |
| Film | 440 | in, out | One row per scene, each with a strip of 52 × 30 thumbnails of the selected take of every shot, in shot order. Order is scene, then shot. Footer: Export clips, Export timeline (EDL / FCPXML). |
| Video editor | 300 | in | Planned for v1.1. Dashed, no fill, disabled button. Not built in V1. |

## Video card (160 × 193 px)

Poster 142 × 80 (16:9) with status badge top-left, duration bottom-left, take count bottom-right; shot id; two-line prompt; reference avatars with model quality (Draft 480p or Final). Selected card: 2 px `brand-mark` outline, opens the inspector.

States: preparing, not generated, waiting (chained to previous shot), submitting, generating (elapsed time), downloading (percent), ready, approved, paused (offline, not an error), failed (red border, error text, Retry), unknown (submit not confirmed, check status before retrying).

## Node states

Preparing → working → ready, with exits failed and interrupted. Approved nodes show Locked and are read-only. A node is created and saved before its work starts. Pressing Continue twice focuses the existing node. Failed and interrupted nodes keep their output and show Retry.

## Level of detail

Below 40% zoom render the header only (icon, title, badge). Do not render video cards, sheet images or thumbnails. Coalesce status updates to 250 ms.

## Sheets: three types, variants, one image each

Every sheet node has a header (name, type, badge: Locked, Generating, Ready, No sheet), one image for the selected variant, variant chips, and a dashed + Look / + Variant chip. Switching a chip switches the image. A variant is always one image; never split it into separate tiles.

- **Add a variant:** the dashed chip opens a menu with two choices: Generate with AI, Upload sheet from this computer.
- **Generate with AI:** side panel with variant name, a free-text description, any number of reference images (the node's locked variants are attached automatically), skills and the model. Claude writes the sheet prompt; the user can edit it before Generate sheet. Output per type: character one image, front (no head), back, face; prop one image, front, side, back, detail; location one wide 16:9 image.
- **Upload:** file picker on the user's computer (PNG or JPG). The file is copied into the project folder. The user names the variant.
- **No sheet yet:** the node shows both choices (Upload, Generate with AI) in place of the image.
- All paths end the same way: the user reviews, regenerates if needed, and locks the variant. A locked variant cannot change while shots use it.

## Scene review panel and approval

Clicking a row in the Scenes node opens a right panel (420 px, `k-detail`) with the scene's details. Artboards: "Kine scene review", "Kine scene approve confirm", "Kine scene approved".

- **Contents, top to bottom:** scene heading (number, name, status), slugline, estimated duration, character count, location, summary, scene text, the characters in the scene with their locked sheet image and the look the scene uses, the location sheet and variant, props with their variant, film look, Edit with Claude, footer.
- **Edit with Claude (before approval only):** a prompt box scoped to this scene. Claude can change the scene text, characters, looks and location. Each request and Claude's reply stay in the panel, with the changed fields as chips and an Undo button. After approval this section is replaced by a lock note.
- **Approve scene:** opens a confirmation dialog: "Approving locks the scene text, characters, looks and location. You can't unapprove or edit the scene afterwards. Approving does not start any generation." Buttons: Cancel, Approve scene.
- **Generate videos:** disabled until the scene is approved, with the note "Generate videos unlocks after you approve this scene." Once approved it is the primary button and also appears on the scene row. Pressing it creates the scene's Shots node (Preparing, then Claude splits the scene into shots). Pressing it twice focuses the existing node.
- **Nothing generates automatically.** Approving a scene and creating the Shots node spend nothing. A video generates only when the user presses Generate on a video card, or Generate drafts on the Shots node.
- Scene row states: Not approved (badge, row opens the panel), Approved without Shots node (Generate videos button), In progress, All approved.
