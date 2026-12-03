// `app-media://p/<projectId>/<assetId>[?v=proxy|poster|original]` (03 §7, 12 §7). Files are addressed by
// asset id only: main asks the engine (`media.resolve`, Q-1-29) for the path, never builds one from the URL.
// Error bodies are fixed strings, no response ever carries an absolute path (S3.4).
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { HostRpcCallError } from './host-rpc';

export const MEDIA_SCHEME = 'app-media';
const MEDIA_HOST = 'p';
const VARIANTS: ReadonlySet<string> = new Set(['proxy', 'poster', 'original']);

const CACHE_OK = 'private, max-age=31536000, immutable'; // 03 §7: a new file is a new id
const CACHE_ERR = 'no-store'; // P10-i

export interface RangeResult {
  status: 200 | 206 | 416;
  start: number;
  end: number;
}

/**
 * Single-range `Range` parsing against a file size (RFC 9110 §14.2). Missing, malformed, multi-range
 * and non-integer headers are ignored (200 whole file); unsatisfiable ones give 416.
 */
export function parseRange(header: string | null | undefined, size: number): RangeResult {
  const full: RangeResult = { status: 200, start: 0, end: Math.max(size - 1, 0) };
  if (header == null || header === '') return full;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (m === null || (m[1] === '' && m[2] === '')) return full;
  const unsatisfiable: RangeResult = { status: 416, start: 0, end: 0 };
  if (m[1] === '') {
    const n = Number(m[2]);
    if (!Number.isSafeInteger(n)) return full;
    if (n === 0 || size === 0) return unsatisfiable;
    return { status: 206, start: Math.max(size - n, 0), end: size - 1 };
  }
  const start = Number(m[1]);
  if (!Number.isSafeInteger(start)) return full;
  let end: number;
  if (m[2] === '') {
    end = size - 1;
  } else {
    end = Number(m[2]);
    if (!Number.isSafeInteger(end) || end < start) return full;
  }
  if (start >= size) return unsatisfiable;
  return { status: 206, start, end: Math.min(end, size - 1) };
}

/** `variant` is `proxy|poster|original`, or `default` when the URL has no `?v=` (the engine picks by kind). */
export type MediaResolve = (projectId: string, assetId: string, variant: string) => Promise<{ absPath: string; mime: string } | null>;

export interface MediaRequest {
  url: string;
  method: string;
  headers: { get(name: string): string | null };
}

export interface MediaDeps {
  resolve: MediaResolve;
}

function fixed(status: 403 | 404, extra: Record<string, string> = {}): Response {
  return new Response(status === 403 ? 'forbidden' : 'not found', {
    status,
    headers: { 'Content-Type': 'text/plain', 'Cache-Control': CACHE_ERR, ...extra },
  });
}

/** A path segment that is a plain id: non-empty, no separators, dots-only or control characters. */
function cleanId(raw: string): string | null {
  let id: string;
  try {
    id = decodeURIComponent(raw);
  } catch {
    return null;
  }
  // eslint-disable-next-line no-control-regex -- control characters are rejected on purpose
  if (id === '' || /^\.+$/.test(id) || /[/\\\u0000-\u001f]/.test(id)) return null;
  return id;
}

function parseMediaUrl(raw: string): { projectId: string; assetId: string; variant: string } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== `${MEDIA_SCHEME}:` || url.hostname !== MEDIA_HOST) return null;
  const parts = url.pathname.split('/').filter((s) => s !== '');
  if (parts.length !== 2) return null;
  const projectId = cleanId(parts[0]!);
  const assetId = cleanId(parts[1]!);
  if (projectId === null || assetId === null) return null;
  const v = url.searchParams.get('v');
  if (v !== null && !VARIANTS.has(v)) return null;
  return { projectId, assetId, variant: v ?? 'default' };
}

/** Header-safe mime: a `type/subtype` token, never CR/LF or other controls; else octet-stream. */
const SAFE_MIME = /^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/;
const safeMime = (mime: string): string => (SAFE_MIME.test(mime) ? mime : 'application/octet-stream');

export async function handleMediaRequest(request: MediaRequest, deps: MediaDeps): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return fixed(404);
  const target = parseMediaUrl(request.url);
  if (target === null) return fixed(404);

  let resolved: { absPath: string; mime: string } | null;
  try {
    resolved = await deps.resolve(target.projectId, target.assetId, target.variant);
  } catch (e) {
    // The engine reports a path outside the project root as `permission_denied` (12 §7); everything
    // else (engine down, timeout, bug) is indistinguishable from "not available": 404, fixed body.
    return e instanceof HostRpcCallError && e.code === 'permission_denied' ? fixed(403) : fixed(404);
  }
  if (resolved === null) return fixed(404);

  // One fd: stat and stream the same open file (no check/open race); only regular files are served.
  let fh: fs.promises.FileHandle;
  try {
    fh = await fs.promises.open(resolved.absPath, 'r');
  } catch {
    return fixed(404);
  }
  let size: number;
  try {
    const st = await fh.stat();
    if (!st.isFile()) {
      await fh.close();
      return fixed(404);
    }
    size = st.size;
  } catch {
    await fh.close().catch(() => undefined);
    return fixed(404);
  }

  try {
    return await respond(request, method, fh, size, safeMime(resolved.mime));
  } catch {
    await fh.close().catch(() => undefined);
    return fixed(404);
  }
}

async function respond(request: MediaRequest, method: string, fh: fs.promises.FileHandle, size: number, mime: string): Promise<Response> {
  const range = parseRange(request.headers.get('range'), size);
  const base = { 'Content-Type': mime, 'Accept-Ranges': 'bytes' };
  if (range.status === 416) {
    await fh.close();
    return new Response(null, { status: 416, headers: { ...base, 'Cache-Control': CACHE_ERR, 'Content-Range': `bytes */${size}` } });
  }
  const length = size === 0 ? 0 : range.end - range.start + 1;
  const headers: Record<string, string> = { ...base, 'Cache-Control': CACHE_OK, 'Content-Length': String(length) };
  if (range.status === 206) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
  if (method === 'HEAD' || length === 0) {
    await fh.close();
    return new Response(null, { status: range.status, headers });
  }
  // createReadStream owns and closes the handle at end/destroy.
  const body = Readable.toWeb(fs.createReadStream('', { fd: fh, start: range.start, end: range.end })) as ReadableStream<Uint8Array>;
  return new Response(body, { status: range.status, headers });
}
