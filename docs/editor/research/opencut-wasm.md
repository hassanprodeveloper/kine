# opencut-wasm, WebGPU/WebGL and CSP in Kine's Electron (checked 2026-12-11)

Sources (retrieved 2026-12-11):
- ER = https://releases.electronjs.org/release/v45.5.0
- EB = https://www.electronjs.org/blog/electron-45-0
- CD = https://developer.chrome.com/docs/web-platform/webgpu/overview
- CL = https://developer.chrome.com/blog/new-in-webgpu-144
- MG = https://developer.mozilla.org/en-US/docs/Web/API/WorkerNavigator/gpu
- MO = https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas/getContext
- MC = https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src
- BC = https://github.com/mdn/browser-compat-data (`http/headers/Content-Security-Policy.json`, `api/CanvasRenderingContext2D.json`, `api/OffscreenCanvasRenderingContext2D.json`)
- MF = https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/filter
- WC = https://github.com/WebAssembly/content-security-policy/blob/main/proposals/CSP.md
- NPM = the installed package `opencut-wasm@0.2.10` (`node_modules/.pnpm/opencut-wasm@0.2.10/node_modules/opencut-wasm/`), read locally

Note: the builder had no `kine-researcher` agent; pages were fetched with `curl` and read as text. Quotes are verbatim from those pages.

## (1) WebGPU in Electron 45.5.0

| Fact | Value | Source |
|---|---|---|
| Chromium shipped | 156.0.8078.109 (release page for v45.5.0); the 45.0 blog says "Chromium 156.0.8078.48" | ER, EB |
| WebGPU on macOS, Windows | Chrome 113 shipped it "on ChromeOS devices with Vulkan support, Windows devices with Direct3D 12 support, and macOS". Chromium 156 is far past 113, so it is on by default there | CD |
| WebGPU on Linux | "The Chrome team is carefully rolling out WebGPU for Linux, starting with support for Intel Gen12+ GPUs but with a tentative plan to expand it to more devices (AMD, NVIDIA)" (Chrome 144 post). Not all Linux GPUs | CL |
| `navigator.gpu` in workers | `WorkerNavigator.gpu`: "returns the GPU object for the current worker context"; secure context only; not listed as limited in dedicated workers | MG |
| Secure context | Kine's `app:` scheme is registered `secure: true` (`apps/desktop/src/main/index.ts:52`), so the page counts as a secure context | repo |
| Electron switch / `webPreferences` | None found in the Electron 45 blog. No `appendSwitch` exists in `apps/desktop/src/main` (grep, empty). Electron-specific enablement is **UNVERIFIED** | EB, repo |

UNVERIFIED: whether `navigator.gpu.requestAdapter()` returns an adapter in the packaged app on each OS (depends on the GPU, driver and blocklist; the docs only say the API is shipped). Settled by E7-T01b headless probe (`gpu` result) or the owner's manual check in the built app.

## (2) WebGL2 on OffscreenCanvas

MO: `"webgl2"` "Creates a WebGL2RenderingContext object representing a three-dimensional rendering context. This context is only available on browsers that implement WebGL version 2". Chromium has shipped WebGL2 for years and OffscreenCanvas contexts follow the same list. Actual availability per machine (GPU blocklist, software fallback) is **UNVERIFIED**: E7-T01b probe `webgl2`.

## (3) WebAssembly under CSP

MC: "The 'wasm-unsafe-eval' source expression controls WebAssembly execution. If a page has a CSP header and 'wasm-unsafe-eval' isn't specified in the script-src directive, WebAssembly is blocked from loading and executing on the page." Applies to compile and instantiate, inline and streaming (WC: the directive "allows the page to load, compile and instantiate WebAssembly code ... both the inline APIs (WebAssembly.compile etc.) and the s[treaming APIs]"). Keyword `'wasm-unsafe-eval'`; Chrome since **97** (BC). `'unsafe-eval'` also permits it but is far broader. Kine's `script-src 'self'` (`security.ts:11`, `index.html:5`) has neither, so WebAssembly is blocked (effect in Electron 156 not run here; E7-T01b `wasmCsp` probe confirms). The `<meta>` tag and the header in `security.ts` must change together.

