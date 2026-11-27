import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  redact, rememberId, buildSeedanceCreate, buildFinalize, buildListQuery, buildSeedreamBody,
  createLedger, findProblems, scanDir, assertClean, saveFixture, env, outDir,
  attempt, isHttps, saveFixtureSafe, download,
  seedreamSize, classifySeedreamSize, seedreamRefs, SEEDREAM_MAX_REFS, pngDimensions, extractSeedreamImages, classifyRefsProbe, usageKeys,
  FINALIZE_RESEND_LIST, buildSeedResendProbe, pickDraftFields, draftValidityDays, classifySubmit, isHardPollError, MAX_HARD_POLL_ERRORS,
} from './lib.ts';

const KEY = 'test-secret-key-value-123';
function withKey<T>(fn: () => T): T {
  const prev = process.env.KINE_SPIKE_BYTEPLUS_API_KEY;
  process.env.KINE_SPIKE_BYTEPLUS_API_KEY = KEY;
  try { return fn(); } finally {
    if (prev === undefined) delete process.env.KINE_SPIKE_BYTEPLUS_API_KEY; else process.env.KINE_SPIKE_BYTEPLUS_API_KEY = prev;
  }
}
const tmp = () => mkdtempSync(join(tmpdir(), 's1-'));

test('redact: env secret values -> <SECRET>', () => {
  withKey(() => assert.equal(redact(`key=${KEY}!`), 'key=<SECRET>!'));
});
test('redact: Authorization / signature headers -> <REDACTED>, Bearer tokens too', () => {
  const out = redact({ Authorization: 'Bearer abc', 'X-Foo-Signature': 'zzz', note: 'sent Bearer tok123 ok' }) as Record<string, string>;
  assert.equal(out.Authorization, '<REDACTED>');
  assert.equal(out['X-Foo-Signature'], '<REDACTED>');
  assert.ok(!out.note.includes('tok123'));
});
test('redact: URLs -> <URL>', () => {
  assert.equal(redact('see https://x.example/a?b=c&Signature=1 now'), 'see <URL> now');
});
test('redact: data URI and long base64 -> <B64:sha256:12hex>', () => {
  const b64 = 'A'.repeat(80);
  assert.match(redact(`data:image/png;base64,${b64}`) as string, /^<B64:sha256:[0-9a-f]{12}>$/);
  assert.match(redact(`x ${b64} y`) as string, /^x <B64:sha256:[0-9a-f]{12}> y$/);
  assert.equal(redact('short AAAA ok'), 'short AAAA ok');
});
test('redact: task ids are stable-hashed; model ids are kept', () => {
  const t = redact({ id: 'task-1', status: 'running', draft_task_id: 'd-1', draft_task: { id: 'd-1' }, task_ids: ['a', 'b'] }) as any;
  assert.match(t.id, /^<ID:sha256:[0-9a-f]{12}>$/);
  assert.equal(t.draft_task_id, t.draft_task.id);
  assert.notEqual(t.task_ids[0], t.task_ids[1]);
  assert.equal((redact({ id: 'task-1', status: 'running' }) as any).id, t.id);
  const m = redact({ data: [{ id: 'dreamina-seedance-2-5-260628', object: 'model' }] }) as any;
  assert.equal(m.data[0].id, 'dreamina-seedance-2-5-260628');
});
test('redact: hashKeys option, rememberId, asset://, emails', () => {
  assert.match((redact({ id: 'zzz' }, { hashKeys: ['id'] }) as any).id, /^<ID:/);
  rememberId('known-provider-id-9');
  assert.ok(!(redact('x known-provider-id-9 y') as string).includes('known-provider-id-9'));
  assert.match(redact('asset://asset-123') as string, /^asset:\/\/<ID:sha256:[0-9a-f]{12}>$/);
  assert.equal(redact('me@example.com'), '<EMAIL>');
});

