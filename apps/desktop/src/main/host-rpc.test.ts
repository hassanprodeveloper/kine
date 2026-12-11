import { describe, expect, it, vi } from 'vitest';
import { createExportFolderChooser, exportDialogDefault, videosFolder, HostRpcCallError, HostRpcServer, type HostRpcChannel, type HostRpcDeps } from './host-rpc';
import { SecretVaultError } from './secret-vault';

function setup(over: Partial<HostRpcDeps> = {}) {
  type Sent = Record<string, unknown> & { id: string };
  const sent: Sent[] = [];
  const listeners = new Set<(m: unknown) => void>();
  const channel: HostRpcChannel = {
    post: (m) => void sent.push(m as Sent),
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
  };
  const deps: HostRpcDeps = {
    vault: {
      encrypt: vi.fn(async (p: string) => ({ ciphertextB64: Buffer.from(p).toString('base64') })),
      decrypt: vi.fn(async (c: string) => ({ plaintext: Buffer.from(c, 'base64').toString(), shouldReEncrypt: false })),
    },
    shell: { trashItem: vi.fn(async () => undefined), showItemInFolder: vi.fn(), openExternal: vi.fn(async () => undefined) },
    openDirectory: vi.fn(async () => '/chosen'),
    openFile: vi.fn(async () => '/chosen/a.png'),
    chooseExportFolder: vi.fn(async () => '/chosen/out'),
    notify: vi.fn(),
    jobsInFlight: vi.fn(),
    warn: vi.fn(),
    now: () => 7,
    ...over,
  };
  const server = new HostRpcServer(channel, deps);
  server.start();
  const send = async (m: unknown) => {
    listeners.forEach((cb) => cb(m));
    await new Promise((r) => setTimeout(r, 0));
  };
  return { server, sent, deps, send, deliver: send };
}

