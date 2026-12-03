import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command, meta } from './choose-destination';

function rig(picked: string | null, last: string | null) {
  const store: Record<string, unknown> = { lastExportDir: last };
  const calls: unknown[][] = [];
  const parts = {
    settings: { get: (k: string) => store[k], set: (k: string, v: unknown) => void (store[k] = v) },
    hostRpc: { call: (m: string, p: unknown) => (calls.push([m, p]), Promise.resolve({ path: picked })) },
  };
  const engine = { get: (k: 'settings' | 'hostRpc') => parts[k] } as unknown as EngineContext;
  return { store, calls, ctx: { client: { id: 'c', permissions: [] }, now: 1, engine } as HandlerCtx };
}

describe('export.chooseDestination (DL-101)', () => {
  it('is discovered and exports meta', () => {
    expect(discoverCommands().get('export.chooseDestination')).toBeDefined();
    expect(meta.riskClass).toBe('safe');
  });
  it('a pick is returned and remembered; the dialog starts at the last folder', async () => {
    const t = rig('/Users/me/Out', '/Users/me/Old');
    expect(await command.handle(t.ctx, {})).toEqual({ path: '/Users/me/Out' });
    expect(t.calls).toEqual([['dialog.chooseExportFolder', { defaultPath: '/Users/me/Old' }]]);
    expect(t.store.lastExportDir).toBe('/Users/me/Out');
  });
  it('cancel returns null and keeps the setting', async () => {
    const t = rig(null, '/Users/me/Old');
    expect(await command.handle(t.ctx, {})).toEqual({ path: null });
    expect(t.store.lastExportDir).toBe('/Users/me/Old');
  });
});
