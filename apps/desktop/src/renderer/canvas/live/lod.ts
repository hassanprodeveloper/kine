// Level of detail (behavior-and-motion.md C7, canvas-nodes.md): below 40% zoom nodes render their header only
// (icon, title, badge): no body, video cards, sheet images, thumbnails or shadow.
//
// Use inside a React Flow node component:
//   const low = useLowDetail();
//   return <div className="k-node ...">{head}{low ? null : body}</div>;
// The selector returns a boolean, so a node re-renders only when the zoom crosses 40%, not on every pan or zoom frame.
// React Flow v13 keeps the viewport in its own store (`useViewportStore`; v12's `useStore` is gone).
import { useViewportStore } from '@xyflow/react';

/** C7 threshold: zoom strictly below this renders the simplified node. */
export const LOD_ZOOM = 0.4;

export const isLowDetail = (zoom: number): boolean => zoom < LOD_ZOOM;

/** True while the canvas zoom is below 40%. Only valid inside a `<ReactFlow>` (node components are). */
export const useLowDetail = (): boolean => useViewportStore((s) => isLowDetail(s.transform[2]));
