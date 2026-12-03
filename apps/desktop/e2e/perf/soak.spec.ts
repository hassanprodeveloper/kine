// Soak (PLAN 9.12; 14 §8, 07 §12, DL-37): the seeded project open, 100 simulated jobs in flight (a node.update per node
// per tick through the real engine path), memory sampled every 5 min (1 min for the 30-min variant). Duration comes from
// KINE_SOAK_MINUTES (480 nightly self-hosted, 30 hosted). Fails on the `evaluateSoak` verdict. CI-only (owner rule).
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { call, registerProject, runSeed } from './seed';
import { evaluateSoak, runSampler, type SoakSample } from './soak-sampler';

const MINUTES = Number(process.env['KINE_SOAK_MINUTES'] ?? '30');
const SAMPLE_MS = (MINUTES <= 30 ? 1 : 5) * 60_000;
const IN_FLIGHT = 100;
const MB = 1024 * 1024;

let app: ElectronApplication | undefined;
let dataDir: string;

test.beforeEach(() => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'soak-'));
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function launch(): Promise<Page> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...env, KINE_USER_DATA: dataDir } });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: { getState(): { app: { loaded: boolean } } } }).__kineStore?.getState().app.loaded === true);
  return page;
}

test(`soak ${MINUTES} min with ${IN_FLIGHT} jobs in flight`, async () => {
  test.setTimeout((MINUTES + 10) * 60_000);
  const seeded = runSeed(path.join(dataDir, 'seed'), 1);
  const page = await launch();
  registerProject(path.join(dataDir, 'app.db'), seeded, 'Soak seed (2 h)');
  const opened = await call(page, 'command', 'project.open', { id: seeded.projectId });
  expect(opened.ok, JSON.stringify(opened.error)).toBe(true);
  await page.evaluate((id) => {
    const store = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => unknown): void } }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId: id } }));
  }, seeded.projectId);

  const nodes = await page.evaluate((n) => {
    const store = (window as unknown as { __kineStore: { getState(): { entities: Record<string, Record<string, { id: string; x: number; y: number }>> } } }).__kineStore;
    return Object.values(store.getState().entities['nodes'] ?? {})
      .slice(0, n)
      .map((x) => ({ id: x.id, x: x.x, y: x.y }));
  }, IN_FLIGHT);
  expect(nodes.length).toBe(IN_FLIGHT);

  // 100 simulated in-flight jobs: each tick every node gets an update (position jitter stands in for attempt updates).
  let running = true;
  let tick = 0;
  const load = (async () => {
    while (running) {
      tick++;
      await Promise.all(nodes.map((n, i) => call(page, 'command', 'node.update', { id: n.id, x: n.x + ((tick + i) % 7), y: n.y }, `project:${seeded.projectId}`)));
      await page.waitForTimeout(1000);
    }
  })();

  const take = async (tMs: number): Promise<SoakSample> => {
    // Per-process working set (KB) from Electron: the renderer ('Tab') and the engine utility process ('Utility').
    const m = await app!.evaluate(({ app: a }) => {
      const info = a.getAppMetrics();
      const kb = (t: string): number => info.filter((p) => p.type === t).reduce((s, p) => s + p.memory.workingSetSize, 0);
      const res = process.getActiveResourcesInfo();
      return { renderer: kb('Tab'), engine: kb('Utility'), timers: res.filter((r) => r === 'Timeout').length, listeners: process.listenerCount('message') };
    });
    return { tMs, rendererRssBytes: m.renderer * 1024, engineRssBytes: m.engine * 1024, engineTimers: m.timers, engineListeners: m.listeners };
  };

  const samples = await runSampler(take, MINUTES * 60_000, SAMPLE_MS);
  running = false;
  await load;

  const verdict = evaluateSoak(samples);
  const outDir = path.resolve('test-results/soak');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'samples.json'), JSON.stringify({ minutes: MINUTES, inFlight: IN_FLIGHT, ticks: tick, verdict, samples }, null, 2));
  console.log(`SOAK ${MINUTES} min: ${samples.length} samples, renderer peak ${Math.max(...samples.map((s) => s.rendererRssBytes)) / MB} MB, ${verdict.ok ? 'ok' : verdict.failures.join('; ')}`);
  expect(verdict.failures).toEqual([]);
});
