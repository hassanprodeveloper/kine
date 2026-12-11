import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const init = vi.hoisted(() => ({ fn: vi.fn(async () => undefined) }));
vi.mock('opencut-wasm', () => ({ initializeGpu: () => init.fn() }));

import { probeRenderer } from './probe';

function pixels(centre: number, near: number): Uint8ClampedArray {
  return new Uint8ClampedArray([centre, centre, centre, 255, near, near, near, 255]);
}
function stubCanvas(opts: { webgl2: boolean; centre?: number; near?: number }) {
  class FakeCanvas {
    constructor(public width: number, public height: number) {}
    getContext(kind: string) {
      if (kind === 'webgl2') return opts.webgl2 ? {} : null;
      const d = pixels(opts.centre ?? 200, opts.near ?? 40);
      return {
        filter: '', fillStyle: '', fillRect() {},
        getImageData: (x: number) => ({ data: x === 4 ? d.slice(0, 4) : d.slice(4, 8) }),
      };
    }
  }
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
}

describe('probeRenderer', () => {
  beforeEach(() => {
    init.fn.mockClear();
    init.fn.mockImplementation(async () => undefined);
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({}) } });
    vi.stubGlobal('WebAssembly', { compile: async () => ({}) });
    stubCanvas({ webgl2: true });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('fills every field', async () => {
    expect(await probeRenderer()).toEqual({
      webgpu: true, webgl2: true, wasmCompiles: true, wasmError: null,
      gpuInit: 'ok', gpuError: null, canvasFilter: true,
    });
  });

  it('a throwing step is false with its message; others still run', async () => {
    vi.stubGlobal('WebAssembly', { compile: async () => { throw new Error('CSP blocked wasm'); } });
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => { throw new Error('no adapter'); } } });
    const r = await probeRenderer();
    expect(r.webgpu).toBe(false);
    expect(r.wasmCompiles).toBe(false);
    expect(r.wasmError).toContain('CSP blocked wasm');
    expect(r.webgl2).toBe(true);
    expect(r.canvasFilter).toBe(true);
  });

  it('no gpu in navigator and no webgl2 give false', async () => {
    vi.stubGlobal('navigator', {});
    stubCanvas({ webgl2: false, centre: 255, near: 0 });
    const r = await probeRenderer();
    expect(r.webgpu).toBe(false);
    expect(r.webgl2).toBe(false);
    expect(r.canvasFilter).toBe(false);
  });

  it('does not import opencut-wasm when wasm does not compile', async () => {
    vi.stubGlobal('WebAssembly', { compile: async () => { throw new Error('blocked'); } });
    const r = await probeRenderer();
    expect(r.gpuInit).toBe('skipped');
    expect(init.fn).not.toHaveBeenCalled();
  });

  it('gpu init failure is reported, not thrown', async () => {
    init.fn.mockImplementation(async () => { throw new Error('init boom'); });
    const r = await probeRenderer();
    expect(r.gpuInit).toBe('failed');
    expect(r.gpuError).toContain('init boom');
  });

  it('a hanging step times out after 3 s', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { gpu: { requestAdapter: () => new Promise(() => {}) } });
    const p = probeRenderer();
    await vi.advanceTimersByTimeAsync(3100);
    const r = await p;
    expect(r.webgpu).toBe(false);
    expect(r.wasmCompiles).toBe(true);
  });
});
