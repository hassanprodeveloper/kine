// Every model in the catalog has an adapter (V18-T07): a model that is listed but cannot be called fails here by name.
import { afterEach, describe, expect, it } from 'vitest';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts } from '../host/ports';
import adaptersModule from './adapters.module';
import bytePlusModule from './byteplus/byteplus.module';
import googleModule from './google/google.module';
import klingModule from './kling/kling.module';
import minimaxModule from './minimax/minimax.module';
import openaiModule from './openai/openai.module';

const engines: Engine[] = [];
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
});

describe('adapter coverage', () => {
  it('every catalog model resolves to an adapter', async () => {
    const host = {
      process: { spawn: () => Promise.reject(new Error('no')) },
      clock: { now: () => 1 },
      timers: { setTimeout: () => 0, clearTimeout: () => undefined },
      transport: { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined },
    } as unknown as HostPorts;
    const paths = { userData: '/u', projectsRoot: '/p', resources: '/r', temp: '/t', migrations: '/m' };
    let missing: string[] = [];
    let total = 0;
    const { defineModule } = await import('../modules');
    const probe = defineModule({
      id: 'adapters-invariant-probe',
      dependsOn: ['catalog', 'adapters', 'byteplus', 'openai', 'google', 'kling', 'minimax'],
      init(ctx) {
        const models = ctx.get('catalog').models();
        total = models.length;
        missing = models.filter((m) => ctx.get('adapters').for(m.id) === undefined).map((m) => m.id);
      },
    });
    const engine = await createEngine({
      paths,
      host,
      boot: { devFlags: [], testMode: true },
      modules: [catalogModule, adaptersModule, bytePlusModule, openaiModule, googleModule, klingModule, minimaxModule, probe],
    });
    engines.push(engine);
    expect(total).toBeGreaterThan(0);
    expect(missing, `models without an adapter: ${missing.join(', ')}`).toEqual([]);
  });
});
