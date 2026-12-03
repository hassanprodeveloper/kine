import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openAppDb } from '../../app/db';
import { createProviderSettingsRepo } from '../../app/provider-settings';
import { catalogModules } from '../../catalog.module';
import { createCatalog } from '../../catalog';
import type { EngineContext } from '../../modules';
import { command } from './update-settings';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const catalog = createCatalog(catalogModules);
const models = catalog.models();

function rig() {
  const dir = mkdtempSync(join(tmpdir(), 'kine-ps-'));
  dirs.push(dir);
  const migrations = resolve(__dirname, '../../../../../migrations');
  const appDb = openAppDb({ userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations });
  const engine = { get: (k: string) => (k === 'appDb' ? appDb : k === 'catalog' ? catalog : undefined) } as unknown as EngineContext;
  return { appDb, ctx: { client: { id: 'c', permissions: ['*'] }, now: 1, engine } };
}
const fam = (limit: 'max' | 'null') => models.find((m) => (limit === 'max' ? m.limits.concurrencyMax !== null : m.limits.concurrencyMax === null))!;

describe('provider.updateSettings', () => {
  it('stores a value at or below a non-null maximum', async () => {
    const m = fam('max');
    const { appDb, ctx } = rig();
    await command.handle(ctx, { provider: m.provider, family: m.family, concurrency: 1, accountTier: 'pro' });
    expect(createProviderSettingsRepo(appDb).get(m.provider, m.family)).toMatchObject({ concurrency: 1, accountTier: 'pro', enabled: true });
  });
  it('refuses a value above a non-null maximum with invalid_request', async () => {
    const m = fam('max');
    const { appDb, ctx } = rig();
    await expect(async () => command.handle(ctx, { provider: m.provider, family: m.family, concurrency: m.limits.concurrencyMax! + 1 })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    expect(createProviderSettingsRepo(appDb).list()).toEqual([]);
  });
  it('accepts any positive integer when the maximum is null', async () => {
    const m = fam('null');
    const { appDb, ctx } = rig();
    await command.handle(ctx, { provider: m.provider, family: m.family, concurrency: 50 });
    expect(createProviderSettingsRepo(appDb).get(m.provider, m.family)?.concurrency).toBe(50);
  });
  it('refuses an unknown family and keeps other fields on a later partial update', async () => {
    const m = fam('null');
    const { appDb, ctx } = rig();
    await expect(async () => command.handle(ctx, { provider: 'nope', family: 'x', concurrency: 1 })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    await command.handle(ctx, { provider: m.provider, family: m.family, concurrency: 4 });
    await command.handle(ctx, { provider: m.provider, family: m.family, enabled: false });
    expect(createProviderSettingsRepo(appDb).get(m.provider, m.family)).toMatchObject({ concurrency: 4, enabled: false });
  });
});
