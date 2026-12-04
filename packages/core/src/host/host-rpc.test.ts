import { describe, expect, it } from 'vitest';
import { kineError } from '../errors';
import { createHostRpcClient, type HostRpcChannel } from './host-rpc';

function pair() {
  const toMain: unknown[] = [];
  const listeners = new Set<(m: unknown) => void>();
  const channel: HostRpcChannel = {
    post: (m) => void toMain.push(m),
    onMessage: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
  return { channel, toMain, deliver: (m: unknown) => listeners.forEach((cb) => cb(m)) };
}

describe('HostRpcClient', () => {
  it('a call-only client on a shared channel never answers main requests, so the serving client does', async () => {
    const p = pair();
    createHostRpcClient(p.channel, { serve: false }); // registered first, like the engine's notify client
    const server = createHostRpcClient(p.channel);
    server.handle('media.resolve', () => ({ absPath: '/p/a.jpg', mime: 'image/jpeg' }));
    p.deliver({ kind: 'rpc', id: 'm1', method: 'media.resolve', params: { projectId: 'P', assetId: 'A', variant: 'default' } });
    await new Promise((r) => setTimeout(r, 0));
    expect(p.toMain).toEqual([{ kind: 'rpc.result', id: 'm1', ok: true, data: { absPath: '/p/a.jpg', mime: 'image/jpeg' } }]);
  });

  it('sends a request and resolves with the validated result', async () => {
    const p = pair();
    const c = createHostRpcClient(p.channel);
    const out = c.call('secrets.encrypt', { plaintext: 'k' });
    const req = p.toMain[0] as { kind: string; id: string; method: string; params: unknown };
    expect(req).toMatchObject({ kind: 'rpc', method: 'secrets.encrypt', params: { plaintext: 'k' } });
    p.deliver({ kind: 'rpc.result', id: req.id, ok: true, data: { ciphertextB64: 'AAA=' } });
    await expect(out).resolves.toEqual({ ciphertextB64: 'AAA=' });
  });

  it('rejects with the KineError carried by an error result', async () => {
    const p = pair();
    const c = createHostRpcClient(p.channel);
    const out = c.call('secrets.decrypt', { ciphertextB64: 'AA' });
    const req = p.toMain[0] as { id: string };
    p.deliver({ kind: 'rpc.result', id: req.id, ok: false, error: { code: 'internal', message: 'nope', retryable: false, at: 1 } });
    await expect(out).rejects.toMatchObject({ kine: { code: 'internal', message: 'nope' } });
  });

  it('rejects invalid params before sending and invalid results after', async () => {
    const p = pair();
    const c = createHostRpcClient(p.channel);
    await expect(c.call('secrets.encrypt', { plaintext: '' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    expect(p.toMain).toHaveLength(0);
    const out = c.call('secrets.encrypt', { plaintext: 'k' });
    p.deliver({ kind: 'rpc.result', id: (p.toMain[0] as { id: string }).id, ok: true, data: { wrong: 1 } });
    await expect(out).rejects.toMatchObject({ kine: { code: 'internal' } });
  });

  it('ignores zod-invalid messages and unknown ids', async () => {
    const p = pair();
    const c = createHostRpcClient(p.channel);
    const out = c.call('secrets.encrypt', { plaintext: 'k' });
    const id = (p.toMain[0] as { id: string }).id;
    p.deliver({ kind: 'rpc.result', id, ok: 'yes' });
    p.deliver({ kind: 'rpc.result', id: 'other', ok: true, data: null });
    p.deliver('garbage');
    p.deliver({ kind: 'rpc.result', id, ok: true, data: { ciphertextB64: 'x' } });
    await expect(out).resolves.toEqual({ ciphertextB64: 'x' });
  });

  it('ids carry a random per-client token; a throwing post leaves no pending timer', async () => {
    const a = pair();
    const b = pair();
    void createHostRpcClient(a.channel).call('secrets.encrypt', { plaintext: 'k' }).catch(() => undefined);
    void createHostRpcClient(b.channel).call('secrets.encrypt', { plaintext: 'k' }).catch(() => undefined);
    const ida = (a.toMain[0] as { id: string }).id;
    const idb = (b.toMain[0] as { id: string }).id;
    expect(ida).toMatch(/^h[0-9a-f]{8}-\d+$/);
    expect(ida.split('-')[0]).not.toBe(idb.split('-')[0]);
    const throwing: HostRpcChannel = { post: () => { throw new Error('closed'); }, onMessage: () => () => undefined };
    await expect(createHostRpcClient(throwing, { timeoutMs: 10_000 }).call('secrets.encrypt', { plaintext: 'k' })).rejects.toThrow('closed');
  });

  it('times out a call that never answers', async () => {
    const p = pair();
    const c = createHostRpcClient(p.channel, { timeoutMs: 5 });
    await expect(c.call('secrets.encrypt', { plaintext: 'k' })).rejects.toMatchObject({ kine: { code: 'timeout' } });
  });

  it('serves main -> engine calls registered with handle()', async () => {
    const p = pair();
    const c = createHostRpcClient(p.channel);
    c.handle('media.resolve', (params) => ({ absPath: `/p/${params.assetId}`, mime: 'video/mp4' }));
    p.deliver({ kind: 'rpc', id: 'r1', method: 'media.resolve', params: { projectId: 'p', assetId: 'a', variant: 'orig' } });
    await new Promise((r) => setTimeout(r, 0));
    expect(p.toMain[0]).toEqual({ kind: 'rpc.result', id: 'r1', ok: true, data: { absPath: '/p/a', mime: 'video/mp4' } });
    p.deliver({ kind: 'rpc', id: 'r2', method: 'media.resolve', params: { bad: 1 } });
    p.deliver({ kind: 'rpc', id: 'r3', method: 'nope.method', params: {} });
    await new Promise((r) => setTimeout(r, 0));
    expect(p.toMain[1]).toMatchObject({ id: 'r2', ok: false, error: { code: 'invalid_request' } });
    expect(p.toMain[2]).toMatchObject({ id: 'r3', ok: false, error: { code: 'invalid_request' } });
  });

  it('forwards the code of a thrown KineErrorException with a fixed message, never the detail', async () => {
    const p = pair();
    const c = createHostRpcClient(p.channel);
    c.handle('media.resolve', () => {
      throw kineError('permission_denied', '/secret/abs/path escapes root');
    });
    p.deliver({ kind: 'rpc', id: 'r1', method: 'media.resolve', params: { projectId: 'p', assetId: 'a', variant: 'proxy' } });
    await new Promise((r) => setTimeout(r, 0));
    expect(p.toMain[0]).toMatchObject({ id: 'r1', ok: false, error: { code: 'permission_denied', message: 'media.resolve failed' } });
    expect(JSON.stringify(p.toMain[0])).not.toContain('/secret');
    c.handle('media.resolve', () => {
      throw new Error('boom /secret');
    });
    p.deliver({ kind: 'rpc', id: 'r2', method: 'media.resolve', params: { projectId: 'p', assetId: 'a', variant: 'proxy' } });
    await new Promise((r) => setTimeout(r, 0));
    expect(p.toMain[1]).toMatchObject({ id: 'r2', ok: false, error: { code: 'internal', message: 'media.resolve failed' } });
  });
});
