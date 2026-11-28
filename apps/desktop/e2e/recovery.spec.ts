// Task 1.33: errors, Retry and restart resume against the local fake provider (Q-1-35, 14 §7). Needs a KINE_TEST_MODE=1 build
// (Q-1-26: base-URL override + `__kineTest`). There is no card UI yet (1.31): state is read from the engine's own project.db
// (read-only) and from `attempt.updated` frames delivered over `window.kine`; actions go through `window.kine` commands.
// A fresh submit is first polled after ~30 s (07 §3, 0 % of the expected time), so the tests that wait for Ready are long.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { countPortResets, kineQuery, testUlid, type ResultEnvelope } from './helpers/kine-page';

// No @types/better-sqlite3 in this package: a minimal local shape.
interface Db {
  pragma(s: string): unknown;
  prepare(sql: string): { run(...a: unknown[]): unknown; all(...a: unknown[]): Record<string, unknown>[] };
  close(): void;
}
const Database = createRequire(import.meta.url)('better-sqlite3') as new (file: string, opts?: { readonly?: boolean }) => Db;

const FAKE_PROVIDER = path.resolve('../../tooling/fake-provider/server.mjs');
const KEY = 'test-valid-abcd1234';

test.setTimeout(120_000);

let provider: ChildProcess;
let tlsDir: string;
let caFile: string;
let baseUrl: string;
let origin: string;
let app: ElectronApplication | undefined;
let page: Page;
let dataDir: string;
let projectId = '';
let projectRoot = '';
/** Tasks the shared fake provider had created before this test started. */
let tasksBefore = 0;
const tasksCreated = async (): Promise<number> => (await scenario({})).tasks - tasksBefore;

test.beforeAll(async () => {
  // Kine downloads only over https (12 §7): the fake provider serves the clip from a throwaway self-signed listener that the
  // engine is told to trust through NODE_EXTRA_CA_CERTS (test run only).
  tlsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-fake-tls-'));
  const key = path.join(tlsDir, 'key.pem');
  caFile = path.join(tlsDir, 'cert.pem');
  const ssl = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', caFile, '-days', '2', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { encoding: 'utf8' });
  if (ssl.status !== 0) throw new Error(`openssl failed: ${ssl.stderr}`);
  provider = spawn(process.execPath, [FAKE_PROVIDER], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, KINE_FAKE_PROVIDER_TASK_MS: '2000', KINE_FAKE_PROVIDER_TLS_KEY: key, KINE_FAKE_PROVIDER_TLS_CERT: caFile },
  });
  baseUrl = await new Promise<string>((resolve, reject) => {
    let buf = '';
    provider.stdout?.on('data', (d: Buffer) => {
      buf += d.toString();
      const m = /LISTENING (\d+)/.exec(buf);
      if (m && buf.includes('LISTENING_TLS')) resolve(`http://127.0.0.1:${m[1]}/api/v3`);
    });
    provider.once('error', reject);
    provider.once('exit', () => reject(new Error('fake provider exited early')));
  });
  origin = new URL(baseUrl).origin;
});

test.afterAll(() => {
  provider.removeAllListeners('exit');
  provider.kill();
  fs.rmSync(tlsDir, { recursive: true, force: true });
});

/** Runtime scenario control; returns the provider's state incl. how many tasks it has created. */
async function scenario(s: { create?: string; poll?: string }): Promise<{ create: string; poll: string; tasks: number }> {
  // `tasks` counts every task the (shared) fake provider ever created: compare against a baseline taken per test.
  const r = await fetch(`${origin}/__scenario`, { method: 'POST', body: JSON.stringify(s) });
  return (await r.json()) as { create: string; poll: string; tasks: number };
}

async function command(type: string, payload: unknown, stream = 'app'): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, payload, stream }) =>
      new Promise<ResultEnvelope>((resolve, reject) => {
        const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void } };
        const timer = setTimeout(() => reject(new Error(`no result for ${type}`)), 15_000);
        const off = w.kine.onMessage((m) => {
          const r = m as ResultEnvelope;
          if (r.kind === 'result' && r.id === id) {
            clearTimeout(timer);
            off();
            resolve(r);
          }
        });
        w.kine.post({ kind: 'command', id, clientId: 'local-desktop', stream, type, payload, sentAt: Date.now() });
      }),
    { id, type, payload, stream },
  );
}
const projectCommand = (type: string, payload: unknown) => command(type, payload, `project:${projectId}`);

async function launch(): Promise<void> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({
    args: ['out/main/index.js'],
    env: { ...env, KINE_USER_DATA: dataDir, KINE_DEV_FLAGS: 'thinPath', KINE_TEST_BYTEPLUS_BASE_URL: baseUrl, NODE_EXTRA_CA_CERTS: caFile },
  });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await expect.poll(async () => (await kineQuery(page, 'app.snapshot', {}).catch(() => ({ ok: false }))).ok).toBe(true);
}

