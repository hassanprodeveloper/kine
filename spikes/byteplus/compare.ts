// S1.4 throwaway: pure frame comparison helpers (Q-S-r8). No network.
import { classifySubmit } from './lib.ts';

// Q-S-r8: mean absolute per-channel difference (0..255 scale) after `sips -s format bmp`; threshold 2/255.
export const SEED_THRESHOLD = 2;

type Bmp = { width: number; height: number; rgb: Uint8Array };

// Decodes uncompressed (BI_RGB) 24/32 bpp BMP, either row order. Alpha is dropped. Returns RGB top-down.
function decodeBmp(buf: Buffer): Bmp {
  if (buf.length < 54 || buf.toString('ascii', 0, 2) !== 'BM') throw new Error('not a BMP');
  const dataOffset = buf.readUInt32LE(10);
  const width = buf.readInt32LE(18);
  const rawH = buf.readInt32LE(22);
  const bpp = buf.readUInt16LE(28);
  const compression = buf.readUInt32LE(30);
  const headerSize = buf.readUInt32LE(14);
  if (headerSize < 40) throw new Error(`unsupported BMP DIB header size: ${headerSize}`);
  if (buf.readUInt16LE(26) !== 1) throw new Error('invalid BMP: planes != 1');
  if (dataOffset < 14 + headerSize) throw new Error('invalid BMP: pixel data offset overlaps header');
  if (bpp !== 24 && bpp !== 32) throw new Error(`unsupported bits per pixel: ${bpp}`);
  if (compression !== 0) throw new Error(`unsupported BMP compression: ${compression}`);
  const height = Math.abs(rawH);
  const bottomUp = rawH > 0;
  const stride = Math.ceil((bpp * width) / 32) * 4;
  if (width <= 0 || height === 0 || dataOffset + stride * height > buf.length) throw new Error('truncated or invalid BMP');
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const srcRow = bottomUp ? height - 1 - y : y;
    for (let x = 0; x < width; x++) {
      const o = dataOffset + srcRow * stride + x * (bpp / 8);
      const d = (y * width + x) * 3;
      rgb[d] = buf[o + 2]; rgb[d + 1] = buf[o + 1]; rgb[d + 2] = buf[o];
    }
  }
  return { width, height, rgb };
}

export function bmpMeanAbsDiff(a: Buffer, b: Buffer): number {
  const A = decodeBmp(a);
  const B = decodeBmp(b);
  if (A.width !== B.width || A.height !== B.height) throw new Error(`dimension mismatch: ${A.width}x${A.height} vs ${B.width}x${B.height}`);
  let sum = 0;
  for (let i = 0; i < A.rgb.length; i++) sum += Math.abs(A.rgb[i] - B.rgb[i]);
  return sum / A.rgb.length;
}

// Tri-state (Q-S-r8): true = last-frame hashes identical or diff <= 2/255; false = both frames compared and diff > 2/255;
// null = inconclusive (no diff available: download/sips failure, non-macOS) -> re-run, never "unsupported".
export function seedVerdict(r: { frameHashEqual: boolean; meanAbsDiff: number | null }): boolean | null {
  if (r.frameHashEqual) return true;
  if (r.meanAbsDiff === null) return null;
  return r.meanAbsDiff <= SEED_THRESHOLD;
}

// Create-call failure for the seed probe. Only a 4xx that names `seed` is evidence of "unsupported" (false).
export type CreateError = { httpStatus: number; hasId: boolean; code?: string | null; message?: string | null };
export function classifySeedCreateError(e: CreateError): { class: 'submitted' | 'rejected' | 'unknown'; verdict: false | null; reason: string } {
  const cls = classifySubmit(e.httpStatus, e.hasId);
  if (cls === 'submitted') return { class: cls, verdict: null, reason: 'accepted; no error' };
  if (cls === 'unknown') return { class: cls, verdict: null, reason: `inconclusive: HTTP ${e.httpStatus} without a task id; a billed task may exist, re-run (do not count as seed unsupported)` };
  const text = `${e.code ?? ''} ${e.message ?? ''}`;
  if ([401, 403, 429].includes(e.httpStatus) || /quota|insufficient|balance|rate.?limit|unauthori[sz]ed|forbidden|credit/i.test(text))
    return { class: cls, verdict: null, reason: `inconclusive: auth/quota/rate error (HTTP ${e.httpStatus}), re-run` };
  if (/seed/i.test(text)) return { class: cls, verdict: false, reason: `create rejected and the error names seed (HTTP ${e.httpStatus})` };
  return { class: cls, verdict: null, reason: `inconclusive: HTTP ${e.httpStatus} rejection does not name seed, re-run` };
}
