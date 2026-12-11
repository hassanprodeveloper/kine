// DL-134 / E7-T01b: a decision-input probe. Nothing in the editor calls it yet (A-E7-2).
export type RendererProbe = {
  webgpu: boolean;
  webgl2: boolean;
  wasmCompiles: boolean;
  wasmError: string | null;
  gpuInit: 'ok' | 'failed' | 'skipped';
  gpuError: string | null;
  canvasFilter: boolean;
};

const STEP_TIMEOUT_MS = 3000;
const EMPTY_WASM = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function withTimeout<T>(run: () => Promise<T> | T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${STEP_TIMEOUT_MS} ms`)), STEP_TIMEOUT_MS);
    Promise.resolve()
      .then(run)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

type Step<T> = { value: T; error: string | null };
async function step<T>(fallback: T, run: () => Promise<T> | T): Promise<Step<T>> {
  try {
    return { value: await withTimeout(run), error: null };
  } catch (e) {
    return { value: fallback, error: message(e) };
  }
}

async function webgpuStep(): Promise<boolean> {
  const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
  if (!('gpu' in nav) || !nav.gpu) return false;
  return (await nav.gpu.requestAdapter()) !== null;
}

function webgl2Step(): boolean {
  return new OffscreenCanvas(1, 1).getContext('webgl2') !== null;
}

function canvasFilterStep(): boolean {
  const ctx = new OffscreenCanvas(9, 9).getContext('2d') as OffscreenCanvasRenderingContext2D | null;
  if (!ctx) return false;
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, 9, 9);
  ctx.filter = 'blur(2px)';
  ctx.fillStyle = 'white';
  ctx.fillRect(4, 4, 1, 1);
  const centre = ctx.getImageData(4, 4, 1, 1).data;
  const near = ctx.getImageData(6, 4, 1, 1).data;
  return (near[0] ?? 0) + (near[1] ?? 0) + (near[2] ?? 0) > 0 && (centre[0] ?? 0) < 255;
}

export async function probeRenderer(): Promise<RendererProbe> {
  const [webgpu, webgl2, wasm, canvasFilter] = await Promise.all([
    step(false, webgpuStep),
    step(false, webgl2Step),
    step(false, async () => { await WebAssembly.compile(EMPTY_WASM); return true; }),
    step(false, canvasFilterStep),
  ]);

  let gpuInit: RendererProbe['gpuInit'] = 'skipped';
  let gpuError: string | null = null;
  if (wasm.value) {
    const init = await step(false, async () => {
      const mod = await import('opencut-wasm');
      await mod.initializeGpu();
      return true;
    });
    gpuInit = init.value ? 'ok' : 'failed';
    gpuError = init.error;
  }

  return {
    webgpu: webgpu.value,
    webgl2: webgl2.value,
    wasmCompiles: wasm.value,
    wasmError: wasm.error,
    gpuInit,
    gpuError,
    canvasFilter: canvasFilter.value,
  };
}
