# Canvas, nodes and generation cards

The canvas page is where a project lives: Idea, Script, Scenes and sheets, Shots, in one dot-grid space. It follows the current theme.

- **Surface**: `k-canvas` uses `canvas-bg` with a `canvas-dot` dot every `space-6` (24px). Pan and zoom are transforms; zoom range 10% to 400%.
- **Layout of the page**: left OutlineTree (260px, optional), the canvas, right Inspector (`layout-inspector`). The floating CanvasToolbar is centered at the bottom, ZoomControl bottom-right, Minimap bottom-left, all on `z-canvas-ui`.
- **Nodes**: pipeline nodes are `node-width` (320px); scene and shot nodes `node-width-sm` (264px). Header icon, title, state badge; body shows what the step produced; footer holds one primary action.
- **Node first, then work**: pressing Continue creates the next node in the preparing state, saved before any work starts. A second press focuses the existing node. A failed or interrupted node keeps its place and offers Retry.
- **Edges**: 1.5px `border-strong` curves from an output handle to an input handle. The edge from the selected node is `brand-mark`.
- **Selection**: a 2px `brand-mark` outline, no fill change. Multi-select shows a dashed `brand-mark` marquee.
- **Scene Shots sub-canvas**: each scene opens its own canvas of GenerationCards in script order. A card chained to the previous shot shows a lock icon until that shot is approved.
- **GenerationCard**: poster frame, StatusBadge, take count, title, metadata. Click opens the detail overlay (large preview, Inspector with prompt, references, model, seed, timing, file path, provider job ID, error; TakeStrip along the bottom).
- **Level of detail**: below 40% zoom render nodes as flat `surface-card` blocks with the title and a state dot; no shadow, no body, no video. Above 40% show full nodes.
- **Scale**: design for 500+ nodes. Never render per-node drop shadows during pan; never autoplay video on the canvas; hovered cards play a muted proxy only.
