import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command } from './reveal-data-folder';

function rig(fail = false) {
  const calls: { method: string; params: unknown }[] = [];
  const hostRpc = {
    call: (method: string, params: unknown) => {
      calls.push({ method, params });
      return fail ? Promise.reject(new Error('host failed')) : Promise.resolve(null);
    },
  };
  const engine = { paths: { userData: '/data/Kine' }, get: (k: string) => ({ hostRpc })[k as 'hostRpc'] } as unknown as EngineContext;
  return { calls, ctx: { client: { id: 'c', permissions: [] }, now: 1, engine } as HandlerCtx };
}

describe('app.revealDataFolder (DL-95 (6))', () => {
  it('is discovered by convention, on the app stream', () => {
    expect(discoverCommands().get('app.revealDataFolder')?.stream).toBe('app');
  });
  it('asks the host to reveal paths.userData and returns {}', async () => {
    const { ctx, calls } = rig();
    expect(await command.handle(ctx, {})).toEqual({});
    expect(calls).toEqual([{ method: 'shell.revealPath', params: { path: '/data/Kine' } }]);
  });
  it('lets a host error through', async () => {
    await expect(command.handle(rig(true).ctx, {})).rejects.toThrow('host failed');
  });
});
