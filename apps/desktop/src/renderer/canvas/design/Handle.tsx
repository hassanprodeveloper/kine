// Node port, k-handle (Node.md): at the vertical middle (DL-87), in on the left edge, out on the right.
export function Handle({ side }: { side: 'in' | 'out' }) {
  return <span className={`k-handle k-handle--${side}`} data-handle={side} />;
}
