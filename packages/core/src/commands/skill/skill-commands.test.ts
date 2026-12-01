import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import { query } from '../../queries/skill-list';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command as del } from './delete';
import { command as save } from './save';
import { command as setEnabled } from './set-enabled';

function rig() {
  const root = mkdtempSync(join(tmpdir(), 'kine-skillcmd-'));
  const kv: Record<string, unknown> = {};
  const trashed: string[] = [];
  const events: unknown[] = [];
  const settings = { get: (k: string) => kv[k] ?? (k === 'skills.added' ? {} : []), set: (k: string, v: unknown) => void (kv[k] = v) };
  const svc: Record<string, unknown> = {
    settings,
    appEvents: { transaction: (_w: unknown, fn: () => unknown) => fn(), emit: (e: unknown) => void events.push(e) },
    appDb: { sqlite: { transaction: (fn: () => unknown) => fn } },
    hostRpc: { call: (_m: string, a: { absPath: string }) => { trashed.push(a.absPath); return Promise.resolve({}); } },
  };
  const engine = { paths: { userData: join(root, 'ud'), resources: join(root, 'res') }, get: (k: string) => svc[k] } as unknown as EngineContext;
  return { ctx: { client: { id: 'c', permissions: [] }, now: Date.UTC(2026, 11, 2), engine } as HandlerCtx, kv, trashed, events };
}

describe('skill commands and query', () => {
  it('are discovered', () => {
    for (const t of ['skill.save', 'skill.duplicate', 'skill.delete', 'skill.setEnabled']) expect(discoverCommands().has(t)).toBe(true);
  });
  it('save → list → disable → delete (trash via host)', async () => {
    const { ctx, kv, trashed, events } = rig();
    expect(await save.handle(ctx, { name: 'my-style', description: 'D', instructions: 'B' })).toEqual({ name: 'my-style', warnings: [] });
    expect(kv['skills.added']).toHaveProperty('my-style');
    await setEnabled.handle(ctx, { name: 'my-style', enabled: false });
    expect(kv['skills.disabled']).toEqual(['my-style']);
    const rows = await query.handle(ctx, {});
    expect(rows).toMatchObject([{ name: 'my-style', description: 'D', instructions: 'B', builtIn: false, enabled: false }]);
    await del.handle(ctx, { name: 'my-style' });
    expect(trashed).toHaveLength(1);
    expect(kv['skills.disabled']).toEqual([]);
    expect(events.length).toBeGreaterThan(0);
  });
  it('a validation failure is invalid_request carrying the 11 §4 code', async () => {
    const { ctx } = rig();
    await expect(save.handle(ctx, { name: 'Bad', description: 'D', instructions: '' })).rejects.toMatchObject({
      kine: { code: 'invalid_request', providerCode: 'name_format' },
    });
  });
});