test('buildSeedanceCreate: budget-table defaults, explicit return_last_frame:true', () => {
  const b = buildSeedanceCreate({ prompt: 'p', resolution: '480p' });
  assert.deepEqual(b, {
    model: 'dreamina-seedance-2-5-260628',
    content: [{ type: 'text', text: 'p' }],
    resolution: '480p', ratio: '16:9', duration: 4, generate_audio: false,
    return_last_frame: true, watermark: false, execution_expires_after: 3600,
  });
  assert.equal(b.return_last_frame, true);
});
test('buildSeedanceCreate: draft, seed and image refs', () => {
  const b = buildSeedanceCreate({ prompt: 'p', resolution: '480p', draft: true, seed: 42, images: [{ url: 'asset://x', role: 'reference_image' }] });
  assert.equal(b.draft, true);
  assert.equal(b.seed, 42);
  assert.deepEqual(b.content[1], { type: 'image_url', image_url: { url: 'asset://x' }, role: 'reference_image' });
  assert.equal('draft' in buildSeedanceCreate({ prompt: 'p', resolution: '480p' }), false);
});
test('buildFinalize: only model, draft_task item, resolution', () => {
  assert.deepEqual(buildFinalize('d-1', '1080p'), {
    model: 'dreamina-seedance-2-5-260628',
    content: [{ type: 'draft_task', draft_task: { id: 'd-1' } }],
    resolution: '1080p',
  });
  assert.throws(() => buildFinalize('d-1', '720p' as any));
});
test('buildListQuery: repeated filter.task_ids, model, paging', () => {
  assert.equal(buildListQuery({ taskIds: ['a', 'b'], model: 'm', pageSize: 100 }),
    'filter.task_ids=a&filter.task_ids=b&filter.model=m&page_size=100');
  assert.equal(buildListQuery({ status: 'queued', pageNum: 2 }), 'page_num=2&filter.status=queued');
  assert.throws(() => buildListQuery({ pageSize: 501 }));
  assert.throws(() => buildListQuery({ pageNum: 0 }));
});
test('buildSeedreamBody: defaults, watermark false, no seed', () => {
  assert.deepEqual(buildSeedreamBody({ prompt: 'p', size: '1K' }), {
    model: 'dola-seedream-5-5-261028', prompt: 'p', size: '1K',
    response_format: 'url', watermark: false, output_format: 'png',
  });
  const b = buildSeedreamBody({ prompt: 'p', size: '2K', responseFormat: 'b64_json', image: ['u1', 'u2'] });
  assert.equal(b.response_format, 'b64_json');
  assert.deepEqual(b.image, ['u1', 'u2']);
  assert.equal('seed' in b, false);
});

test('ledger: persists before submit, refuses over-allocation, per-task and track cap', () => {
  const f = join(tmp(), 'l.json');
  const l = createLedger(() => f);
  const e1 = l.allocate({ task: 'S1.1', kind: 'seedance', purpose: 'A', params: {} });
  assert.ok(existsSync(f));
  assert.equal(JSON.parse(readFileSync(f, 'utf8')).entries[0].status, 'allocated');
  l.allocate({ task: 'S1.1', kind: 'seedance', purpose: 'B', params: {} });
  assert.throws(() => l.allocate({ task: 'S1.1', kind: 'seedance', purpose: 'C', params: {} }), /allocation/);
  assert.throws(() => l.allocate({ task: 'S1.1', kind: 'seedream', purpose: 'x', params: {} }), /allocation/);
  l.record(e1, { providerId: 'p1', status: 'submitted' });
  assert.equal(JSON.parse(readFileSync(f, 'utf8')).entries[0].providerId, 'p1');
});
test('ledger: rejected entries do not count; reserve released only by KINE_SPIKE_RESERVE', () => {
  const f = join(tmp(), 'l.json');
  const l = createLedger(() => f);
  const a = l.allocate({ task: 'S1.3', kind: 'seedance', purpose: 'a', params: {} });
  l.record(a, { status: 'rejected' });
  l.allocate({ task: 'S1.3', kind: 'seedance', purpose: 'b', params: {} });
  assert.throws(() => l.allocate({ task: 'S1.3', kind: 'seedance', purpose: 'c', params: {} }), /allocation/);
  process.env.KINE_SPIKE_RESERVE = '1';
  try { l.allocate({ task: 'S1.3', kind: 'seedance', purpose: 'c', params: {} }); } finally { delete process.env.KINE_SPIKE_RESERVE; }
});
test('ledger: track cap of 10 Seedance tasks', () => {
  const f = join(tmp(), 'l.json');
  const l = createLedger(() => f);
  const plan: [string, number][] = [['S1.1', 2], ['S1.2', 2], ['S1.3', 1], ['S1.4', 2], ['S1.5', 1], ['S1.6', 1]];
  for (const [t, n] of plan) for (let i = 0; i < n; i++) l.allocate({ task: t, kind: 'seedance', purpose: 'x', params: {} });
  process.env.KINE_SPIKE_RESERVE = '1';
  try {
    l.allocate({ task: 'S1.1', kind: 'seedance', purpose: 'reserve', params: {} });
    assert.throws(() => l.allocate({ task: 'S1.2', kind: 'seedance', purpose: 'over', params: {} }), /cap/);
  } finally { delete process.env.KINE_SPIKE_RESERVE; }
});

