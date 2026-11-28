import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HostRpcCallError } from './host-rpc';
import { handleMediaRequest, parseRange, type MediaResolve } from './media-protocol';

const SIZE = 1000;

describe('parseRange', () => {
  it('no header -> 200 whole file', () => {
    expect(parseRange(null, SIZE)).toEqual({ status: 200, start: 0, end: 999 });
    expect(parseRange('', SIZE)).toEqual({ status: 200, start: 0, end: 999 });
  });
  it('bytes=0-, a-b, a-, clipped end, suffix', () => {
    expect(parseRange('bytes=0-', SIZE)).toEqual({ status: 206, start: 0, end: 999 });
    expect(parseRange('bytes=100-199', SIZE)).toEqual({ status: 206, start: 100, end: 199 });
    expect(parseRange('bytes=900-', SIZE)).toEqual({ status: 206, start: 900, end: 999 });
    expect(parseRange('bytes=900-5000', SIZE)).toEqual({ status: 206, start: 900, end: 999 });
    expect(parseRange('bytes=-500', SIZE)).toEqual({ status: 206, start: 500, end: 999 });
    expect(parseRange('bytes=-5000', SIZE)).toEqual({ status: 206, start: 0, end: 999 });
  });
  it('unsatisfiable -> 416', () => {
    expect(parseRange('bytes=1000-', SIZE).status).toBe(416);
    expect(parseRange('bytes=5000-6000', SIZE).status).toBe(416);
    expect(parseRange('bytes=-0', SIZE).status).toBe(416);
    expect(parseRange('bytes=0-', 0).status).toBe(416);
  });
  it('malformed, multi-range and unsafe numbers are ignored -> 200', () => {
    for (const h of ['bytes=abc', 'bytes=', 'bytes=-', 'items=0-1', '0-10', 'bytes=10-5', 'bytes=0-1,5-9', 'bytes=-1-2', 'bytes=1.5-3', 'bytes=99999999999999999999-']) {
      expect(parseRange(h, SIZE), h).toEqual({ status: 200, start: 0, end: 999 });
    }
  });
});

