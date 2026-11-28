# Implementing in Electron and React

- **Tokens**: generate `tokens.css` from `tokens.json` and import it once in the renderer. Themes are `[data-theme="dark"]` and `[data-theme="light"]` on `<html>`; default to `prefers-color-scheme` and store the user's override in the app settings.
- **Components**: `components/bundle.css` provides the `k-*` classes. Use them as `className`s in React components; keep variants as modifier classes (`k-btn k-btn--primary`).
- **Fonts**: ship `fonts/Inter-latin-variable.woff2` and `fonts/JetBrainsMono-latin-variable.woff2` inside the app. Both are SIL OFL licensed; keep their license text in the app's third-party notices.
- **Icons**: `lucide-react` with `strokeWidth={1.75}`.
- **Title bar**: `titleBarStyle: "hiddenInset"` on macOS; draw the 44px bar yourself with `-webkit-app-region: drag` and mark interactive children `no-drag`.
- **React Flow**: define `nodeTypes` once; node data holds IDs only; style nodes with `k-node`, handles with `k-handle` and edges with `k-edge`; set the background to `k-canvas`.
- **Window**: minimum 1100 by 700; remember size and position.
- **Offline**: no runtime network for UI assets.
