import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineContext } from '../../modules';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command } from './pick-directory';

function rig(opts: { testMode: boolean; path: string | null }) {
  const calls: string[] = [];
  const hostRpc = {
    call: (method: string) => {
      calls.push(method);
      return Promise.resolve({ path: opts.path });
    },
  };
  const engine = { boot: { testMode: opts.testMode, devFlags: [] }, get: (k: string) => ({ hostRpc })[k as 'hostRpc'] } as unknown as EngineContext;
  return { calls, ctx: { client: { id: 'c', permissions: [] }, now: 1, engine } as HandlerCtx };
}

afterEach(() => vi.unstubAllEnvs());

describe('app.pickDirectory (Q-1-29)', () => {
  it('is discovered by convention, on the app stream', () => {
    expect(discoverCommands().get('app.pickDirectory')?.stream).toBe('app');
  });
  it('asks the host to open the folder dialog and returns the chosen path', async () => {
    const { ctx, calls } = rig({ testMode: false, path: '/Users/me/Kine' });
    expect(await command.handle(ctx, {})).toEqual({ path: '/Users/me/Kine' });
    expect(calls).toEqual(['dialog.openDirectory']);
  });
  it('returns null when the user cancels', async () => {
    const { ctx } = rig({ testMode: false, path: null });
    expect(await command.handle(ctx, {})).toEqual({ path: null });
  });
  it('honours KINE_TEST_PROJECTS_ROOT only in test mode (the native dialog cannot be driven)', async () => {
    vi.stubEnv('KINE_TEST_PROJECTS_ROOT', '/tmp/kine-root');
    const t = rig({ testMode: true, path: '/dialog' });
    expect(await command.handle(t.ctx, {})).toEqual({ path: '/tmp/kine-root' });
    expect(t.calls).toEqual([]);
    const r = rig({ testMode: false, path: '/dialog' });
    expect(await command.handle(r.ctx, {})).toEqual({ path: '/dialog' });
  });
});
