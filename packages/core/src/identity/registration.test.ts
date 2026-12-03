// Identity registration (Task 2.11): fake clock, fake timers, scripted control plane. Bodies/envelope UNVERIFIED (see assets.ts).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { createSubjectWithDefaultLook, userFields } from '../domain/subjects';
import { KineErrorException, kineError } from '../errors';
import { tagMeta } from '../providers/http';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import type { ControlPlaneAction, ControlPlaneClient } from '../providers/byteplus/control-plane';
import { createIdentityRegistration, ASSET_GROUP_KV_KEY, CREATE_OUTCOME_UNKNOWN, SHEET_LINK_EXPIRED, registerKlingElement, type IdentityRegistration } from './registration';
import type { KlingClient } from '../providers/kling/client';

const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
let appDb: AppDb;
let clock: number;
let queue: { at: number; cb: () => void; id: number }[];
let seq: number;
let service: ProjectService;
let project: OpenProject;
let calls: { action: ControlPlaneAction; body: Record<string, unknown> }[];
let script: Partial<Record<ControlPlaneAction, (n: number, body: Record<string, unknown>) => unknown>>;
let urls: Map<string, string>;
let tier: 'entry' | 'advanced' | 'premium';
let errors: string[];
let statusAtFirstCall: string | undefined;
let reg: IdentityRegistration;

const timers: Timers = {
  setTimeout(cb, ms) {
    const t = { at: clock + ms, cb, id: ++seq };
    queue.push(t);
    return t;
  },
  clearTimeout(h) {
    queue = queue.filter((t) => t !== h);
  },
};
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};
/** Advances the fake clock, firing due timers in order. */
async function advance(ms: number): Promise<void> {
  const end = clock + ms;
  await flush();
  for (;;) {
    const due = queue.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (due === undefined) break;
    queue = queue.filter((t) => t !== due);
    clock = Math.max(clock, due.at);
    due.cb();
    await flush();
  }
  clock = end;
  await flush();
}

const client: ControlPlaneClient = {
  async call(action, body) {
    const b = body as Record<string, unknown>;
    if (calls.length === 0) statusAtFirstCall = (identityRows()[0]?.['status'] as string | undefined) ?? 'none';
    calls.push({ action, body: b });
    const n = calls.filter((c) => c.action === action).length;
    const out = script[action]?.(n, b);
    if (out instanceof Error) throw out;
    return { status: 200, json: out };
  },
  async testAccess() {
    return { status: 'valid' };
  },
};

/** A character subject whose default look is locked on a sheet asset. */
function seedLook(o: { kind?: 'character' | 'prop'; locked?: boolean; assetId?: string; w?: number | null; h?: number | null; bytes?: number | null } = {}): string {
  return project.tx((tx) => {
    const c = createSubjectWithDefaultLook(tx, { now: clock, emit: (i) => project.events.emit(i) }, { kind: o.kind ?? 'character', name: `Subject ${Math.random()}`, fields: userFields({}) });
    if (o.locked !== false) {
      const id = o.assetId ?? 'ASSET-1';
      tx.sqlite
        .prepare("INSERT OR IGNORE INTO asset (id, kind, role, rel_path, state, origin, width, height, size_bytes, created_at) VALUES (?, 'image', 'sheet', ?, 'ready', 'generated', ?, ?, ?, ?)")
        .run(id, `sheets/${id}.png`, o.w === undefined ? 1536 : o.w, o.h === undefined ? 1024 : o.h, o.bytes === undefined ? 2_000_000 : o.bytes, clock);
      tx.sqlite.prepare('UPDATE look SET locked_sheet_asset_id = ?, locked_at = ? WHERE id = ?').run(id, clock, c.lookId);
    }
    return c.lookId;
  });
}
const identityRows = () => project.db.sqlite.prepare('SELECT * FROM identity ORDER BY rowid').all() as Record<string, unknown>[];
const identityEvents = () =>
  (project.db.sqlite.prepare("SELECT payload_json AS d FROM event WHERE type = 'identity.updated' ORDER BY seq").all() as { d: string }[]).map((r) => JSON.parse(r.d) as Record<string, unknown>);
