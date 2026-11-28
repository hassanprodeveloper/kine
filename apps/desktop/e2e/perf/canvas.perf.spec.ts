// Canvas perf baseline (Task 1.34; 14 §8, 13 §10). Opens the seeded 2-hour project (500 root-canvas nodes) and measures
// pan/zoom frame times, one node update's re-render count and the open time. Budgets are WARNINGS in slice 1 (no failing
// gate until task 3.21): an overrun is printed, annotated and written to the JSON report; the test still passes.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { call, p95, registerProject, runSeed } from './seed';

/** 13 §10 budgets. */
const BUDGET = { frameP95Ms: 16.7, cardRerenders: 1, openMs: 1500 } as const;

interface Metric {
  name: string;
  value: number;
  unit: string;
  budget: number;
  withinBudget: boolean;
}

let app: ElectronApplication | undefined;
let dataDir: string;

test.beforeEach(() => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'perf-'));
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** A React DevTools-style hook: records, per commit, the function components that rendered under each flow node. */
const HOOK_SCRIPT = `
(() => {
  const FUNCTION_LIKE = new Set([0, 11, 14, 15]); // FunctionComponent, ForwardRef, MemoComponent, SimpleMemoComponent
  const PERFORMED_WORK = 1;
  const commits = [];
  window.__kinePerfCommits = commits;
  window.__kinePerfRecording = false;
  function visit(next, nodeId, out) {
    for (let c = next.child; c !== null; c = c.sibling) {
      let id = nodeId;
      if (c.tag === 5 && c.stateNode && c.stateNode.classList && c.stateNode.classList.contains('react-flow__node')) id = c.stateNode.dataset.id || id;
      const prev = c.alternate;
      if (prev === null) { if (id) out[id] = (out[id] || 0) + (FUNCTION_LIKE.has(c.tag) ? 1 : 0); }
      else {
        if (id && FUNCTION_LIKE.has(c.tag) && (c.flags & PERFORMED_WORK) !== 0) out[id] = (out[id] || 0) + 1;
        if (c.child !== prev.child) visit(c, id, out); // same child object = bailed out, nothing below rendered
        continue;
      }
      visit(c, id, out);
    }
  }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, isDisabled: false, renderers: new Map(),
    inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; },
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, checkDCE() {},
    onCommitFiberRoot(_id, root) {
      if (!window.__kinePerfRecording) return;
      const out = {};
      visit(root.current, null, out);
      commits.push(out);
    },
  };
})();
`;

async function launch(): Promise<Page> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...env, KINE_USER_DATA: dataDir } });
  await app.context().addInitScript(HOOK_SCRIPT);
  const page = await app.firstWindow();
  await page.reload(); // the hook must exist before React loads
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: { getState(): { app: { loaded: boolean } } } }).__kineStore?.getState().app.loaded === true);
  return page;
}

/** Frame start times (ms) from a requestAnimationFrame loop while `action` runs. */
async function frameTimes(page: Page, action: () => Promise<void>): Promise<number[]> {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __rafOn: boolean };
    w.__frames = [];
    w.__rafOn = true;
    const tick = (t: number): void => {
      if (!w.__rafOn) return;
      w.__frames.push(t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await action();
  return page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __rafOn: boolean };
    w.__rafOn = false;
    return w.__frames;
  });
}

const deltas = (ts: number[]): number[] => ts.slice(1).map((t, i) => t - ts[i]!);