## (4) Canvas 2D `filter`

| Fact | Value | Source |
|---|---|---|
| `CanvasRenderingContext2D.filter` | Chrome 52 | BC |
| `OffscreenCanvasRenderingContext2D.filter` | Chrome 69 | BC |
| Accepted values | "similar to the CSS filter property and accepts the same values", including `blur()` | MF |
| blur length | "A CSS <length>. Applies a Gaussian blur to the drawing. It defines the value of the standard deviation to the Gaussian function" | MF |

So `ctx.filter = 'blur(<n>px)'` is supported in Chromium 156 and n is the Gaussian σ in pixels: upstream σ = intensity/5 × H/1080 maps directly (A-E7-5). Pixel agreement with upstream's GPU blur is not documented: E7-T02c pixel check.

## (5) opencut-wasm 0.2.10 (npm, read from the installed package)

- Licence: `"license": "MIT"` in `package.json`; no LICENSE file ships (`files` lists only the .wasm and three JS/d.ts files). Repository `https://github.com/opencut/opencut`.
- Exports (`opencut_wasm.js`): `TICKS_PER_SECOND, applyEffectPasses, applyMaskFeather, floorToFrame, formatTimecode, getCompositorCanvas, getLastFrameProfile, guessTimecodeFormat, initCompositor, initializeGpu, isFrameAligned, lastFrameTime, mediaTime{Add,Clamp,FromFrame,FromSeconds,Max,Min,Sub,ToFrame,ToSeconds}, parseTimecode, releaseTexture, renderFrame, resizeCompositor, roundToFrame, snappedSeekTime, uploadTexture`.
- GPU signatures (`.d.ts`): `initializeGpu(): Promise<void>`; `applyEffectPasses(options: any): OffscreenCanvas`; `applyMaskFeather(options: any): OffscreenCanvas`; `initCompositor(w,h): void`; `getCompositorCanvas(): HTMLCanvasElement`; `renderFrame(options: any): void`; `uploadTexture(options: any): void`; `releaseTexture(id): void`. The `options` shapes are untyped (`any`).
- Loading: `opencut_wasm.js` does `import * as wasm from "./opencut_wasm_bg.wasm"` then `wasm.__wbindgen_start()` (ESM-integration form). Node/Electron cannot import it as is; Vite needs a wasm plugin, which emits the .wasm as an asset and instantiates it with `fetch` plus `WebAssembly.instantiate`. That needs `'wasm-unsafe-eval'` (3); `connect-src 'self'` already allows the same-origin fetch. Exact Vite wiring: **UNVERIFIED**, E7-T01b.
- WebGPU vs WebGL2: the glue (`opencut_wasm_bg.js`) imports `navigator.gpu` (`__wbg_gpu_*`), `requestAdapter`, `WorkerGlobalScope`, `getContext` and `instanceof WebGL2RenderingContext`; the binary embeds `wgpu-core/wgpu-hal 29.0.1` including `gles/` sources. So a WebGL2 (GLES) backend is compiled in alongside WebGPU. Whether `initializeGpu` falls back to it when `requestAdapter` returns null is **UNVERIFIED**: upstream `rust/wasm/src/gpu.rs` could not be fetched (GitHub API and raw returned 404 for the pinned `cf5e79e9`); E7-T01b should call `initializeGpu()` with `navigator.gpu` undefined.
- The compositor path needs a DOM/offscreen canvas and uploaded textures per frame; E7-T01b measures it.

## Summary

GPU path feasible only with a CSP change: Electron 45.5.0 ships Chromium 156, where WebGPU is on by default on macOS and Windows (Linux only on supported GPUs) with no Electron switch known, and Canvas 2D `blur()` works on both context types with n = σ. But opencut-wasm is loaded as a WebAssembly module, which `script-src 'self'` blocks; it needs `'wasm-unsafe-eval'` (Chrome 97+) in both `security.ts` and `index.html`, via `kine-spec-change` to spec 12 §3. Without that change the canvas path (A-E7-2 default) is the only option. Adapter availability on real machines, the WebGL2 fallback and the Vite wiring remain UNVERIFIED for E7-T01b.