describe('handleMediaRequest', () => {
  let dir: string;
  let file: string;
  const content = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251));
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-media-'));
    file = path.join(dir, 'v.mp4');
    fs.writeFileSync(file, content);
    fs.writeFileSync(path.join(dir, 'empty.mp4'), '');
    fs.mkdirSync(path.join(dir, 'adir'));
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const known: Record<string, { absPath: string; mime: string }> = {};
  const resolve: MediaResolve = vi.fn(async (projectId, assetId, variant) => {
    if (projectId !== 'proj') return null;
    if (assetId === 'forbidden') throw new HostRpcCallError('permission_denied', 'media.resolve failed');
    if (assetId === 'boom') throw new Error(`explode ${dir}`);
    const key = `${assetId}:${variant}`;
    return Object.hasOwn(known, key) ? known[key]! : null;
  });
  beforeAll(() => {
    known['vid:default'] = { absPath: file, mime: 'video/mp4' };
    known['vid:original'] = { absPath: file, mime: 'video/mp4' };
    known['empty:default'] = { absPath: path.join(dir, 'empty.mp4'), mime: 'video/mp4' };
    known['crlf:default'] = { absPath: file, mime: 'video/mp4\r\nX-Evil: 1' };
    known['dir:default'] = { absPath: path.join(dir, 'adir'), mime: 'video/mp4' };
    known['ghost:default'] = { absPath: path.join(dir, 'nope.mp4'), mime: 'video/mp4' };
  });

  const req = (u: string, headers: Record<string, string> = {}, method = 'GET') => ({ url: u, method, headers: new Headers(headers) });
  const go = (u: string, headers?: Record<string, string>, method?: string) => handleMediaRequest(req(u, headers, method), { resolve });
  const bodyOf = async (r: Response) => Buffer.from(await r.arrayBuffer());
  const OK_CC = 'private, max-age=31536000, immutable';

  it('full GET -> 200 with Accept-Ranges, length, immutable cache', async () => {
    const r = await go('app-media://p/proj/vid');
    expect(r.status).toBe(200);
    expect(r.headers.get('accept-ranges')).toBe('bytes');
    expect(r.headers.get('content-length')).toBe('1000');
    expect(r.headers.get('content-type')).toBe('video/mp4');
    expect(r.headers.get('cache-control')).toBe(OK_CC);
    expect(await bodyOf(r)).toEqual(content);
    expect(resolve).toHaveBeenCalledWith('proj', 'vid', 'default');
  });

  it('?v= passes the variant; unknown variant -> 404', async () => {
    expect((await go('app-media://p/proj/vid?v=original')).status).toBe(200);
    expect(resolve).toHaveBeenLastCalledWith('proj', 'vid', 'original');
    expect((await go('app-media://p/proj/vid?v=../../x')).status).toBe(404);
    expect((await go('app-media://p/proj/vid?v=')).status).toBe(404);
  });

  it('Range bytes=0-, a-b, -n -> 206 with Content-Range and the right bytes', async () => {
    for (const [h, s, e] of [['bytes=0-', 0, 999], ['bytes=100-199', 100, 199], ['bytes=-500', 500, 999]] as const) {
      const r = await go('app-media://p/proj/vid', { Range: h });
      expect(r.status).toBe(206);
      expect(r.headers.get('content-range')).toBe(`bytes ${s}-${e}/1000`);
      expect(r.headers.get('content-length')).toBe(String(e - s + 1));
      expect(await bodyOf(r)).toEqual(content.subarray(s, e + 1));
    }
  });

  it('unsatisfiable range -> 416 with Content-Range bytes */size and no-store', async () => {
    const r = await go('app-media://p/proj/vid', { Range: 'bytes=99999-' });
    expect(r.status).toBe(416);
    expect(r.headers.get('content-range')).toBe('bytes */1000');
    expect(r.headers.get('cache-control')).toBe('no-store');
  });

  it('an unsafe mime (CR/LF) falls back to octet-stream instead of throwing', async () => {
    const r = await go('app-media://p/proj/crlf');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/octet-stream');
    expect(r.headers.get('x-evil')).toBeNull();
  });

  it('HEAD has headers and no body', async () => {
    const r = await go('app-media://p/proj/vid', { Range: 'bytes=0-9' }, 'HEAD');
    expect(r.status).toBe(206);
    expect(r.headers.get('content-length')).toBe('10');
    expect(await bodyOf(r)).toHaveLength(0);
  });

  it('empty file -> 200 length 0; any range -> 416', async () => {
    const r = await go('app-media://p/proj/empty');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-length')).toBe('0');
    expect((await go('app-media://p/proj/empty', { Range: 'bytes=0-' })).status).toBe(416);
  });

  it('404: unknown id, missing file, directory, prototype keys, bad shapes, other methods; 403 forbidden', async () => {
    const cases: [string, number][] = [
      ['app-media://p/proj/nope', 404],
      ['app-media://p/proj/ghost', 404],
      ['app-media://p/proj/dir', 404],
      ['app-media://p/proj/constructor', 404],
      ['app-media://p/proj/__proto__', 404],
      ['app-media://p/proj/toString', 404],
      ['app-media://p/constructor/vid', 404],
      ['app-media://p/proj', 404],
      ['app-media://p/proj/vid/extra', 404],
      ['app-media://q/proj/vid', 404],
      ['app-media://p/proj/%2e%2e', 404],
      ['app-media://p/proj/a%2Fb', 404],
      ['app-media://p/proj/a%5Cb', 404],
      ['app-media://p/proj/a%00b', 404],
      ['app-media://p/proj/%ZZ', 404],
      ['app-media://p/proj/boom', 404],
      ['app-media://p/proj/forbidden', 403],
    ];
    for (const [u, status] of cases) {
      const r = await go(u);
      expect(r.status, u).toBe(status);
      expect(r.headers.get('cache-control'), u).toBe('no-store');
      const body = await r.text();
      expect(body, u).toBe(status === 403 ? 'forbidden' : 'not found');
      expect(body).not.toContain(dir);
    }
    expect((await go('app-media://p/proj/vid', {}, 'POST')).status).toBe(404);
  });

  it('no response header carries an absolute path', async () => {
    const r = await go('app-media://p/proj/vid', { Range: 'bytes=0-9' });
    const all = JSON.stringify([...r.headers.entries()]);
    expect(all).not.toContain(dir);
    expect(all).not.toContain(path.sep + 'v.mp4');
  });
});
