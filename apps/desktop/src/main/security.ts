import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { WebContents } from 'electron';

export const APP_SCHEME = 'app';
export const APP_HOST = 'kine';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

/** 12 §3 CSP, exact. Same value as the meta tag in src/renderer/index.html. */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' app-media: data: blob:",
  "media-src 'self' app-media: blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** True for the app origin (Q-F-29), or the dev-server origin when one is supplied (dev builds only). */
export function isAppOrigin(url: string, devUrl?: string): boolean {
  try {
    const u = new URL(url);
    // Non-special schemes report origin 'null' in Node, so compare protocol + host.
    if (u.protocol === `${APP_SCHEME}:` && u.host === APP_HOST) return true;
    if (devUrl === undefined || devUrl === '') return false;
    return u.origin === new URL(devUrl).origin;
  } catch {
    return false;
  }
}

export function windowOpenHandler(): { action: 'deny' } {
  return { action: 'deny' };
}

/** Map an app:// URL to a file under `root`; null on foreign host or path escape (Q-F-29). */
export function resolveAppFile(root: string, url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${APP_SCHEME}:` || parsed.host !== APP_HOST) return null;
  let pathname: string;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0') || pathname.includes('\\')) return null;
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(root, rel);
  const back = path.relative(root, file);
  if (back === '' || back === '..' || back.startsWith('..' + path.sep) || path.isAbsolute(back)) return null;
  return file;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

/** Content-Type for a file name (Q-F-33); unknown extensions are octet-stream. */
export function mimeFor(file: string): string {
  return MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}

/** Serve an app:// request from `root` via node:fs (Q-F-33); no file: URLs. */
export async function serveAppRequest(root: string, url: string): Promise<Response> {
  const notFound = (): Response => new Response('Not found', { status: 404 });
  const file = resolveAppFile(root, url);
  if (file === null) return notFound();
  try {
    const body = await readFile(file);
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': mimeFor(file), 'Content-Security-Policy': CSP },
    });
  } catch {
    return notFound();
  }
}

/** 12 §3: window-open denied, navigation blocked off-origin, permissions denied except the microphone (audio only, app origin). */
export function applySecurityHandlers(webContents: WebContents, devUrl?: string, opts: { platform?: NodeJS.Platform; askMicAccess?: () => Promise<boolean> } = {}): void {
  webContents.setWindowOpenHandler(windowOpenHandler);
  const guard = (event: { url: string; preventDefault: () => void }): void => {
    if (!isAppOrigin(event.url, devUrl)) event.preventDefault();
  };
  webContents.on('will-navigate', guard);
  webContents.on('will-frame-navigate', guard);
  webContents.on('will-redirect', guard);
  const mic = opts.askMicAccess ?? defaultAskMicAccess;
  const darwin = (opts.platform ?? process.platform) === 'darwin';
  webContents.session.setPermissionRequestHandler((_wc, permission, callback, details) => {
    if (!allowMicrophoneRequest(permission, details, devUrl)) return callback(false);
    // macOS asks the OS once; a denied answer stays denied without a prompt (12 §3).
    if (darwin) void mic().then(callback, () => callback(false));
    else callback(true);
  });
  // Whether getUserMedia consults the check handler is UNVERIFIED (12 §3), so it carries the same rule.
  webContents.session.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => allowMicrophoneCheck(permission, requestingOrigin, details, devUrl));
}

/** 12 §3: only `media` for audio alone, asked by the main frame of the app origin. */
export function allowMicrophoneRequest(permission: string, details: { mediaTypes?: readonly string[]; securityOrigin?: string; isMainFrame?: boolean }, devUrl?: string): boolean {
  const types = details.mediaTypes;
  return (
    permission === 'media' &&
    Array.isArray(types) && types.length === 1 && types[0] === 'audio' &&
    details.isMainFrame === true &&
    typeof details.securityOrigin === 'string' && isAppOrigin(details.securityOrigin, devUrl)
  );
}

export function allowMicrophoneCheck(permission: string, requestingOrigin: string, details: { mediaType?: string }, devUrl?: string): boolean {
  return permission === 'media' && details.mediaType === 'audio' && isAppOrigin(requestingOrigin, devUrl);
}

const defaultAskMicAccess = async (): Promise<boolean> => (await import('electron')).systemPreferences.askForMediaAccess('microphone');

/** 12 §4 / DL-V15-T09: the first `--remote-debugging-*` or `--inspect*` argv entry in a packaged build, else null. */
export function forbiddenDebugSwitch(argv: string[], isPackaged: boolean): string | null {
  if (!isPackaged) return null;
  return argv.find((a) => a.startsWith('--remote-debugging-') || a.startsWith('--inspect')) ?? null;
}
