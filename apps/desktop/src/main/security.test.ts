import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { WebContents } from 'electron';
import {
  allowMicrophoneCheck,
  allowMicrophoneRequest,
  APP_ORIGIN,
  applySecurityHandlers,
  CSP,
  forbiddenDebugSwitch,
  isAppOrigin,
  mimeFor,
  resolveAppFile,
  serveAppRequest,
  windowOpenHandler,
} from './security';

describe('isAppOrigin', () => {
  it('accepts the app origin', () => {
    expect(APP_ORIGIN).toBe('app://kine');
    expect(isAppOrigin('app://kine/index.html')).toBe(true);
  });
  it('rejects everything else', () => {
    for (const u of ['https://example.com', 'file:///x', 'about:blank', 'app://evil/index.html', 'not a url']) {
      expect(isAppOrigin(u)).toBe(false);
    }
  });
  it('accepts the dev server origin only when given', () => {
    expect(isAppOrigin('http://localhost:5173/', undefined)).toBe(false);
    expect(isAppOrigin('http://localhost:5173/x', 'http://localhost:5173/')).toBe(true);
  });
});

describe('windowOpenHandler', () => {
  it('denies', () => {
    expect(windowOpenHandler()).toEqual({ action: 'deny' });
  });
});

describe('resolveAppFile', () => {
  const root = path.resolve('/srv/renderer');
  it('maps / to index.html and plain paths under root', () => {
    expect(resolveAppFile(root, 'app://kine/')).toBe(path.join(root, 'index.html'));
    expect(resolveAppFile(root, 'app://kine/assets/a.js')).toBe(path.join(root, 'assets/a.js'));
  });
  it('allows names that merely start with two dots', () => {
    expect(resolveAppFile(root, 'app://kine/..foo')).toBe(path.join(root, '..foo'));
  });
  it('rejects escapes and foreign hosts', () => {
    expect(resolveAppFile(root, 'app://kine/..%2f..%2fetc/hosts')).toBeNull();
    expect(resolveAppFile(root, 'app://kine/%2e%2e%2f%2e%2e%2fetc/hosts')).toBeNull();
    // URL parsing already collapses dot segments, so this stays inside root (and 404s if absent).
    expect(resolveAppFile(root, 'app://kine/../../etc/hosts')).toBe(path.join(root, 'etc/hosts'));
    expect(resolveAppFile(root, 'app://kine/a%5C..%5C..%5Cb')).toBeNull();
    expect(resolveAppFile(root, 'app://kine/a%00b')).toBeNull();
    expect(resolveAppFile(root, 'app://other/index.html')).toBeNull();
  });
});

describe('applySecurityHandlers', () => {
  it('guards will-navigate, will-frame-navigate and will-redirect', () => {
    const handlers = new Map<string, (e: { url: string; preventDefault: () => void }) => void>();
    const wc = {
      setWindowOpenHandler: () => {},
      on: (name: string, fn: (e: { url: string; preventDefault: () => void }) => void) => handlers.set(name, fn),
      session: { setPermissionRequestHandler: () => {}, setPermissionCheckHandler: () => {} },
    } as unknown as WebContents;
    applySecurityHandlers(wc);
    for (const name of ['will-navigate', 'will-frame-navigate', 'will-redirect']) {
      let prevented = false;
      handlers.get(name)!({ url: 'https://example.com', preventDefault: () => (prevented = true) });
      expect(prevented).toBe(true);
      prevented = false;
      handlers.get(name)!({ url: 'app://kine/index.html', preventDefault: () => (prevented = true) });
      expect(prevented).toBe(false);
    }
  });
});

describe('mimeFor', () => {
  it('maps the extensions electron-vite emits', () => {
    const table: Record<string, string> = {
      'a.html': 'text/html; charset=utf-8',
      'a.js': 'text/javascript; charset=utf-8',
      'a.mjs': 'text/javascript; charset=utf-8',
      'a.css': 'text/css; charset=utf-8',
      'a.json': 'application/json; charset=utf-8',
      'a.map': 'application/json; charset=utf-8',
      'a.svg': 'image/svg+xml',
      'a.png': 'image/png',
      'a.jpg': 'image/jpeg',
      'a.webp': 'image/webp',
      'a.woff': 'font/woff',
      'a.woff2': 'font/woff2',
      'a.ico': 'image/x-icon',
      'A.JS': 'text/javascript; charset=utf-8',
    };
    for (const [f, t] of Object.entries(table)) expect(mimeFor(f)).toBe(t);
  });
  it('falls back to octet-stream', () => {
    expect(mimeFor('a.xyz')).toBe('application/octet-stream');
    expect(mimeFor('noext')).toBe('application/octet-stream');
  });
});

