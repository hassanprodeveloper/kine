// MiniMax task calls (V18-T06; wire facts docs/research/v18-minimax-wire.md). MockAgent only, synthetic fixtures.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import { createMinimaxClient, MINIMAX_BASE_URL } from './client';
import { createMinimaxTasks, extractResult, toStatus } from './tasks';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/minimax/_tasks');
const fx = (n: string) => (JSON.parse(readFileSync(join(dir, `${n}.json`), 'utf8')) as { response: { status: number; body: object } }).response;
const json = { headers: { 'content-type': 'application/json' } };

function setup() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const pool = agent.get(MINIMAX_BASE_URL);
  const client = createMinimaxClient({ secrets: { get: async () => 'placeholder-key' }, dispatcher: agent, now: () => 1 });
  return { pool, tasks: createMinimaxTasks(client, { now: () => 5_000 }) };
}

describe('submitTask / getStatus', () => {
  it('POSTs /v2/video_generation and returns the task id', async () => {
    const { pool, tasks } = setup();
    let seen: unknown;
    pool.intercept({ path: '/v2/video_generation', method: 'POST' }).reply((o) => {
      seen = JSON.parse(String(o.body));
      return { statusCode: 200, data: JSON.stringify(fx('submit-ok').body), responseOptions: json };
    });
    expect(await tasks.submitTask({ model: 'MiniMax-H3' }, { signal: new AbortController().signal })).toBe('mm-task-1');
    expect(seen).toEqual({ model: 'MiniMax-H3' });
  });

  it('a 2xx without task_id is submit_unconfirmed', async () => {
    const { pool, tasks } = setup();
    pool.intercept({ path: '/v2/video_generation', method: 'POST' }).reply(200, {}, json);
    await expect(tasks.submitTask({}, { signal: new AbortController().signal })).rejects.toMatchObject({ kine: { code: 'submit_unconfirmed' } });
  });

  it.each([
    ['queued', 'queued'],
    ['running', 'running'],
    ['succeeded', 'succeeded'],
    ['failed', 'failed'],
    ['cancelled', 'cancelled'],
    ['expired', 'expired'],
    ['success-flat', 'succeeded'],
  ])('status %s -> %s', async (name, state) => {
    const { pool, tasks } = setup();
    pool.intercept({ path: '/v2/query/video_generation/mm-task-1', method: 'GET' }).reply(200, fx(`status-${name}`).body, json);
    const s = await tasks.getStatus('mm-task-1');
    expect(s.state).toBe(state);
  });

  it('a succeeded task carries the url and usage tokens; the fresh url is not time-stamped', async () => {
    const s = toStatus(fx('status-succeeded').body, 1);
    expect(s.result).toMatchObject({ outputs: [{ url: 'https://result.example.invalid/mm/video-1.mp4', mime: 'video/mp4' }], usage: { total_tokens: 1200, prompt_tokens: 100, completion_tokens: 1100 } });
    expect(extractResult(s).outputs[0]?.url).toContain('video-1.mp4');
  });

  it('a success without content.url is still running; an unknown string is never terminal', () => {
    expect(toStatus({ task: { status: 'succeeded' } }, 1).state).toBe('running');
    expect(toStatus({ task: { status: 'weird' } }, 1)).toMatchObject({ state: 'running', raw: 'weird' });
  });

  it('a failed task maps task.error through mapMinimaxError (code from the field or the message)', () => {
    const s = toStatus(fx('status-failed').body, 7);
    expect(s.error).toMatchObject({ code: 'content_rejected', provider: 'minimax', providerCode: '1026' });
    const m = toStatus({ task: { status: 'failed', error: { message: 'high load (2064)' } } }, 7);
    expect(m.error?.code).toBe('provider_overloaded');
  });

  it('getStatus on a 404 rejects with the 404 meta (poller treats it as fatal)', async () => {
    const { pool, tasks } = setup();
    pool.intercept({ path: '/v2/query/video_generation/gone', method: 'GET' }).reply(404, { error: { type: 'bad_request_error', message: 'invalid task_id' } }, json);
    await expect(tasks.getStatus('gone')).rejects.toBeDefined();
  });
});

