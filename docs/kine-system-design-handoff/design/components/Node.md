A canvas node, `k-node` at `node-width`: a header (icon, title, state StatusBadge), a body with what the step produced, and a footer with the primary action. A node is created first, in the preparing state, then the work starts inside it. States: preparing, working, ready, failed (red border, error and Retry), interrupted (amber border, Retry). Selected adds `--selected`. Input and output handles are `k-handle`; connections are `k-edge` paths.

**You provide:** the node's IDs only; the card reads its own data from the store. Pressing Continue twice focuses the existing node.

**Do** keep the footer action to one primary Button. **Don't** put long text in the body; use the inspector.