describe('serveAppRequest', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-app-'));
  fs.mkdirSync(path.join(root, 'assets'));
  fs.writeFileSync(path.join(root, 'index.html'), '<html></html>');
  fs.writeFileSync(path.join(root, 'assets', 'a.js'), 'console.log(1)');
  fs.mkdirSync(path.join(root, 'dir'));

  it('serves a file with content type and the exact CSP header', async () => {
    const res = await serveAppRequest(root, 'app://kine/assets/a.js');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/javascript; charset=utf-8');
    expect(res.headers.get('Content-Security-Policy')).toBe(CSP);
    expect(await res.text()).toBe('console.log(1)');
  });
  it('serves / as index.html', async () => {
    const res = await serveAppRequest(root, 'app://kine/');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
  });
  it('404s for missing files, directories, escapes and foreign hosts', async () => {
    for (const u of ['app://kine/nope.js', 'app://kine/dir', 'app://kine/..%2f..%2fetc/hosts', 'app://other/index.html']) {
      const res = await serveAppRequest(root, u);
      expect(res.status).toBe(404);
    }
  });
});

describe('microphone permission (12 §3, V14-T04)', () => {
  const ok = { mediaTypes: ['audio'], securityOrigin: 'app://kine/', isMainFrame: true };
  it('request: only media + audio-only + main frame + app origin', () => {
    expect(allowMicrophoneRequest('media', ok)).toBe(true);
    expect(allowMicrophoneRequest('media', { ...ok, mediaTypes: ['audio', 'video'] })).toBe(false);
    expect(allowMicrophoneRequest('media', { ...ok, mediaTypes: ['video'] })).toBe(false);
    expect(allowMicrophoneRequest('media', { ...ok, securityOrigin: 'https://example.com' })).toBe(false);
    expect(allowMicrophoneRequest('media', { ...ok, isMainFrame: false })).toBe(false);
    expect(allowMicrophoneRequest('geolocation', ok)).toBe(false);
  });
  it('check: only media + audio from the app origin', () => {
    expect(allowMicrophoneCheck('media', 'app://kine/', { mediaType: 'audio' })).toBe(true);
    expect(allowMicrophoneCheck('media', 'app://kine/', { mediaType: 'video' })).toBe(false);
    expect(allowMicrophoneCheck('media', 'https://example.com', { mediaType: 'audio' })).toBe(false);
    expect(allowMicrophoneCheck('notifications', 'app://kine/', {})).toBe(false);
  });
  it('installs both handlers; on macOS the OS answer decides, a denial stays denied', async () => {
    let req!: (wc: unknown, p: string, cb: (ok: boolean) => void, d: unknown) => void;
    let chk!: (wc: unknown, p: string, o: string, d: unknown) => boolean;
    const wc = {
      setWindowOpenHandler: () => {},
      on: () => {},
      session: { setPermissionRequestHandler: (f: typeof req) => (req = f), setPermissionCheckHandler: (f: typeof chk) => (chk = f) },
    } as unknown as WebContents;
    applySecurityHandlers(wc, undefined, { platform: 'darwin', askMicAccess: async () => false });
    expect(chk(null, 'media', 'app://kine/', { mediaType: 'audio' })).toBe(true);
    const answer = (p: string, d: unknown) => new Promise<boolean>((res) => req(null, p, res, d));
    expect(await answer('media', ok)).toBe(false); // the OS said no
    expect(await answer('media', { ...ok, mediaTypes: ['video'] })).toBe(false);
    applySecurityHandlers(wc, undefined, { platform: 'win32' });
    expect(await answer('media', ok)).toBe(true);
  });
});

describe('forbiddenDebugSwitch', () => {
  it('hits remote-debugging and inspect switches when packaged', () => {
    expect(forbiddenDebugSwitch(['kine', '--remote-debugging-port=9222'], true)).toBe('--remote-debugging-port=9222');
    expect(forbiddenDebugSwitch(['kine', '--remote-debugging-pipe'], true)).toBe('--remote-debugging-pipe');
    expect(forbiddenDebugSwitch(['kine', '--inspect-brk'], true)).toBe('--inspect-brk');
    expect(forbiddenDebugSwitch(['kine', '--', '--inspect=1'], true)).toBe('--inspect=1');
  });
  it('is null unpackaged or for ordinary argv', () => {
    expect(forbiddenDebugSwitch(['kine', '--remote-debugging-port=9222'], false)).toBeNull();
    expect(forbiddenDebugSwitch(['kine', '--no-sandbox', 'file.kine'], true)).toBeNull();
  });
});
