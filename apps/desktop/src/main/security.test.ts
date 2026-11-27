import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { WebContents } from 'electron';
import { APP_ORIGIN, applySecurityHandlers, isAppOrigin, resolveAppFile, windowOpenHandler } from './security';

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
      session: { setPermissionRequestHandler: () => {} },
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