describe('HostRpcServer (engine -> main)', () => {
  it('answers secrets.encrypt / decrypt round trip', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'a', method: 'secrets.encrypt', params: { plaintext: 'k' } });
    expect(t.sent[0]).toEqual({ kind: 'rpc.result', id: 'a', ok: true, data: { ciphertextB64: 'aw==' } });
    await t.send({ kind: 'rpc', id: 'b', method: 'secrets.decrypt', params: { ciphertextB64: 'aw==' } });
    expect(t.sent[1]).toEqual({ kind: 'rpc.result', id: 'b', ok: true, data: { plaintext: 'k', shouldReEncrypt: false } });
  });

  it('jobs.inFlight hands the count to main; a negative count is invalid', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'j', method: 'jobs.inFlight', params: { count: 3 } });
    expect(t.deps.jobsInFlight).toHaveBeenCalledWith(3);
    expect(t.sent[0]).toEqual({ kind: 'rpc.result', id: 'j', ok: true, data: null });
    await t.send({ kind: 'rpc', id: 'k', method: 'jobs.inFlight', params: { count: -1 } });
    expect(t.deps.jobsInFlight).toHaveBeenCalledTimes(1);
  });

  it('export.abortRender calls the optional dep with the id, and is a no-op without it', async () => {
    const abortRender = vi.fn();
    const t = setup({ abortRender });
    await t.send({ kind: 'rpc', id: 'x', method: 'export.abortRender', params: { exportId: 'e1' } });
    expect(abortRender).toHaveBeenCalledWith('e1');
    expect(t.sent[0]).toEqual({ kind: 'rpc.result', id: 'x', ok: true, data: null });
    const u = setup();
    await u.send({ kind: 'rpc', id: 'y', method: 'export.abortRender', params: { exportId: 'e1' } });
    expect(u.sent[0]).toEqual({ kind: 'rpc.result', id: 'y', ok: true, data: null });
  });

  it('rejects zod-invalid messages (no reply) and invalid params (invalid_request, no echo)', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: '', method: 'secrets.encrypt' });
    await t.send('junk');
    expect(t.sent).toHaveLength(0);
    await t.send({ kind: 'rpc', id: 'c', method: 'secrets.encrypt', params: { plaintext: '', extra: 'TOPSECRET' } });
    expect(t.sent[0]).toMatchObject({ id: 'c', ok: false, error: { code: 'invalid_request' } });
    expect(JSON.stringify(t.sent)).not.toContain('TOPSECRET');
    await t.send({ kind: 'rpc', id: 'd', method: 'nope', params: {} });
    expect(t.sent[1]).toMatchObject({ id: 'd', ok: false, error: { code: 'invalid_request' } });
  });

  it('forwards a vault failure with its fixed message; other errors are opaque', async () => {
    const t = setup({
      vault: {
        encrypt: async () => Promise.reject(new SecretVaultError('Secure storage is not available on this system')),
        decrypt: async () => Promise.reject(new Error('leak: SECRET123')),
      },
    });
    await t.send({ kind: 'rpc', id: 'a', method: 'secrets.encrypt', params: { plaintext: 'k' } });
    expect(t.sent[0]).toMatchObject({ ok: false, error: { code: 'internal', message: 'Secure storage is not available on this system' } });
    await t.send({ kind: 'rpc', id: 'b', method: 'secrets.decrypt', params: { ciphertextB64: 'aw==' } });
    expect(t.sent[1]).toMatchObject({ ok: false, error: { message: 'secrets.decrypt failed' } });
    expect(JSON.stringify(t.sent)).not.toContain('SECRET123');
  });

  it('shell.* require absolute paths; openExternal enforces the allow-list', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'a', method: 'shell.trashItem', params: { absPath: 'relative/x' } });
    expect(t.sent[0]).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(t.deps.shell.trashItem).not.toHaveBeenCalled();
    await t.send({ kind: 'rpc', id: 'b', method: 'shell.trashItem', params: { absPath: '/abs/x' } });
    expect(t.sent[1]).toMatchObject({ ok: true, data: null });
    await t.send({ kind: 'rpc', id: 'c', method: 'shell.showItemInFolder', params: { absPath: '/abs/x' } });
    expect(t.deps.shell.showItemInFolder).toHaveBeenCalledWith('/abs/x');
    await t.send({ kind: 'rpc', id: 'd', method: 'shell.openExternal', params: { url: 'http://github.com' } });
    expect(t.sent[3]).toMatchObject({ ok: false, error: { code: 'permission_denied' } });
    await t.send({ kind: 'rpc', id: 'e', method: 'shell.openExternal', params: { url: 'https://github.com/x' } });
    expect(t.sent[4]).toMatchObject({ ok: true });
    expect(t.deps.shell.openExternal).toHaveBeenCalledTimes(1);
  });

  it('shell.revealPath shows an absolute folder in the file manager (DL-95 (6))', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'a', method: 'shell.revealPath', params: { path: 'relative' } });
    expect(t.sent[0]).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(t.deps.shell.showItemInFolder).not.toHaveBeenCalled();
    await t.send({ kind: 'rpc', id: 'b', method: 'shell.revealPath', params: { path: '/data/Kine' } });
    expect(t.sent[1]).toMatchObject({ ok: true, data: null });
    expect(t.deps.shell.showItemInFolder).toHaveBeenCalledWith('/data/Kine');
  });

  it('rejects paths containing a .. segment', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'a', method: 'shell.trashItem', params: { absPath: '/abs/../etc/x' } });
    expect(t.sent[0]).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    await t.send({ kind: 'rpc', id: 'b', method: 'shell.trashItem', params: { absPath: '/abs/..x/y' } });
    expect(t.sent[1]).toMatchObject({ ok: true });
    expect(t.deps.shell.trashItem).toHaveBeenCalledTimes(1);
  });

  it('dialog.openDirectory returns the path or null', async () => {
    const t = setup({ openDirectory: async () => null });
    await t.send({ kind: 'rpc', id: 'a', method: 'dialog.openDirectory', params: {} });
    expect(t.sent[0]).toEqual({ kind: 'rpc.result', id: 'a', ok: true, data: { path: null } });
  });
});

describe('dialog.openFile (Q-2-52, Q-2-65)', () => {
  const filters = [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }];
  it('passes the filters to the dep and returns the path, or null on cancel', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'a', method: 'dialog.openFile', params: { filters } });
    expect(t.deps.openFile).toHaveBeenCalledWith(filters);
    expect(t.sent[0]).toEqual({ kind: 'rpc.result', id: 'a', ok: true, data: { path: '/chosen/a.png' } });
    const c = setup({ openFile: async () => null });
    await c.send({ kind: 'rpc', id: 'b', method: 'dialog.openFile', params: { filters } });
    expect(c.sent[0]).toEqual({ kind: 'rpc.result', id: 'b', ok: true, data: { path: null } });
  });
  it('rejects invalid params (dotted extension) without calling the dialog', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'a', method: 'dialog.openFile', params: { filters: [{ name: 'x', extensions: ['.png'] }] } });
    expect(t.deps.openFile).not.toHaveBeenCalled();
    expect(t.sent[0]).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });
});