test('findProblems / scanDir flag a planted secret; clean otherwise', () => {
  withKey(() => {
    assert.ok(findProblems(`x ${KEY}`).length > 0);
    assert.ok(findProblems('Authorization: Bearer abc').length > 0);
    assert.ok(findProblems('{"u":"https://a.b/c"}').length > 0);
    assert.ok(findProblems('data:image/png;base64,AAAA').length > 0);
    assert.ok(findProblems('a@b.co').length > 0);
    assert.deepEqual(findProblems('{"status":"queued"}'), []);
    const d = tmp();
    mkdirSync(join(d, 'sub'));
    writeFileSync(join(d, 'ok.json'), '{"a":1}');
    assert.deepEqual(scanDir(d).problems, []);
    writeFileSync(join(d, 'sub', 'bad.json'), `{"k":"${KEY}"}`);
    const r = scanDir(d);
    assert.equal(r.files, 2);
    assert.equal(r.problems.length, 1);
    assert.match(r.problems[0], /bad\.json/);
  });
  assert.deepEqual(scanDir(join(tmp(), 'missing')), { files: 0, problems: [] });
});
test('saveFixture redacts then asserts clean; assertClean throws on leftovers', () => {
  const d = tmp();
  const p = saveFixture('t.json', { url: 'https://x.y/z', Authorization: 'Bearer q' }, { dir: d });
  const txt = readFileSync(p, 'utf8');
  assert.ok(txt.includes('<URL>') && txt.includes('recordedAt'));
  assert.deepEqual(findProblems(txt), []);
  assert.throws(() => assertClean('https://leak.example'));
});
test('env() reads the three vars; outDir honours KINE_SPIKE_OUT', () => {
  const prev = process.env.KINE_SPIKE_OUT;
  process.env.KINE_SPIKE_OUT = '/abs/out';
  try { assert.equal(outDir(), '/abs/out/byteplus'); } finally { if (prev === undefined) delete process.env.KINE_SPIKE_OUT; else process.env.KINE_SPIKE_OUT = prev; }
  withKey(() => assert.equal(env().apiKey, KEY));
});

test('attempt: never throws, returns redacted error; ok path returns value', async () => {
  withKey(() => {});
  const bad = await attempt(async () => { throw new Error(`boom ${KEY}`); });
  assert.equal(bad.ok, false);
  const ok = await attempt(async () => 7);
  assert.deepEqual(ok, { ok: true, value: 7 });
});
test('attempt: poll-style loop survives a transient failure', async () => {
  let n = 0;
  const calls: boolean[] = [];
  for (let i = 0; i < 3; i++) calls.push((await attempt(async () => { if (n++ === 0) throw new Error('timeout'); return 1; })).ok);
  assert.deepEqual(calls, [false, true, true]);
});
test('isHttps / download refuses non-https', async () => {
  assert.equal(isHttps('https://a.b/c'), true);
  assert.equal(isHttps('http://a.b/c'), false);
  assert.equal(isHttps(undefined), false);
  assert.equal(isHttps('not a url'), false);
  await assert.rejects(download('http://a.b/c', join(tmp(), 'x')), /not https/);
});
test('saveFixtureSafe: failure is non-fatal and keeps raw copy', () => {
  const raw = tmp();
  const prev = console.error; console.error = () => {};
  try {
    // a Buffer-free trick to force assertClean failure: JSON key survives redaction as an e-mail-free but "Bearer " key name
    const r = saveFixtureSafe('x.json', { 'Bearer x': 1 }, { dir: tmp(), rawDir: raw });
    assert.equal(r, null);
    assert.ok(existsSync(join(raw, 'x.json')));
  } finally { console.error = prev; }
});