/** Collects every `attempt.updated` event of the project stream into `window.__attemptEvents`. */
async function watchAttempts(): Promise<() => Promise<Array<{ entityId: string; data: { state?: string; error?: { code: string; message: string } | null } }>>> {
  await page.evaluate((stream) => {
    const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void }; __attemptEvents?: unknown[] };
    w.__attemptEvents = [];
    w.kine.onMessage((m) => {
      const f = m as { kind: string; stream: string; events: Array<{ type: string }> };
      if (f.kind === 'frame' && f.stream === stream) for (const e of f.events) if (e.type === 'attempt.updated') w.__attemptEvents!.push(e);
    });
    w.kine.post({ kind: 'subscribe', id: Array.from({ length: 26 }, () => '0').join(''), stream, afterSeq: null });
  }, `project:${projectId}`);
  return () => page.evaluate(() => (window as unknown as { __attemptEvents: never[] }).__attemptEvents);
}

function query(sql: string, ...args: unknown[]): Record<string, unknown>[] {
  const db = new Database(path.join(projectRoot, 'project.db'), { readonly: true });
  try {
    db.pragma('busy_timeout = 5000');
    return db.prepare(sql).all(...args);
  } finally {
    db.close();
  }
}
const attemptStates = () => query('SELECT number, trigger, state FROM attempt ORDER BY number').map((r) => `${r['number']}:${r['trigger']}:${r['state']}`);
const lastState = () => String(query('SELECT state FROM attempt ORDER BY number DESC LIMIT 1')[0]?.['state']);

test.beforeEach(async () => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'rec-'));
  tasksBefore = (await scenario({ create: 'ok', poll: 'ok' })).tasks;
  await launch();
  expect((await command('provider.saveKey', { provider: 'byteplus', kind: 'api_key', value: KEY })).ok).toBe(true);
  const created = await command('project.create', { name: 'Recovery', root: path.join(dataDir, 'projects') });
  expect(created.ok, JSON.stringify(created.error)).toBe(true);
  const data = created.data as { id: string; absPath: string };
  projectId = data.id;
  projectRoot = data.absPath;
  expect((await command('project.open', { id: projectId })).ok).toBe(true);

  // Seed one shot + video card (no scene/shot commands until 1.24): the engine holds the db, so WAL + busy_timeout.
  const db = new Database(path.join(projectRoot, 'project.db'));
  db.pragma('busy_timeout = 5000');
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shot','scene:s1','shot:x','ready','none',1,1)").run();
  db.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S001_rooftop')").run();
  db.prepare(
    'INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?,?,?)',
  ).run('sh1', 's1', 'a', 'SH01', 5, 'seedance-2.5', '{}', '{}', 'A fox runs across a rooftop at dusk');
  db.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,'n1','shot_video','sh1')").run(testUlid()); // card ids are ULIDs on the wire
  db.close();
});