describe('HostRpcServer (main -> engine)', () => {
  it('calls media.resolve and resolves with the validated result', async () => {
    const t = setup();
    const p = t.server.call('media.resolve', { projectId: 'p', assetId: 'a', variant: 'orig' });
    expect(t.sent[0]).toMatchObject({ kind: 'rpc', method: 'media.resolve', params: { projectId: 'p', assetId: 'a', variant: 'orig' } });
    await t.deliver({ kind: 'rpc.result', id: t.sent[0].id, ok: true, data: { absPath: '/p/a', mime: 'video/mp4' } });
    await expect(p).resolves.toEqual({ absPath: '/p/a', mime: 'video/mp4' });
  });

  it('rejects in-flight calls when the engine goes down', async () => {
    const t = setup();
    const p = t.server.call('media.resolve', { projectId: 'p', assetId: 'a', variant: 'orig' });
    const assertion = expect(p).rejects.toThrow('engine exited');
    t.server.engineDown();
    await assertion;
  });


  it('rejects on an error result and on timeout', async () => {
    const t = setup({ timeoutMs: 5 });
    const p = t.server.call('media.resolve', { projectId: 'p', assetId: 'a', variant: 'orig' });
    const assertion = expect(p).rejects.toThrow('bad');
    await t.deliver({ kind: 'rpc.result', id: t.sent[0].id, ok: false, error: { code: 'internal', message: 'bad', retryable: false, at: 1 } });
    await assertion;
    await expect(t.server.call('media.resolve', { projectId: 'p', assetId: 'a', variant: 'orig' })).rejects.toThrow(/timed out/);
  });

  it('rejects with a typed error carrying the code of the engine error', async () => {
    const t = setup();
    const p = t.server.call('media.resolve', { projectId: 'p', assetId: 'a', variant: 'orig' });
    const caught = p.catch((e: unknown) => e);
    await t.deliver({ kind: 'rpc.result', id: t.sent[0].id, ok: false, error: { code: 'permission_denied', message: 'media.resolve failed', retryable: false, at: 1 } });
    const err = await caught;
    expect(err).toBeInstanceOf(HostRpcCallError);
    expect(err).toMatchObject({ name: 'HostRpcCallError', code: 'permission_denied' });
  });
});

describe('dialog.chooseExportFolder (DL-101)', () => {
  it('passes defaultPath to the dep and returns the path or null', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'a', method: 'dialog.chooseExportFolder', params: { defaultPath: '/last' } });
    expect(t.deps.chooseExportFolder).toHaveBeenCalledWith('/last');
    expect(t.sent[0]).toMatchObject({ ok: true, data: { path: '/chosen/out' } });
    const c = setup({ chooseExportFolder: async () => null });
    await c.send({ kind: 'rpc', id: 'b', method: 'dialog.chooseExportFolder', params: { defaultPath: null } });
    expect(c.sent[0]).toMatchObject({ ok: true, data: { path: null } });
  });
  it('rejects params without defaultPath', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'a', method: 'dialog.chooseExportFolder', params: {} });
    expect(t.sent[0]).toMatchObject({ ok: false });
  });
});

describe('export folder chooser (DL-101 (1)(2))', () => {
  const films = '/films';
  it('default: remembered folder, else videos, else the films root when getPath throws', () => {
    const ok = { getPath: () => '/Users/me/Movies' };
    const bad = { getPath: () => { throw new Error('unknown path'); } };
    expect(exportDialogDefault('/last', ok, films)).toBe('/last');
    expect(exportDialogDefault(null, ok, films)).toBe('/Users/me/Movies');
    expect(exportDialogDefault(null, bad, films)).toBe(films);
    expect(exportDialogDefault('relative', bad, films)).toBe(films);
  });
  it('opens a directory dialog with createDirectory; cancel is null', async () => {
    const show = vi.fn(async () => ({ canceled: false, filePaths: ['/pick'] }));
    const choose = createExportFolderChooser({ dialog: { showOpenDialog: show }, app: { getPath: () => '/v' }, filmsRoot: films, getWindow: () => null });
    expect(await choose(null)).toBe('/pick');
    expect(show).toHaveBeenCalledWith(null, { defaultPath: '/v', properties: ['openDirectory', 'createDirectory'] });
    const cancel = createExportFolderChooser({ dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) }, app: { getPath: () => '/v' }, filmsRoot: films, getWindow: () => null });
    expect(await cancel('/last')).toBeNull();
  });
  it('a non-absolute pick is dropped', async () => {
    const choose = createExportFolderChooser({ dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: ['rel'] }) }, app: { getPath: () => '/v' }, filmsRoot: films, getWindow: () => null });
    expect(await choose(null)).toBeNull();
  });
});

describe('videosFolder (DL-101 (1))', () => {
  it('is the absolute Videos path, else null', () => {
    expect(videosFolder({ getPath: () => '/Users/me/Movies' })).toBe('/Users/me/Movies');
    expect(videosFolder({ getPath: () => 'rel' })).toBeNull();
    expect(videosFolder({ getPath: () => { throw new Error('no'); } })).toBeNull();
  });
});

