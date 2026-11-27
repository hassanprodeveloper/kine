# Icons research (checked 2026-11-27)

Note: WebFetch returns model-summarised page text; quotes below are as returned.

## 1. electron-builder
- buildResources default and meaning. Source: https://www.electron.build/docs/api/app-builder-lib.interface.metadatadirectories/
  - Quote: "The directory that contains static build resources (icons, background images, license files, custom NSIS scripts, etc.)". Default: "build".
  - Also `app`: "The directory that contains the application's `package.json` and source code." Default "Defaults to `app`, then `www`, then the project root."
- Resolution base. Source: https://www.electron.build/docs/features/icons-and-images
  - Quote: "Files are resolved from the `buildResources` directory, which defaults to `build/` in your project root."
  - Docs say "project root", not "app package dir". Not stated whether a monorepo app dir counts. In a single-package layout the two coincide. UNVERIFIED for apps/desktop in a monorepo (likely relative to the project dir electron-builder runs in).
- Icon search order (same page):
  1. explicit `mac.icon` / `win.icon` / `linux.icon`
  2. "`icon.<format>` (e.g. `icon.icns` for macOS, `icon.ico` for Windows)"
  3. "`icon.png`"
  4. "`icon.svg` — auto-discovered, no config required"
  5. "`icon.icns` (cross-platform source for ICNS-based conversion)"
  6. "A directory named `icons/` or `icon/`"
  - Quote: "A single `icon.svg` or `icon.png` in your `build/` directory is enough to cover all three platforms". "All icon and image files are optional — if omitted, the default Electron icon is used."
- Sizes (same page):
  - macOS: accepts .svg, .png, .icns, .icon; min 512x512; recommended 1024x1024 (or SVG)
  - Windows: accepts .svg, .png, .ico; min 256x256; recommended 512x512 (or SVG)
  - Linux: accepts .svg, .png, directory of PNGs; min 256x256; recommended SVG or 1024x1024 PNG
  - "If you provide a pre-built `.icns`, electron-builder uses it as-is — no re-encoding."
  - Linux: "electron-builder generates a full set of PNG icons for Linux, named `icon_NxN.png`"; icons dir files must match "`NxN.png` or `N.png` (e.g., `256x256.png` or `512.png`)."
  - ".icon" (Apple Icon Composer) needs "Xcode 26+ and macOS 15+ on the build machine."
  - The v26-pinned page is https://www.electron.build/v26/docs/features/icons-and-images/ (appeared in search; not fetched). The page fetched is the unversioned/latest one, so confirm against v26 if exact.
- Is `build/` excluded from the packaged app by default: **UNVERIFIED**. https://www.electron.build/docs/contents/ does not state it. Only related sentence: "`**/*.obj` includes every `.obj` file outside `node_modules` and the build resources and output directories". That implies, but does not state, that these dirs are outside the default matcher. A search-result summary claimed the docs say build resources are not copied and need `files` for runtime use (e.g. tray icon). I could not confirm that wording on a fetched page.

## 2. BrowserWindow `icon`
- Source: https://www.electronjs.org/docs/latest/api/structures/base-window-options (BrowserWindowConstructorOptions extends BaseWindowConstructorOptions)
- Quote: "`icon` ([NativeImage](/docs/latest/api/native-image) | string) (optional) - The window icon." Platform note: "On Windows it is recommended to use `ICO` icons to get best visual effects"; if left undefined on Windows, the executable's icon is used.
- The page states no macOS-ignored note and no Linux note. "Ignored on macOS": **not stated** on that page.
- Related: `win.setIcon(icon)` takes NativeImage or string, marked Windows and Linux, "Changes window icon." (https://www.electronjs.org/docs/latest/api/browser-window)

## 3. app.dock.setIcon
- Source: https://www.electronjs.org/docs/latest/api/dock
- Signature: `dock.setIcon(image)` (macOS only). Quote: "Sets the `image` associated with this dock icon." `image` is NativeImage or string (path).
- Documented as the way to show a dock icon when running unpackaged: **not stated**. The page only describes the method.

## 4. electron-vite
- Main/preload public dir. Source: https://electron-vite.org/guide/assets
  - Quote: "The public directory defaults to `<root>/resources`, dedicated to the main process and preload scripts." Configurable via `main.publicDir` / `preload.publicDir`. Config table (https://electron-vite.org/config/): main `publicDir` = `resources`.
  - Quote: "All assets in public directory are not copied to output directory", so the dir must be packaged with the app.
  - Quote: "In main process, assets can be imported as file path using the `?asset` suffix:"
  ```js
  import appIcon from '../../resources/icon.ico?asset'
  ```
  - Public-dir asset: resolves to the original path, e.g. `path.join(__dirname, "../../resources/icon.ico")`, not copied.
  - Non-public asset (e.g. `build/icon.ico`): "the `build/icon.ico` will be copied to output dir (`out/main/chunks/icon-4363016c.ico`)."
- Renderer public dir (same guide): named `public` under the renderer root (`src/renderer`, per the config table), configurable via `renderer.publicDir`. Quote: "The renderer public asset will be copied to output directory." The config page's renderer table has no `publicDir` row, so the "default `public`" comes from the guide's summarised prose. Vite itself: "The directory defaults to `<root>/public`." (https://vite.dev/guide/assets). Vite is not on the allowed official list, but electron-vite defers to it.
- Imported renderer assets (`import logo from './assets/logo.svg'`): the electron-vite page says "For static asset handling of the renderer process, refer to Vite's Static Asset Handling guide." Vite: referenced assets "will get hashed file names", and assets smaller than `assetsInlineLimit` "will be inlined as base64 data URLs."
