import { describe, expect, it } from 'vitest';
import { createHostRpcClient, type HostRpcChannel } from '../../host/host-rpc';
import type { EngineContext } from '../../modules';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command } from './open-url';

/** Fake main: records `rpc` requests and answers like host-rpc.ts in main (allow-list decided there). */
function rig(allow: (url: string) => boolean) {
  const sent: Array<{ method: string; params: unknown }> = [];
  let listener: ((m: unknown) => void) | undefined;
  const channel: HostRpcChannel = {
    post(m) {
      const r = m as { kind: string; id: string; method: string; params: { url: string } };
      if (r.kind !== 'rpc') return;
      sent.push({ method: r.method, params: r.params });
      queueMicrotask(() =>
        listener?.(
          allow(r.params.url)
            ? { kind: 'rpc.result', id: r.id, ok: true, data: null }
            : { kind: 'rpc.result', id: r.id, ok: false, error: { code: 'permission_denied', message: 'url is not on the external link allow-list', retryable: false, at: 1 } },
        ),
      );
    },
    onMessage(cb) {
      listener = cb;
      return () => (listener = undefined);
    },
  };
  const rpc = createHostRpcClient(channel);
  const engine = { get: (k: string) => ({ hostRpc: rpc })[k as 'hostRpc'] } as unknown as EngineContext;
  return { sent, ctx: { client: { id: 'c', permissions: [] }, now: 1, engine } as HandlerCtx };
}

describe('shell.openUrl (Q-1-91)', () => {
  it('is discovered by convention, on the app stream', () => {
    expect(discoverCommands().get('shell.openUrl')?.stream).toBe('app');
  });
  it('forwards the url to host RPC shell.openExternal and returns {}', async () => {
    const { ctx, sent } = rig(() => true);
    const out = await command.handle(ctx, command.payload.parse({ url: 'https://code.claude.com/docs/en/setup.md' }));
    expect(out).toEqual({});
    expect(sent).toEqual([{ method: 'shell.openExternal', params: { url: 'https://code.claude.com/docs/en/setup.md' } }]);
  });
  it('surfaces main\'s allow-list refusal', async () => {
    const { ctx } = rig(() => false);
    await expect(command.handle(ctx, { url: 'https://evil.example/' })).rejects.toMatchObject({ kine: { code: 'permission_denied' } });
  });
  it('rejects an empty url at the schema', () => {
    expect(command.payload.safeParse({ url: '' }).success).toBe(false);
  });
});