const count = (a: ControlPlaneAction) => calls.filter((c) => c.action === a).length;

const happy = () => {
  script.CreateAssetGroup = () => ({ Result: { Id: 'group-1' } });
  script.CreateAsset = (n) => ({ Result: { Id: `asset-${n}` } });
  script.GetAsset = (_n, b) => ({ Result: { Id: b['Id'], Status: 'Active' } });
};

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'kine-ident-'));
  clock = 1_000_000;
  queue = [];
  seq = 0;
  calls = [];
  statusAtFirstCall = undefined;
  script = {};
  urls = new Map([['ASSET-1', 'https://cdn.example/secret-path/sheet.png?sig=abc'], ['ASSET-2', 'https://cdn.example/two.png'], ['ASSET-3', 'https://cdn.example/three.png'], ['ASSET-4', 'https://cdn.example/four.png']]);
  tier = 'entry';
  errors = [];
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  service = createProjectService({
    appDb,
    clock: { now: () => clock },
    timers: { setTimeout: () => ({}), clearTimeout: () => undefined },
    hub: new StreamHub({ timers: { setTimeout: () => ({}), clearTimeout: () => undefined } }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: process.pid, appVersion: '0', isPidAlive: () => true },
    hooks: [],
  });
  const created = service.create({ name: 'Reg', root: join(dir, 'projects') });
  project = service.open(created.id);
  reg = makeReg();
});
afterEach(() => {
  reg.stop();
  service.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

function makeReg(): IdentityRegistration {
  return createIdentityRegistration({
    now: () => clock,
    timers,
    client,
    settings: { get: ((k: string) => (k === 'provider.byteplus.assetTier' ? tier : 'proj-x')) as never },
    getUrl: (id) => urls.get(id) ?? null,
    onError: (w, e) => errors.push(`${w}:${String(e)}`),
  });
}

describe('registration flow', () => {
  it('pending -> processing -> active emits identity.updated three times, with the group stored in kv', async () => {
    happy();
    let polls = 0;
    script.GetAsset = (_n, b) => ({ Result: { Id: b['Id'], Status: ++polls < 2 ? 'Processing' : 'Active' } });
    const lookId = seedLook();
    const r = reg.startIdentityRegistration(project, lookId);
    expect(r.status).toBe('pending');
    // node-first: the row exists before any HTTP call
    expect(identityEvents().map((e) => e['status'])).toEqual(['pending']);
    expect(identityRows()[0]).toMatchObject({ look_id: lookId, provider: 'byteplus', kind: 'byteplus_asset', status: 'pending', source_asset_id: 'ASSET-1' });
    await flush();
    expect(statusAtFirstCall).toBe('pending');
    expect(identityRows()[0]).toMatchObject({ status: 'processing', external_id: 'asset-1', external_group_id: 'group-1' });
    await advance(5_000);
    expect(identityRows()[0]?.['status']).toBe('processing');
    await advance(5_000);
    expect(identityRows()[0]).toMatchObject({ status: 'active', external_id: 'asset-1', error_json: null });
    expect(identityEvents().map((e) => e['status'])).toEqual(['pending', 'processing', 'active']);
    expect(identityEvents()[1]).toMatchObject({ external_id: 'asset-1', external_group_id: 'group-1' });
    // bodies: same ProjectName on create and get (05:337); the setting value, not a literal
    expect(calls.map((c) => c.action)).toEqual(['CreateAssetGroup', 'CreateAsset', 'GetAsset', 'GetAsset']);
    expect(calls[0]?.body).toMatchObject({ GroupType: 'AIGC', ProjectName: 'proj-x' });
    expect(calls[1]?.body).toMatchObject({ GroupId: 'group-1', URL: urls.get('ASSET-1'), AssetType: 'Image', ProjectName: 'proj-x' });
    expect(calls[2]?.body).toEqual({ Id: 'asset-1', ProjectName: 'proj-x' });
    const kv = project.db.sqlite.prepare('SELECT value_json AS v FROM kv WHERE key = ?').get(ASSET_GROUP_KV_KEY) as { v: string };
    expect(JSON.parse(kv.v)).toEqual({ id: 'group-1', projectName: 'proj-x' });
    // polling stops once nothing is processing
    expect(queue).toEqual([]);
  });

  it('reuses the group from kv for the next look (one CreateAssetGroup per project)', async () => {
    happy();
    reg.startIdentityRegistration(project, seedLook({ assetId: 'ASSET-1' }));
    await flush();
    reg.startIdentityRegistration(project, seedLook({ assetId: 'ASSET-2' }));
    await flush();
    expect(count('CreateAssetGroup')).toBe(1);
    expect(count('CreateAsset')).toBe(2);
  });

  it('two looks registered together share one group creation', async () => {
    happy();
    reg.startIdentityRegistration(project, seedLook({ assetId: 'ASSET-1' }));
    reg.startIdentityRegistration(project, seedLook({ assetId: 'ASSET-2' }));
    await flush();
    expect(count('CreateAssetGroup')).toBe(1);
  });

  it('a group saved for another ProjectName is not reused', async () => {
    happy();
    project.tx((tx) => tx.sqlite.prepare('INSERT INTO kv (key, value_json) VALUES (?, ?)').run(ASSET_GROUP_KV_KEY, JSON.stringify({ id: 'old', projectName: 'default' })));
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    expect(count('CreateAssetGroup')).toBe(1);
    expect(calls.find((c) => c.action === 'CreateAsset')?.body['GroupId']).toBe('group-1');
  });

  it('Failed -> failed with a one-line error_json and no URL', async () => {
    happy();
    script.GetAsset = (_n, b) => ({ Result: { Id: b['Id'], Status: 'Failed' } });
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    await advance(5_000);
    const row = identityRows()[0]!;
    expect(row['status']).toBe('failed');
    const err = JSON.parse(row['error_json'] as string) as { code: string; message: string };
    expect(err.code).toBe('provider_error');
    expect(err.message).not.toMatch(/\n|https?:/);
    expect(queue).toEqual([]);
  });

  it('gives up after 10 minutes with code timeout', async () => {
    happy();
    script.GetAsset = (_n, b) => ({ Result: { Id: b['Id'], Status: 'Processing' } });
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    await advance(9 * 60_000 + 55_000);
    expect(identityRows()[0]?.['status']).toBe('processing');
    await advance(10_000);
    const row = identityRows()[0]!;
    expect(row['status']).toBe('failed');
    expect(JSON.parse(row['error_json'] as string)).toMatchObject({ code: 'timeout' });
    expect(queue).toEqual([]);
  });

  it('a missing result URL fails fast (invalid_request) with no HTTP call', async () => {
    happy();
    urls.clear();
    const r = reg.startIdentityRegistration(project, seedLook());
    expect(r.status).toBe('failed');
    expect(calls).toEqual([]);
    expect(JSON.parse(identityRows()[0]?.['error_json'] as string)).toMatchObject({ code: 'invalid_request', message: SHEET_LINK_EXPIRED });
    expect(identityEvents().map((e) => e['status'])).toEqual(['pending', 'failed']);
  });

  it.each([
    ['ratio too wide', { w: 3000, h: 1000 }],
    ['ratio too tall', { w: 1000, h: 3000 }],
    ['side too small', { w: 200, h: 300 }],
    ['side too large', { w: 6001, h: 4000 }],
    ['file too big', { w: 1536, h: 1024, bytes: 31_000_000 }],
  ])('limits: %s fails before CreateAsset', async (_n, dims) => {
    happy();
    reg.startIdentityRegistration(project, seedLook(dims));
    await flush();
    expect(calls).toEqual([]);
    expect(JSON.parse(identityRows()[0]?.['error_json'] as string)).toMatchObject({ code: 'invalid_request' });
  });

  it('a rights failure on CreateAsset is surfaced as a failed row (provider code kept, URL scrubbed)', async () => {
    script.CreateAssetGroup = () => ({ Result: { Id: 'group-1' } });
    script.CreateAsset = () => kineError('permission_denied', 'Rights missing for https://cdn.example/secret-path/sheet.png?sig=abc', { provider: 'byteplus', providerCode: 'AccessDenied', at: clock });
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    const row = identityRows()[0]!;
    expect(row['status']).toBe('failed');
    expect(row['error_json']).not.toMatch(/cdn\.example|sig=abc/);
    expect(JSON.parse(row['error_json'] as string)).toMatchObject({ code: 'permission_denied', providerCode: 'AccessDenied' });
    expect(JSON.stringify(identityEvents())).not.toMatch(/cdn\.example|sig=abc/);
  });

  it('a transient GetAsset error keeps polling; an auth error fails', async () => {
    happy();
    let n = 0;
    script.GetAsset = (_n, b) => {
      n++;
      if (n === 1) return kineError('provider_error', 'boom', { at: clock });
      if (n === 2) return { Result: { Id: b['Id'], Status: 'Processing' } };
      return kineError('auth_invalid', 'bad key', { at: clock });
    };
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    await advance(5_000);
    expect(identityRows()[0]?.['status']).toBe('processing');
    await advance(5_000);
    expect(identityRows()[0]?.['status']).toBe('processing');
    await advance(5_000);
    expect(identityRows()[0]?.['status']).toBe('failed');
  });

  it('the 4th CreateAsset within a minute waits for the entry-tier bucket (3/min)', async () => {
    happy();
    script.GetAsset = (_n, b) => ({ Result: { Id: b['Id'], Status: 'Processing' } });
    for (const a of ['ASSET-1', 'ASSET-2', 'ASSET-3', 'ASSET-4']) reg.startIdentityRegistration(project, seedLook({ assetId: a }));
    await flush();
    expect(count('CreateAsset')).toBe(3);
    await advance(19_000);
    expect(count('CreateAsset')).toBe(3);
    await advance(2_000); // one token per 20 s at 3/min
    expect(count('CreateAsset')).toBe(4);
  });

  it('the advanced tier does not wait', async () => {
    tier = 'advanced';
    happy();
    for (const a of ['ASSET-1', 'ASSET-2', 'ASSET-3', 'ASSET-4']) reg.startIdentityRegistration(project, seedLook({ assetId: a }));
    await flush();
    expect(count('CreateAsset')).toBe(4);
  });
});

describe('DL-29 for CreateAsset (Q-2-75)', () => {
  const unknownOutcomes: [string, () => unknown][] = [
    ['a 503 after send', () => tagMeta(kineError('provider_error', 'unavailable https://x.example/y', { provider: 'byteplus', at: clock }), { phase: 'after_send', status: 503 })],
    ['a network error after send', () => tagMeta(kineError('network_unreachable', 'reset', { at: clock }), { phase: 'after_send' })],
    ['a timeout after send', () => tagMeta(kineError('timeout', 'slow', { at: clock }), { phase: 'after_send' })],
    ['a 2xx without an id', () => ({ Result: {} })],
  ];
  it.each(unknownOutcomes)('%s: one call, no retry, failed with the check-the-library wording', async (_n, out) => {
    script.CreateAssetGroup = () => ({ Result: { Id: 'group-1' } });
    script.CreateAsset = () => out();
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    await advance(60_000);
    expect(count('CreateAsset')).toBe(1);
    const row = identityRows()[0]!;
    expect(row['status']).toBe('failed');
    const err = JSON.parse(row['error_json'] as string) as { code: string; message: string };
    expect(err.message).toBe(CREATE_OUTCOME_UNKNOWN);
    expect(err.code).toBe('submit_unconfirmed');
    expect(JSON.stringify(identityEvents())).not.toMatch(/x\.example/);
  });

  it('a 4xx or a failure before send is definitive: ordinary failed row, not the "may have created" wording', async () => {
    script.CreateAssetGroup = () => ({ Result: { Id: 'group-1' } });
    script.CreateAsset = () => tagMeta(kineError('provider_error', 'bad request', { provider: 'byteplus', at: clock }), { phase: 'after_send', status: 400 });
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    const err = JSON.parse(identityRows()[0]?.['error_json'] as string) as { message: string };
    expect(err.message).toBe('bad request');
  });

  it('re-registering a failed row keeps its known external_id; a new asset replaces it', async () => {
    happy();
    const lookId = seedLook();
    const a = reg.startIdentityRegistration(project, lookId);
    await flush();
    project.db.sqlite.prepare("UPDATE identity SET status = 'failed' WHERE id = ?").run(a.identityId);
    expect(identityRows()[0]?.['external_id']).toBe('asset-1');
    script.CreateAsset = () => tagMeta(kineError('provider_error', 'down', { at: clock }), { phase: 'after_send', status: 503 });
    reg.startIdentityRegistration(project, lookId);
    await flush();
    expect(identityRows()[0]).toMatchObject({ status: 'failed', external_id: 'asset-1', external_group_id: 'group-1' });
    const reEvents = identityEvents().slice(2);
    expect(reEvents.map((e) => e['status'])).toEqual(['pending', 'failed']);
    expect(reEvents.some((e) => e['external_id'] === null)).toBe(false);
    script.CreateAsset = () => ({ Result: { Id: 'asset-new' } });
    project.db.sqlite.prepare("UPDATE identity SET status = 'failed'").run();
    reg.startIdentityRegistration(project, lookId);
    await flush();
    expect(identityRows()[0]).toMatchObject({ status: 'processing', external_id: 'asset-new' });
  });
});

describe('poll errors (Q-2-75)', () => {
  it('five consecutive GetAsset errors fail the row with that error; each is reported', async () => {
    happy();
    script.GetAsset = () => kineError('provider_error', 'gateway down', { provider: 'byteplus', providerCode: 'Bad', at: clock });
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    await advance(5_000 * 4);
    expect(identityRows()[0]?.['status']).toBe('processing');
    await advance(5_000);
    const row = identityRows()[0]!;
    expect(row['status']).toBe('failed');
    expect(JSON.parse(row['error_json'] as string)).toMatchObject({ code: 'provider_error', message: 'gateway down', providerCode: 'Bad' });
    expect(errors.filter((e) => e.startsWith('poll:'))).toHaveLength(5);
    expect(count('GetAsset')).toBe(5);
    expect(queue).toEqual([]);
  });

  it('a good answer resets the count', async () => {
    happy();
    let n = 0;
    script.GetAsset = (_n, b) => {
      n++;
      return n === 5 ? { Result: { Id: b['Id'], Status: 'Processing' } } : kineError('provider_error', 'flaky', { at: clock });
    };
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    await advance(5_000 * 8);
    expect(identityRows()[0]?.['status']).toBe('processing'); // 4 errors, 1 ok, 3 errors: never 5 in a row
  });
});

describe('close', () => {
  it('clears a CreateAsset token wait and ends the waiting flow', async () => {
    happy();
    script.GetAsset = (_n, b) => ({ Result: { Id: b['Id'], Status: 'Processing' } });
    for (const a of ['ASSET-1', 'ASSET-2', 'ASSET-3', 'ASSET-4']) reg.startIdentityRegistration(project, seedLook({ assetId: a }));
    await flush();
    expect(count('CreateAsset')).toBe(3);
    expect(queue.length).toBe(2); // the poll timer and the bucket wait
    reg.closeProject(project.id);
    expect(queue).toEqual([]);
    await advance(60_000);
    expect(count('CreateAsset')).toBe(3);
  });
});

describe('validation', () => {
  it('an unlocked look is invalid_request and writes nothing', () => {
    const lookId = seedLook({ locked: false });
    expect(() => reg.startIdentityRegistration(project, lookId)).toThrow(KineErrorException);
    try {
      reg.startIdentityRegistration(project, lookId);
    } catch (e) {
      expect((e as KineErrorException).kine.code).toBe('invalid_request');
    }
    expect(identityRows()).toEqual([]);
  });

  it('a non-character look and an unknown look are invalid_request', () => {
    for (const id of [seedLook({ kind: 'prop' }), 'nope']) {
      try {
        reg.startIdentityRegistration(project, id);
        throw new Error('should throw');
      } catch (e) {
        expect((e as KineErrorException).kine.code).toBe('invalid_request');
      }
    }
    expect(identityRows()).toEqual([]);
  });

  it('active identities are not restarted; a failed one is retried on the same row', async () => {
    happy();
    const lookId = seedLook();
    const a = reg.startIdentityRegistration(project, lookId);
    await flush();
    await advance(5_000);
    expect(identityRows()[0]?.['status']).toBe('active');
    expect(reg.startIdentityRegistration(project, lookId)).toEqual({ identityId: a.identityId, status: 'active' });
    expect(count('CreateAsset')).toBe(1);
    project.db.sqlite.prepare("UPDATE identity SET status = 'failed'").run();
    const b = reg.startIdentityRegistration(project, lookId);
    expect(b.identityId).toBe(a.identityId);
    await flush();
    expect(count('CreateAsset')).toBe(2);
    expect(identityRows()).toHaveLength(1);
  });
});

describe('resume on project open', () => {
  it('a processing row resumes polling and finishes', async () => {
    happy();
    const lookId = seedLook();
    reg.startIdentityRegistration(project, lookId);
    await flush();
    reg.closeProject(project.id);
    expect(queue).toEqual([]); // timer cleared on close
    project.db.sqlite.prepare("UPDATE identity SET status = 'processing'").run();
    const reg2 = makeReg();
    calls = [];
    reg2.resumeIdentityPolling(project);
    await advance(1);
    expect(calls.map((c) => c.action)).toEqual(['GetAsset']);
    expect(identityRows()[0]?.['status']).toBe('active');
    reg2.stop();
  });

  it('a pending row without a live URL (engine restarted) fails fast', async () => {
    const lookId = seedLook();
    const now = clock;
    project.db.sqlite
      .prepare("INSERT INTO identity (id, look_id, provider, kind, status, source_asset_id, created_at, updated_at) VALUES ('I1', ?, 'byteplus', 'byteplus_asset', 'pending', 'ASSET-1', ?, ?)")
      .run(lookId, now, now);
    urls.clear();
    reg.resumeIdentityPolling(project);
    expect(identityRows()[0]?.['status']).toBe('failed');
    expect(calls).toEqual([]);
  });

  it('closing a project mid-flight clears the timer and stops writes', async () => {
    happy();
    script.GetAsset = (_n, b) => ({ Result: { Id: b['Id'], Status: 'Processing' } });
    reg.startIdentityRegistration(project, seedLook());
    await flush();
    expect(queue.length).toBe(1);
    reg.closeProject(project.id);
    expect(queue.length).toBe(0);
    await advance(60_000);
    expect(count('GetAsset')).toBe(0);
  });
});

describe('registerKlingElement (V14-T03)', () => {
  it('writes a pending kling_element row, polls to succeed and stores the element id', async () => {
    const lookId = seedLook({ assetId: 'SHEET-K' });
    const polls = ['processing', 'succeed'];
    const client = {
      request: async (method: string) =>
        method === 'POST'
          ? { status: 200, headers: {}, json: { data: { task_id: 'T1' } } }
          : { status: 200, headers: {}, json: { data: { task_status: polls.shift(), task_result: { elements: [{ element_id: 'EL-1' }] } } } },
    } as unknown as KlingClient;
    const r = await registerKlingElement(
      { project, client, now: () => clock, sleep: async () => undefined },
      { lookId, sourceAssetId: 'SHEET-K', name: 'Ana', images: { frontal: 'h', refer: ['f', 'b'] } },
    );
    expect(r.status).toBe('active');
    expect(identityRows()).toMatchObject([{ look_id: lookId, provider: 'kling', kind: 'kling_element', external_id: 'EL-1', status: 'active' }]);
  });
});