// ---- S1.2 draft -> final ----
test('buildFinalize omits every resend-list field (top level and content items)', () => {
  const b = buildFinalize('d-1', '1080p') as Record<string, unknown>;
  const flat = JSON.stringify(b);
  for (const f of FINALIZE_RESEND_LIST) {
    const key = f.split('.').pop()!;
    assert.equal(key in b, false, `top-level ${f}`);
    assert.equal(flat.includes(`"${key}"`), false, `anywhere ${f}`);
  }
  assert.deepEqual(Object.keys(b).sort(), ['content', 'model', 'resolution']);
  assert.equal('draft' in b, false);
  assert.equal(buildFinalize('d-1', '4k').resolution, '4k');
});
test('buildSeedResendProbe: finalize body plus seed 42 only', () => {
  const p = buildSeedResendProbe('d-1');
  assert.deepEqual(p, { ...buildFinalize('d-1', '1080p'), seed: 42 });
});
test('draft body: draft:true, 480p, duration 4, no draft_task item', () => {
  const b = buildSeedanceCreate({ prompt: 'p', resolution: '480p', draft: true });
  assert.equal(b.draft, true);
  assert.equal(b.resolution, '480p');
  assert.equal(b.duration, 4);
});
test('pickDraftFields: draft*/expir* keys at any depth', () => {
  const r = pickDraftFields({ id: 'x', draft: true, draft_task_id: 'd', execution_expires_after: 3600, content: { video_url: 'u' }, nested: { draft_expires_at: 5 }, usage: { total_tokens: 1 } });
  assert.deepEqual(r, { draft: true, draft_task_id: 'd', execution_expires_after: 3600, 'nested.draft_expires_at': 5 });
});
test('draftValidityDays: 14 d from 2026-10-28 10:00 UTC+8, else 7 d', () => {
  const t = Date.UTC(2026, 9, 28, 2, 0, 0) / 1000;
  assert.equal(draftValidityDays(t), 14);
  assert.equal(draftValidityDays(t - 1), 7);
});

test('classifySubmit: only a definitive 4xx is rejected; 5xx/no-id/other is unknown (counted)', () => {
  assert.equal(classifySubmit(200, true), 'submitted');
  assert.equal(classifySubmit(400, false), 'rejected');
  assert.equal(classifySubmit(429, false), 'rejected');
  assert.equal(classifySubmit(500, false), 'unknown');
  assert.equal(classifySubmit(503, true), 'unknown');
  assert.equal(classifySubmit(200, false), 'unknown');
  assert.equal(classifySubmit(302, false), 'unknown');
});
test('ledger: unknown submits stay counted, rejected do not', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'led-')), 'l.json');
  const l = createLedger(() => f);
  const a = l.allocate({ task: 'S1.2', kind: 'seedance', purpose: 'x', params: {} });
  l.record(a, { status: 'unknown' });
  const b = l.allocate({ task: 'S1.2', kind: 'seedance', purpose: 'y', params: {} });
  l.record(b, { status: 'rejected' });
  assert.equal(l.counts().seedance, 1);
});
test('isHardPollError: 401/403/404 only; bail threshold is 5', () => {
  for (const s of [401, 403, 404]) assert.equal(isHardPollError(s), true);
  for (const s of [200, 429, 500]) assert.equal(isHardPollError(s), false);
  assert.equal(MAX_HARD_POLL_ERRORS, 5);
});