describe('getStatuses (list by ids)', () => {
  it('asks for a batch of 20 ids in one call with page_size 20', async () => {
    const { pool, tasks } = setup();
    const ids = Array.from({ length: 20 }, (_, i) => `id${i}`);
    let path = '';
    pool.intercept({ path: (p) => p.startsWith('/v2/query/video_generation?'), method: 'GET' }).reply((o) => {
      path = o.path;
      return { statusCode: 200, data: JSON.stringify({ total: 20, items: ids.map((id) => ({ id, status: 'running' })) }), responseOptions: json };
    });
    const out = await tasks.getStatuses(ids);
    expect(out.size).toBe(20);
    expect(out.get('id7')?.state).toBe('running');
    const q = new URL(path, MINIMAX_BASE_URL).searchParams;
    expect(q.getAll('filter.task_ids')).toEqual(ids);
    expect(q.get('page_size')).toBe('20');
  });

  it('splits 21 ids into two calls', async () => {
    const { pool, tasks } = setup();
    const ids = Array.from({ length: 21 }, (_, i) => `id${i}`);
    let calls = 0;
    pool.intercept({ path: (p) => p.startsWith('/v2/query/video_generation?'), method: 'GET' }).reply(() => {
      calls++;
      return { statusCode: 200, data: JSON.stringify({ items: [] }), responseOptions: json };
    }).times(2);
    await tasks.getStatuses(ids);
    expect(calls).toBe(2);
  });
});

describe('listForReconcile', () => {
  const run = async (since: number, until: number) => {
    const { pool, tasks } = setup();
    let path = '';
    pool.intercept({ path: (p) => p.startsWith('/v2/query/video_generation?'), method: 'GET' }).reply((o) => {
      path = o.path;
      return { statusCode: 200, data: JSON.stringify(fx('list-two').body), responseOptions: json };
    });
    const out = await tasks.listForReconcile({ model: 'MiniMax-H3', since, until });
    return { out, q: new URL(path, MINIMAX_BASE_URL).searchParams };
  };
  it('0 candidates outside the window', async () => {
    expect((await run(2_000_000, 3_000_000)).out).toEqual([]);
  });
  it('1 candidate; fields in ms and request terms', async () => {
    const { out, q } = await run(999_000, 1_002_000);
    expect(q.get('filter.model')).toBe('MiniMax-H3');
    expect(out).toEqual([{ providerJobId: 'mm-a', createdAt: 1_000_000, resolution: '768P', ratio: '16:9', duration: 5 }]);
  });
  it('2 candidates; an empty ratio is left out', async () => {
    const { out } = await run(999_000, 1_010_000);
    expect(out.map((c) => c.providerJobId)).toEqual(['mm-a', 'mm-b']);
    expect(out[1]).not.toHaveProperty('ratio');
  });
});

describe('cancel', () => {
  it('a queued task is cancelled', async () => {
    const { pool, tasks } = setup();
    pool.intercept({ path: '/v2/video_generation/mm-task-1', method: 'DELETE' }).reply(200, fx('cancel-ok').body, json);
    expect(await tasks.cancel('mm-task-1')).toBe('cancelled');
  });
  it('a running task errors -> not_cancellable', async () => {
    const { pool, tasks } = setup();
    const e = fx('cancel-running');
    pool.intercept({ path: '/v2/video_generation/mm-task-1', method: 'DELETE' }).reply(e.status, e.body, json);
    expect(await tasks.cancel('mm-task-1')).toBe('not_cancellable');
  });
  it('a deleted record (finished task) is not a cancellation', async () => {
    const { pool, tasks } = setup();
    pool.intercept({ path: '/v2/video_generation/t', method: 'DELETE' }).reply(200, { task_id: 't', action: 'deleted', status: 'deleted' }, json);
    expect(await tasks.cancel('t')).toBe('not_cancellable');
  });
});