test('500-node root canvas: pan/zoom frame time, single-node re-render, open time (warnings only)', async () => {
  test.setTimeout(180_000);
  const seeded = runSeed(path.join(dataDir, 'seed'), 1);
  const page = await launch();
  registerProject(path.join(dataDir, 'app.db'), seeded, 'Perf seed (2 h)');

  // ---- open: project.open -> 500 nodes on screen ------------------------------------------------------------
  const t0 = Date.now();
  const opened = await call(page, 'command', 'project.open', { id: seeded.projectId });
  expect(opened.ok, JSON.stringify(opened.error)).toBe(true);
  await page.evaluate((id) => {
    const store = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => unknown): void } }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId: id } }));
  }, seeded.projectId);
  await page.waitForFunction(() => document.querySelectorAll('.react-flow__node[data-id]').length === 500, undefined, { timeout: 60_000 });
  // Open time = project.open until all 500 nodes are on screen (not a measured 'interactive' point).
  const openMs = Date.now() - t0;
  expect(await page.locator('.react-flow__node[data-id]').count()).toBe(500);

  const metrics: Metric[] = [];
  const add = (name: string, value: number, unit: string, budget: number): void => {
    metrics.push({ name, value: Math.round(value * 100) / 100, unit, budget, withinBudget: value <= budget });
  };
  add('open project to 500-node canvas', openMs, 'ms', BUDGET.openMs);

  // ---- pan + zoom frame times -------------------------------------------------------------------------------
  const flow = page.locator('.react-flow').first();
  const box = (await flow.boundingBox())!;
  const x0 = box.x + 6;
  const y0 = box.y + 6; // padding corner of the fitted graph: empty pane, so the drag pans instead of moving a node
  await page.mouse.move(x0, y0);
  // CDP tracing (14 §8): compositor `DrawFrame` events during the pan, alongside the rAF intervals.
  const cdp = await app!.context().newCDPSession(page);
  const traced: { name: string; ts: number }[] = [];
  cdp.on('Tracing.dataCollected', (e) => traced.push(...(e.value as unknown as { name: string; ts: number }[])));
  const traceDone = new Promise<void>((resolve) => cdp.once('Tracing.tracingComplete', () => resolve()));
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline.frame', transferMode: 'ReportEvents' });
  const panFrames = await frameTimes(page, async () => {
    // C4: a plain drag on the empty canvas draws the marquee; Space held pans (C2).
    await page.keyboard.down('Space');
    await page.mouse.down();
    for (let i = 0; i < 180; i++) {
      await page.mouse.move(x0 + 40 + 30 * Math.sin(i / 12), y0 + 30 + 20 * Math.cos(i / 9));
    }
    await page.mouse.up();
    await page.keyboard.up('Space');
  });
  await cdp.send('Tracing.end');
  await traceDone;
  await cdp.detach();
  const drawTs = traced.filter((e) => e.name === 'DrawFrame').map((e) => e.ts / 1000);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  const zoomFrames = await frameTimes(page, async () => {
    for (let i = 0; i < 60; i++) {
      await page.mouse.wheel(0, i < 30 ? -60 : 60);
      await page.waitForTimeout(8);
    }
  });
  add('pan frame interval p95', p95(deltas(panFrames)), 'ms', BUDGET.frameP95Ms);
  if (drawTs.length > 2) add('pan DrawFrame interval p95 (CDP trace)', p95(deltas(drawTs)), 'ms', BUDGET.frameP95Ms);
  add('zoom frame interval p95', p95(deltas(zoomFrames)), 'ms', BUDGET.frameP95Ms);

  // ---- single update: one node moves through the real engine path (node.update -> node.upserted -> store) -----
  const target = await page.evaluate(() => {
    const store = (window as unknown as { __kineStore: { getState(): { entities: Record<string, Record<string, { id: string; canvas: string; x: number; y: number }>> } } }).__kineStore;
    const n = Object.values(store.getState().entities['nodes'] ?? {}).find((x) => x.canvas === 'root')!;
    return { id: n.id, x: n.x, y: n.y };
  });
  await page.evaluate(() => {
    (window as unknown as { __kinePerfCommits: unknown[] }).__kinePerfCommits.length = 0;
    (window as unknown as { __kinePerfRecording: boolean }).__kinePerfRecording = true;
  });
  const moved = await call(page, 'command', 'node.update', { id: target.id, x: target.x + 17, y: target.y + 9 }, `project:${seeded.projectId}`);
  expect(moved.ok, JSON.stringify(moved.error)).toBe(true);
  await page.waitForFunction(
    (t) => {
      const store = (window as unknown as { __kineStore: { getState(): { entities: Record<string, Record<string, { id: string; x: number }>> } } }).__kineStore;
      return store.getState().entities['nodes']?.[t.id]?.x === t.x + 17;
    },
    target,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(500);
  const commits = await page.evaluate(() => {
    (window as unknown as { __kinePerfRecording: boolean }).__kinePerfRecording = false;
    return (window as unknown as { __kinePerfCommits: Record<string, number>[] }).__kinePerfCommits;
  });
  const renderedNodes = new Set<string>();
  let componentRenders = 0;
  for (const c of commits) {
    for (const [id, n] of Object.entries(c)) {
      if (n > 0) renderedNodes.add(id);
      componentRenders += n;
    }
  }
  // 13 §10 asks for one attempt status update; no attempts are rendered in slice 1, so a position `node.update` stands in.
  // The count is the number of distinct nodes with a rendered component, compared with the budget of 1.
  add('nodes re-rendered by one node update', renderedNodes.size, 'nodes', BUDGET.cardRerenders);

  // ---- report ---------------------------------------------------------------------------------------------
  const report = {
    generatedAt: new Date().toISOString(),
    seed: seeded.seed,
    dumpSha256: seeded.dumpSha256,
    nodes: 500,
    platform: `${process.platform}-${process.arch}`,
    commitsObserved: commits.length,
    componentRendersUnderNodes: componentRenders,
    frames: { pan: panFrames.length, zoom: zoomFrames.length, cdpDrawFrames: drawTs.length },
    metrics,
    mode: 'warn-only (slice 1; no failing gate until 3.21)',
  };
  const outDir = path.resolve('test-results/perf');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  for (const m of metrics) {
    console.log(`PERF ${m.name}: ${m.value} ${m.unit} (budget ${m.budget}) ${m.withinBudget ? 'ok' : 'OVER BUDGET'}`);
    if (!m.withinBudget) {
      const msg = `${m.name} ${m.value} ${m.unit} exceeds the 13 §10 budget ${m.budget}`;
      test.info().annotations.push({ type: 'perf-warning', description: msg });
      console.warn(process.env['GITHUB_ACTIONS'] ? `::warning title=perf budget::${msg}` : `WARNING ${msg}`);
    }
  }
  expect(metrics.every((m) => Number.isFinite(m.value))).toBe(true);
});