// ---------- S1.7 Seedream ----------
const png = (w: number, h: number) => {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
};
test('seedreamSize: tier XOR WxH, never both', () => {
  assert.equal(seedreamSize({ tier: '2K' }), '2K');
  assert.equal(seedreamSize({ width: 1280, height: 720 }), '1280x720');
  assert.throws(() => seedreamSize({ tier: '2K', width: 1280, height: 720 }), /either/);
  assert.throws(() => seedreamSize({}), /either/);
  assert.throws(() => seedreamSize({ width: 1280 }), /width and height/);
});
test('classifySeedreamSize (5.5): tiers 1K/1.5K/2K, pixels 921,600..8,294,400, ratio 1/16..16', () => {
  assert.deepEqual(classifySeedreamSize('1K'), { kind: 'tier' });
  assert.deepEqual(classifySeedreamSize('1280x720'), { kind: 'pixels', pixels: 921_600 });
  assert.equal(classifySeedreamSize('1279x720'), null); // below documented minimum
  assert.equal(classifySeedreamSize('4K'), null); // 4K is a 5.0 lite tier
  assert.equal(classifySeedreamSize('2K 1280x720'), null);
  assert.equal(classifySeedreamSize('9000x1000'), null); // ratio ok (9:1) but 9,000,000 px > 8,294,400 max
  assert.equal(classifySeedreamSize('100x16000'), null); // ratio 1/160
});
test('buildSeedreamBody: validates size, image string or array, response_format, watermark always false', () => {
  assert.throws(() => buildSeedreamBody({ prompt: 'p', size: '1279x720' }), /size/);
  assert.equal(buildSeedreamBody({ prompt: 'p', size: '1280x720' }).size, '1280x720');
  assert.equal(buildSeedreamBody({ prompt: 'p', size: '1K', image: 'u' }).image, 'u');
  assert.deepEqual(buildSeedreamBody({ prompt: 'p', size: '1K', image: ['a', 'b'] }).image, ['a', 'b']);
  assert.equal('image' in buildSeedreamBody({ prompt: 'p', size: '1K' }), false);
  for (const rf of [undefined, 'url', 'b64_json'] as const) {
    const b = buildSeedreamBody({ prompt: 'p', size: '1K', responseFormat: rf });
    assert.equal(b.watermark, false);
    assert.equal(b.response_format, rf ?? 'url');
  }
  // the 11-refs probe is a valid body: only the refs count is off-limit
  assert.equal(buildSeedreamBody({ prompt: 'p', size: '1K', image: Array(11).fill('u') }).image?.length, 11);
});
test('seedreamRefs: n copies; 10 is the 5.5 limit, the probe sends 11', () => {
  assert.equal(SEEDREAM_MAX_REFS, 10);
  assert.deepEqual(seedreamRefs('u', 3), ['u', 'u', 'u']);
  assert.equal(seedreamRefs('u', SEEDREAM_MAX_REFS + 1).length, 11);
  assert.throws(() => seedreamRefs('u', 0));
});
test('pngDimensions: reads IHDR; null on anything else', () => {
  assert.deepEqual(pngDimensions(png(1280, 720)), { width: 1280, height: 720 });
  assert.equal(pngDimensions(Buffer.from('not a png at all, not a png at all')), null);
  assert.equal(pngDimensions(png(1, 1).subarray(0, 20)), null);
  const bad = png(5, 5); bad.write('XXXX', 12, 'ascii');
  assert.equal(pngDimensions(bad), null);
});
test('extractSeedreamImages: url / b64 presence and per-image errors', () => {
  const r = extractSeedreamImages({ data: [{ url: 'https://x/a.png', size: '1024x1024' }, { b64_json: 'QUJD' }, { error: { code: 'X', message: 'm' } }] });
  assert.deepEqual(r.map((i) => [i.hasUrl, i.hasB64, i.error]), [[true, false, null], [false, true, null], [false, false, 'X']]);
  assert.deepEqual(extractSeedreamImages(null), []);
  assert.deepEqual(extractSeedreamImages({ data: 'nope' }), []);
});
test('classifyRefsProbe: tri-state; true only for 4xx InvalidParameter*', () => {
  assert.equal(classifyRefsProbe(400, { error: { code: 'InvalidParameter.TooManyImages' } }), true);
  assert.equal(classifyRefsProbe(400, { error: { code: 'InvalidParameter' } }), true);
  assert.equal(classifyRefsProbe(200, { data: [{ url: 'https://x' }] }), false);
  assert.equal(classifyRefsProbe(401, { error: { code: 'AuthenticationError' } }), null);
  assert.equal(classifyRefsProbe(400, { error: { code: 'OtherError' } }), null);
  assert.equal(classifyRefsProbe(500, null), null);
  assert.equal(classifyRefsProbe(200, { data: [] }), null);
});
test('usageKeys: sorted raw key list, null when absent', () => {
  assert.deepEqual(usageKeys({ usage: { total_tokens: 1, generated_images: 1, output_tokens: 1 } }), ['generated_images', 'output_tokens', 'total_tokens']);
  assert.equal(usageKeys({}), null);
  assert.equal(usageKeys(null), null);
});
test('ledger: S1.7 allows 4 Seedream images; a rejected probe frees its slot', () => {
  const f = join(tmp(), 'l.json');
  const l = createLedger(() => f);
  for (let i = 0; i < 3; i++) l.record(l.allocate({ task: 'S1.7', kind: 'seedream', purpose: `c${i}`, params: {} }), { status: 'submitted' });
  l.record(l.allocate({ task: 'S1.7', kind: 'seedream', purpose: 'probe', params: {} }), { status: 'rejected' });
  l.record(l.allocate({ task: 'S1.7', kind: 'seedream', purpose: 'refs10', params: {} }), { status: 'submitted' });
  assert.throws(() => l.allocate({ task: 'S1.7', kind: 'seedream', purpose: 'x', params: {} }), /exhausted/);
  assert.equal(l.counts().seedream, 4);
});
