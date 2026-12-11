import { expect, test } from '@playwright/test';

// DL-134 (5) / E7-T01b: runs the renderer probe in the fixture page and records the JSON. It never asserts a capability.
test('GPU probe result is well formed and recorded', async ({ page }, info) => {
  await page.goto('/?fixture=editor-overlays&source=live');
  // The fixture server root is src/renderer, so the card's module path is served as /editor/render/gpu/probe.ts.
  const url = '/editor/render/gpu/probe.ts';
  const result = await page.evaluate(async (u) => {
    const mod = await import(/* @vite-ignore */ u);
    return mod.probeRenderer();
  }, url);
  info.annotations.push({ type: 'gpu-probe', description: JSON.stringify(result) });
  console.log('GPU_PROBE ' + JSON.stringify(result));

  expect(Object.keys(result).sort()).toEqual(
    ['canvasFilter', 'gpuError', 'gpuInit', 'wasmCompiles', 'wasmError', 'webgl2', 'webgpu'],
  );
  for (const k of ['webgpu', 'webgl2', 'wasmCompiles', 'canvasFilter']) expect(typeof result[k]).toBe('boolean');
  expect(['ok', 'failed', 'skipped']).toContain(result.gpuInit);
  for (const k of ['wasmError', 'gpuError']) expect(result[k] === null || typeof result[k] === 'string').toBe(true);
});