describe('preload surface (03 §6, E4-T03b)', () => {
  it('exposes only the listed keys, and exportRender has exactly the six calls', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../preload/index.ts', import.meta.url), 'utf8');
    const body = src.slice(src.indexOf("exposeInMainWorld('kine', {"));
    const top = [...body.matchAll(/^ {2}(?:async )?([A-Za-z]+)(?:\(|:|,)/gm)].map((m) => m[1]);
    expect(top).toEqual(['post', 'onMessage', 'getPathForFile', 'onPortReset', 'onEngineFatal', 'relaunch', 'exportRender']);
    const rr = src.slice(src.indexOf('const exportRender = {'), src.indexOf('};', src.indexOf('const exportRender = {')));
    expect([...rr.matchAll(/^ {2}([A-Za-z]+):/gm)].map((m) => m[1])).toEqual(['open', 'writeAudio', 'startVideo', 'writeFrame', 'finish', 'abort']);
  });
});

describe('freesound.* (E5-T05a, A-E5-9)', () => {
  const cipher = Buffer.from('the-plain-key').toString('base64');
  const row = { id: 7, name: 'Rain', username: 'ann', license: 'Creative Commons 0', duration: 2, url: 'https://freesound.org/people/ann/sounds/7/', previews: { 'preview-hq-mp3': 'https://cdn.freesound.org/p/7.mp3' } };
  const waitFor = async (t: { sent: unknown[] }, n: number) => {
    for (let i = 0; i < 100 && t.sent.length < n; i++) await new Promise((r) => setTimeout(r, 5));
  };

  it('freesound.search decrypts with the vault, calls Freesound and replies with the filtered rows', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ count: 2, next: null, results: [row, { ...row, id: 8, license: 'Attribution NonCommercial' }] }), { status: 200 }));
    const t = setup({ fetch: fetchFn as unknown as typeof fetch });
    await t.send({ kind: 'rpc', id: 's', method: 'freesound.search', params: { ciphertextB64: cipher, query: 'rain', page: 1 } });
    await waitFor(t, 1);
    expect(t.deps.vault.decrypt).toHaveBeenCalledWith(cipher);
    expect(t.sent[0]).toMatchObject({ id: 's', ok: true, data: { count: 2, next: false, results: [{ soundId: 7, license: 'cc0', durationMs: 2000 }] } });
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, { headers: Record<string, string> }];
    expect(init.headers.Authorization).toBe('Token the-plain-key');
    expect(JSON.stringify(t.sent)).not.toContain('the-plain-key');
  });

  it('forwards the code and fixed message of a Freesound failure, never the key', async () => {
    const t = setup({ fetch: (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch });
    await t.send({ kind: 'rpc', id: 's', method: 'freesound.search', params: { ciphertextB64: cipher, query: 'rain', page: 1 } });
    await waitFor(t, 1);
    expect(t.sent[0]).toMatchObject({ ok: false, error: { code: 'auth_invalid', message: 'Freesound did not accept the key' } });
    expect(JSON.stringify(t.sent)).not.toContain('the-plain-key');
  });

  it('freesound.download streams to destAbs and replies with the credit; a relative destAbs is refused', async () => {
    const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'kine-hrpc-'));
    try {
      const fetchFn = async (u: string) => (u.includes('/apiv2/sounds/') ? new Response(JSON.stringify(row), { status: 200 }) : new Response('mp3-bytes', { status: 200 }));
      const t = setup({ fetch: fetchFn as unknown as typeof fetch });
      const dest = join(dir, 'a.part');
      await t.send({ kind: 'rpc', id: 'd', method: 'freesound.download', params: { ciphertextB64: cipher, soundId: 7, destAbs: dest } });
      await waitFor(t, 1);
      expect(readFileSync(dest, 'utf8')).toBe('mp3-bytes');
      expect(t.sent[0]).toMatchObject({ ok: true, data: { credit: { source: 'freesound', soundId: 7, license: 'cc0', author: 'ann' } } });
      await t.send({ kind: 'rpc', id: 'r', method: 'freesound.download', params: { ciphertextB64: cipher, soundId: 7, destAbs: 'rel/a.part' } });
      await waitFor(t, 2);
      expect(t.sent[1]).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects params that carry a plaintext key field', async () => {
    const t = setup();
    await t.send({ kind: 'rpc', id: 'p', method: 'freesound.search', params: { ciphertextB64: cipher, query: 'x', page: 1, key: 'plain' } });
    expect(t.sent[0]).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });
});
