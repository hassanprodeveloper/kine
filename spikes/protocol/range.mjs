// Pure helpers for the app-media:// spike (S3.4). Spike code, never imported by the app.
import fs from 'node:fs';
import path from 'node:path';

/**
 * Parse an HTTP Range header (single byte range) against a file size.
 * @returns {{status: 200|206|416, start: number, end: number}}
 *  - no/malformed/multi-range header -> 200, whole file (RFC 9110: ignore invalid Range)
 *  - satisfiable                      -> 206, inclusive [start, end] clipped to size-1
 *  - unsatisfiable                    -> 416 (caller sends `Content-Range: bytes * /size`)
 */
export function parseRange(header, size) {
  const full = { status: 200, start: 0, end: Math.max(size - 1, 0) };
  if (header == null || header === '') return full;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m || (m[1] === '' && m[2] === '')) return full;
  const unsat = { status: 416, start: 0, end: 0 };
  if (m[1] === '') {
    // suffix: last N bytes
    const n = Number(m[2]);
    if (!Number.isSafeInteger(n)) return full;
    if (n === 0 || size === 0) return unsat;
    return { status: 206, start: Math.max(size - n, 0), end: size - 1 };
  }
  const start = Number(m[1]);
  if (!Number.isSafeInteger(start)) return full;
  let end;
  if (m[2] === '') {
    end = size - 1;
  } else {
    end = Number(m[2]);
    if (!Number.isSafeInteger(end) || end < start) return full; // invalid -> ignore header
  }
  if (start >= size) return unsat;
  return { status: 206, start, end: Math.min(end, size - 1) };
}

/**
 * 12-security §7: resolved path must be inside the project root
 * (`path.relative` not starting with `..`, no symlink escape via `fs.realpath`).
 * @returns {{ok: true, path: string} | {ok: false, reason: 'outside'|'missing'}}
 */
export function resolveContained(root, rel) {
  let realRoot;
  let real;
  try {
    realRoot = fs.realpathSync(root);
  } catch {
    return { ok: false, reason: 'missing' };
  }
  const candidate = path.resolve(realRoot, rel);
  // Lexical check first so a traversal never touches the filesystem outside the root.
  if (!isInside(realRoot, candidate)) return { ok: false, reason: 'outside' };
  try {
    real = fs.realpathSync(candidate);
  } catch {
    return { ok: false, reason: 'missing' };
  }
  if (!isInside(realRoot, real)) return { ok: false, reason: 'outside' };
  return { ok: true, path: real };
}

function isInside(root, target) {
  const r = path.relative(root, target);
  return r !== '' && r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r);
}

/**
 * Own-property lookup of projects[projectId].assets[assetId]. Plain-object ids such as
 * `constructor`, `__proto__`, `toString` must be unknown (-> 404), never inherited members.
 * @returns {{project: object, asset: object} | null}
 */
export function lookupAsset(projects, projectId, assetId) {
  if (!Object.hasOwn(projects, projectId)) return null;
  const project = projects[projectId];
  if (project == null || typeof project !== 'object' || !Object.hasOwn(project, 'assets')) return null;
  if (!Object.hasOwn(project.assets, assetId)) return null;
  return { project, asset: project.assets[assetId] };
}
