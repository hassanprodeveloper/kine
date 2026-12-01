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
import { command as select } from './select';
import { command as setEnabled } from './set-enabled';
import { query as selection } from '../../queries/skill-selection';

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
    for (const t of ['skill.save', 'skill.duplicate', 'skill.delete', 'skill.setEnabled', 'skill.import']) expect(discoverCommands().has(t)).toBe(true);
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

describe('skill.select / skill.selection', () => {
  it('are discovered', async () => {
    expect(discoverCommands().has('skill.select')).toBe(true);
  });
  it('Home round-trips through the app setting', async () => {
    const { ctx, kv } = rig();
    await select.handle(ctx, { stepId: 'studio.refinePrompt', names: ['x', 'y', 'x'] });
    expect(kv['skills.selection.studio.refinePrompt']).toEqual(['x', 'y']);
    const svc = ctx.engine as unknown as { get(k: string): { get(k: string): unknown } };
    expect(svc.get('settings').get('skills.selection.studio.refinePrompt')).toEqual(['x', 'y']);
    expect(await selection.handle(ctx, { stepId: 'studio.refinePrompt' })).toEqual({ names: ['x', 'y'] });
  });
  it('a node target round-trips through project kv', async () => {
    const { ctx } = rig();
    const m = new Map<string, string>();
    const db = { sqlite: { prepare: () => ({ get: (k: string) => (m.has(k) ? { v: m.get(k) } : undefined), run: (k: string, v: string) => void m.set(k, v) }) } };
    const open = { db, tx: (fn: (t: typeof db) => void) => fn(db) };
    const engine = { get: (k: string) => (k === 'projects' ? { current: () => open } : (ctx.engine as unknown as { get(k: string): unknown }).get(k)) } as unknown as EngineContext;
    const c2 = { ...ctx, engine };
    await select.handle(c2, { projectId: 'p', targetId: 'n1', stepId: 'script.extract', names: ['a'] });
    expect(m.get('skills.selection:n1:script.extract')).toBe('["a"]');
    expect(await selection.handle(c2, { projectId: 'p', targetId: 'n1', stepId: 'script.extract' })).toEqual({ names: ['a'] });
  });
});