test.afterEach(async () => {
  await app?.close();
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function generate(): Promise<string> {
  const r = await projectCommand('card.generate', { cardId: await cardId() });
  expect(r.ok, JSON.stringify(r.error)).toBe(true);
  return (r.data as { takeIds: string[] }).takeIds[0]!;
}
const cardId = async (): Promise<string> => String(query('SELECT id FROM card')[0]!['id']);
const latestAttemptId = (): string => String(query('SELECT id FROM attempt ORDER BY number DESC LIMIT 1')[0]!['id']);

async function restartEngine(): Promise<void> {
  const resets = await countPortResets(page);
  const before = await app!.evaluate(() => (globalThis as unknown as { __kineTest: { enginePid(): number | undefined } }).__kineTest.enginePid());
  await app!.evaluate(() => (globalThis as unknown as { __kineTest: { killEngine(): void } }).__kineTest.killEngine());
  await expect.poll(resets, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  expect((await kineQuery(page, 'app.ping', {}, 15_000)).ok).toBe(true);
  const after = await app!.evaluate(() => (globalThis as unknown as { __kineTest: { enginePid(): number | undefined } }).__kineTest.enginePid());
  expect(after).not.toBe(before);
  const reopened = await command('project.open', { id: projectId });
  expect(reopened.ok, JSON.stringify(reopened.error)).toBe(true);
}

test('fail-401 on create: card Failed with its reason; Retry after the scenario changes ends Ready', async () => {
  await scenario({ create: 'fail-401' });
  const events = await watchAttempts();
  const takeId = await generate();

  await expect.poll(lastState, { timeout: 15_000 }).toBe('failed');
  const failed = query('SELECT error_json FROM attempt')[0]!;
  expect(JSON.parse(String(failed['error_json']))).toMatchObject({ code: 'auth_invalid', retryable: false });
  await expect.poll(async () => JSON.stringify(await events())).toContain('auth_invalid');
  expect((await tasksCreated())).toBe(0); // a definitive 4xx created nothing, and nothing retried it
  expect(attemptStates()).toEqual(['1:user:failed']);

  await scenario({ create: 'ok' });
  const retried = await projectCommand('attempt.retry', { attemptId: latestAttemptId(), asIs: true });
  expect(retried.ok, JSON.stringify(retried.error)).toBe(true);
  expect(retried.data).toMatchObject({ takeId });

  await expect.poll(lastState, { timeout: 90_000 }).toBe('ready');
  expect(attemptStates()).toEqual(['1:user:failed', '2:user:ready']);
  expect(query('SELECT COUNT(*) AS c FROM take')[0]!['c']).toBe(1);
  const asset = query("SELECT rel_path, state FROM asset WHERE role = 'take'")[0]!;
  expect(asset['state']).toBe('ready');
  expect(fs.existsSync(path.join(projectRoot, String(asset['rel_path'])))).toBe(true);
});

test('killing the engine while generating: after restart polling resumes and the take downloads', async () => {
  await generate();
  await expect.poll(lastState, { timeout: 15_000 }).toBe('generating');
  const job = query('SELECT provider_job_id FROM job')[0]!['provider_job_id'];
  expect(job).toBeTruthy();
  await new Promise((r) => setTimeout(r, 2_500)); // the fake task (2 s) is done at the provider; Kine's own first poll is ~30 s away

  await restartEngine();
  await expect.poll(lastState, { timeout: 45_000 }).toBe('ready');
  expect(attemptStates()).toEqual(['1:user:ready']); // resumed, not resubmitted
  expect(query('SELECT provider_job_id FROM job')[0]!['provider_job_id']).toBe(job);
  expect(await tasksCreated()).toBe(1);
  const asset = query("SELECT rel_path, state FROM asset WHERE role = 'take'")[0]!;
  expect(asset['state']).toBe('ready');
  expect(fs.existsSync(path.join(projectRoot, String(asset['rel_path'])))).toBe(true);
});

test('a crash between submit tx1 and tx2 leaves submitting; after restart it is unknown (Needs check)', async () => {
  const takeId = await generate();
  await expect.poll(lastState, { timeout: 15_000 }).toBe('generating');
  // Put the rows back into the tx1-only shape: submitting, job without a provider id.
  const db = new Database(path.join(projectRoot, 'project.db'));
  db.pragma('busy_timeout = 5000');
  db.prepare("UPDATE attempt SET state = 'submitting', submitted_at = NULL").run();
  db.prepare('UPDATE job SET provider_job_id = NULL').run();
  db.close();

  await restartEngine();
  await expect.poll(lastState, { timeout: 15_000 }).toBe('unknown');
  expect(JSON.parse(String(query('SELECT error_json FROM attempt')[0]!['error_json']))).toMatchObject({ code: 'submit_unconfirmed' });
  expect(query('SELECT status FROM take WHERE id = ?', takeId)[0]!['status']).toBe('unknown');
});

test('drop-after-send: Needs check, never auto-resubmitted; Resubmit then ends Ready', async () => {
  await scenario({ create: 'drop-after-send' });
  await generate();
  await expect.poll(lastState, { timeout: 15_000 }).toBe('unknown');
  expect(JSON.parse(String(query('SELECT error_json FROM attempt')[0]!['error_json']))).toMatchObject({ code: 'submit_unconfirmed' });
  await scenario({ create: 'ok' });
  expect(await tasksCreated()).toBe(1); // the provider did create it; Kine never heard back

  await new Promise((r) => setTimeout(r, 3_000));
  expect(attemptStates()).toEqual(['1:user:unknown']); // nothing resubmitted on its own
  expect(await tasksCreated()).toBe(1);

  const r = await projectCommand('attempt.confirmUnknown', { attemptId: latestAttemptId(), action: 'resubmit' });
  expect(r.ok, JSON.stringify(r.error)).toBe(true);
  await expect.poll(lastState, { timeout: 90_000 }).toBe('ready');
  expect(attemptStates()).toEqual(['1:user:ready']);
  expect(await tasksCreated()).toBe(2); // "may be charged twice", as warned
});

test('fail-5xx on create: Needs check and no automatic resubmit (DL-29)', async () => {
  await scenario({ create: 'fail-5xx' });
  await generate();
  await expect.poll(lastState, { timeout: 15_000 }).toBe('unknown');
  await scenario({ create: 'ok' }); // even with a healthy provider, Kine must not retry the create by itself
  await new Promise((r) => setTimeout(r, 4_000));
  expect(attemptStates()).toEqual(['1:user:unknown']);
  expect(await tasksCreated()).toBe(0);
  expect(query('SELECT COUNT(*) AS c FROM attempt')[0]!['c']).toBe(1);
});
