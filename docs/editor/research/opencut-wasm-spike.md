# opencut-wasm spike: GPU and canvas-filter probe (E7-T01b, 2026-12-11)

Decision input for Q-E7-1. Probe: `apps/desktop/src/renderer/editor/render/gpu/probe.ts`. Run by `DL134-editor-gpu-probe` on the fixture server (headless Chromium from Playwright, not the shipped Electron).

## Headless probe JSON (from the spec run)

```json
{"webgpu":false,"webgl2":true,"wasmCompiles":false,"wasmError":"WebAssembly.compile(): Compiling or instantiating WebAssembly module violates the following Content Security policy directive because 'unsafe-eval' is not an allowed source of script in the following Content Security Policy directive: \"script-src 'self' 'unsafe-inline'\".","gpuInit":"skipped","gpuError":null,"canvasFilter":true}
```

## Against the E7-T01a facts

- Confirms: WebAssembly is blocked by a `script-src` without `'wasm-unsafe-eval'` (E7-T01a (3)); the fixture page's policy blocks `WebAssembly.compile`. The shipped policy (`script-src 'self'`) is stricter, so it blocks too.
- Confirms: Canvas 2D `filter: blur()` works on `OffscreenCanvas` (E7-T01a (4)); `canvasFilter` is true.
- WebGL2 on `OffscreenCanvas` is available here (`webgl2` true).
- Not settled: `webgpu` is false in headless Chromium (no GPU adapter), which says nothing about the shipped app on a real GPU. `gpuInit` was skipped because wasm is blocked, so `initializeGpu()` and its WebGL2 fallback are still UNVERIFIED.
- Vite wiring for the `.wasm` import: not exercised (the import is never reached under the CSP).

## Owner's manual check in the shipped app

Open the built app in demo mode, open DevTools, paste this in the console, and send back the JSON. Note it runs under the real CSP, so `wasmCompiles` is expected false; run it a second time after temporarily adding `'wasm-unsafe-eval'` to `script-src` in a local build to see `gpuInit`.

```js
(async () => {
  const t = (p) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 3000))]);
  const o = {};
  try { o.webgpu = 'gpu' in navigator && (await t(navigator.gpu.requestAdapter())) !== null; } catch (e) { o.webgpu = false; o.webgpuError = String(e); }
  try { o.webgl2 = new OffscreenCanvas(1, 1).getContext('webgl2') !== null; } catch (e) { o.webgl2 = false; }
  try { await t(WebAssembly.compile(new Uint8Array([0,0x61,0x73,0x6d,1,0,0,0]))); o.wasmCompiles = true; } catch (e) { o.wasmCompiles = false; o.wasmError = String(e); }
  try {
    const c = new OffscreenCanvas(9, 9).getContext('2d');
    c.fillStyle = 'black'; c.fillRect(0, 0, 9, 9); c.filter = 'blur(2px)'; c.fillStyle = 'white'; c.fillRect(4, 4, 1, 1);
    const n = c.getImageData(6, 4, 1, 1).data, m = c.getImageData(4, 4, 1, 1).data;
    o.canvasFilter = n[0] + n[1] + n[2] > 0 && m[0] < 255;
  } catch (e) { o.canvasFilter = false; }
  console.log(JSON.stringify(o));
})();
```

`gpuInit` needs the bundled module, so it is only checked by the probe module in a build that allows wasm.

## Recommendation

**CANVAS.** Under the current CSP wasm cannot load, no run has shown `gpuInit` ok, and the headless run has no WebGPU adapter. The canvas path (A-E7-5) is built either way. Revisit to GO-GPU-WITH-CSP only if the owner's check shows an adapter on real hardware and a build with `'wasm-unsafe-eval'` gives `gpuInit` ok; that needs `kine-spec-change` to spec 12 §3.
