import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import type { EngineContext, EngineServices } from '../modules';
import appDbModule from './app-db.module';

function mkCtx(dir: string, videos?: string) {
  const svc: Partial<EngineServices> = {};
  const ctx = {
    paths: { userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../migrations'), ...(videos ? { videos } : {}) },
    host: {},
    boot: { devFlags: [], testMode: true },
    now: () => 0,
    get: (k: keyof EngineServices) => svc[k],
    provide: (k: keyof EngineServices, v: never) => void (svc[k] = v),
    has: (k: keyof EngineServices) => k in svc,
  } as unknown as EngineContext;
  return ctx;
}

it('DL-101 (1): seeds lastExportDir with paths.videos only while it is null', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kine-mod-'));
  const vids = join(dir, 'stub-videos');
  const a = mkCtx(dir, vids);
  await appDbModule.init(a);
  expect(a.get('settings').get('lastExportDir')).toBe(vids);
  a.get('settings').set('lastExportDir', join(dir, 'picked'));
  await appDbModule.stop?.(a);
  const b = mkCtx(dir, vids);
  await appDbModule.init(b);
  expect(b.get('settings').get('lastExportDir')).toBe(join(dir, 'picked'));
  await appDbModule.stop?.(b);
  rmSync(dir, { recursive: true, force: true });
});

it('DL-101 (1): without paths.videos lastExportDir stays null', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kine-mod-'));
  const c = mkCtx(dir);
  await appDbModule.init(c);
  expect(c.get('settings').get('lastExportDir')).toBeNull();
  await appDbModule.stop?.(c);
  rmSync(dir, { recursive: true, force: true });
});

it('init on a temp userData creates a migrated app.db and provides appDb + settings', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kine-mod-'));
  const svc: Partial<EngineServices> = {};
  const ctx = {
    paths: { userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../migrations') },
    host: {},
    boot: { devFlags: [], testMode: true },
    now: () => 0,
    get: (k: keyof EngineServices) => svc[k],
    provide: (k: keyof EngineServices, v: never) => void (svc[k] = v),
    has: (k: keyof EngineServices) => k in svc,
  } as unknown as EngineContext;
  await appDbModule.init(ctx);
  expect(existsSync(join(dir, 'app.db'))).toBe(true);
  const tables = ctx.get('appDb').sqlite.prepare("SELECT name FROM sqlite_master WHERE name='settings'").all();
  expect(tables).toHaveLength(1);
  expect(ctx.get('settings').get('llm.default')).toBe('claude-cli');
  expect(ctx.get('appDb').readOnly).toBe(false);
  await appDbModule.stop?.(ctx);
  rmSync(dir, { recursive: true, force: true });
});
