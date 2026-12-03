# Canvas tidy-up: React Flow + dagre facts (checked 2026-12-02)

Installed: `"@xyflow/react": "13.0.0"` (apps/desktop/package.json:28). npm latest is 13.0.3 (registry.npmjs.org/@xyflow/react). Docs at reactflow.dev are for the current release; the 13.0.0 entry itself was not confirmed in the registry page (truncated).

## 1. Pan / select props (https://reactflow.dev/api-reference/react-flow) - VERIFIED
| Prop | Default | Quote |
|---|---|---|
| panOnDrag | true (boolean or number[]) | "You can also set this prop to an array of numbers to limit which mouse buttons can activate panning." |
| selectionOnDrag | false | "Has no effect when the left mouse button pans the viewport (`panOnDrag` is `true` or includes `0`)." |
| selectionKeyCode | 'Shift' (KeyCode or null) | "Holding this key lets you click and drag to draw a selection box around nodes and edges." |
| multiSelectionKeyCode | "Meta" on macOS, "Control" elsewhere | "Holding this key lets you select multiple elements by clicking." |
| panOnScroll | false | "Pans the viewport when scrolling inside the container." |
| zoomOnScroll | true | "Zooms the viewport when scrolling inside the container." |
| zoomOnPinch | true | "Zooms the viewport when pinching on a touch screen." |
| zoomActivationKeyCode | Meta on macOS, Control elsewhere (null disables) | "Lets you zoom while the key is held, even when `panOnScroll` is `false`. Set to `null` to disable." |

Findings for the question:
- Empty-pane drag pans by default (panOnDrag=true); selectionOnDrag=false by default, so no marquee without the selection key.
- Shift+click adding to selection: the docs list multiSelectionKeyCode default as Meta/Control, NOT Shift. Shift+click needs `multiSelectionKeyCode="Shift"` (or an array) - docs state the type is `KeyCode | null`; array form not quoted on this page. UNVERIFIED that Shift+click works by default.
- `selectionKeyCode={null}` turning off Shift+drag box: the type is `KeyCode | null`, but the docs do not state what null does for this prop (only zoomActivationKeyCode documents null = disable). UNVERIFIED from docs; needs a spike/test.

## 2. Measured sizes and fitView - partly VERIFIED
- Node type (https://reactflow.dev/api-reference/types/node): "You shouldn't try to set the `width` or `height` of a node directly." / "It is calculated internally by React Flow and used when rendering the node in the viewport." Fields `width`/`height` "should be considered read-only". `measured` is typed `{ width?: number; height?: number; }` with no description. So the docs do not say that `node.measured.width/height` is the measured size; the mapping is UNVERIFIED from prose (the type exists). Check the installed .d.ts / a test.
- useNodesInitialized (https://reactflow.dev/api-reference/hooks/use-nodes-initialized): "This hook tells you whether all the nodes in a flow have been measured and given a width and height." Returns false when a node is added and true again once measured; always false when the nodes array is empty. Option `includeHiddenNodes` default false.
- getNodes (https://reactflow.dev/api-reference/types/react-flow-instance): signature `() => Node[]`, "Returns nodes."
- fitView (same page): "Fits the view based on the passed params. By default it fits the view to all nodes." Returns a Promise resolving to a boolean.
- FitViewOptions (https://reactflow.dev/api-reference/types/fit-view-options): fields padding, minZoom, maxZoom, duration, nodes, includeHiddenNodes, ease, interpolate; no defaults listed. Quote: "the `duration` option can be used to transform the viewport smoothly over a given amount of time." (ms implied, unit not stated - UNVERIFIED). The `fitViewOptions` prop default is `{ padding: '5%' }` and applies to the initial fitView only (react-flow API page).

## 3. @dagrejs/dagre
- npm (https://registry.npmjs.org/@dagrejs/dagre): latest 3.1.4, published 2026-11-24T20:39:17.832Z, license MIT. VERIFIED.
- Types: ships its own, `types` -> `./dist/types/index.d.ts`; no @types/dagre needed. VERIFIED (registry).
- API (https://github.com/dagrejs/dagre/wiki) VERIFIED:
  - `new dagre.graphlib.Graph()`, `g.setGraph({})`, `g.setDefaultEdgeLabel(function() { return {}; })`.
  - `g.setNode(id, { label, width, height })` (pixels), `g.setEdge(source, target)`.
  - Graph options: `rankdir` default `TB` (also BT, LR, RL); `nodesep` default 50; `ranksep` default 50; `marginx`/`marginy` default 0. Can be passed to `setGraph` or as 2nd arg to `layout` (takes precedence).
  - `dagre.layout(g)`: each node gets `x` and `y`, "the x-coordinate of the center of the node." Edges get `points`.
- React Flow example (https://reactflow.dev/examples/layout/dagre): `x: nodeWithPosition.x - nodeWidth / 2, y: nodeWithPosition.y - nodeHeight / 2` converts dagre center to React Flow top-left. Example uses fixed `nodeWidth = 172; nodeHeight = 36`, not measured sizes. The layouting guide says "Dagre needs to know the dimensions of each node in order to lay them out."
- Determinism: UNVERIFIED. The wiki does not discuss it. Add a unit test that lays out the same input twice (and keep node/edge insertion order stable).
