// S1.1 throwaway spike: Seedance 2.5 create/get/list/delete round trip.
// Usage: node spikes/byteplus/seedance.ts <models|roundtrip|delete-probe> [--dry-run]
// Without KINE_SPIKE_BYTEPLUS_API_KEY every live subcommand prints NOT RUN and exits 0 (DL-26, Q-S-1).
import { join } from 'node:path';
import {
  NOT_RUN_MSG, SEEDANCE_MODEL, SEEDREAM_MODEL, buildListQuery, buildSeedanceCreate, download, env, ledger, outDir,
  attempt, isHttps, redact, rememberId, request, saveFixture, saveFixtureSafe, type Resp,
} from './lib.ts';

const TASK = 'S1.1';
const PROMPT = 'A slow aerial shot over a calm mountain lake at sunrise, soft mist drifting over the water, no people';
const POLL_MS = 10_000;          // GET 10 s apart, well under 20 QPS
const GIVE_UP_MS = 30 * 60_000;  // give up after 30 min
const TERMINAL = new Set(['succeeded', 'failed', 'cancelled', 'expired']);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const show = (v: unknown) => console.log(JSON.stringify(redact(v), null, 2));

const bodyA = () => buildSeedanceCreate({ prompt: PROMPT, resolution: '480p' });
const bodyB = () => buildSeedanceCreate({ prompt: PROMPT, resolution: '480p' });

function dryRun(cmd: string) {
  console.log(`# --dry-run ${cmd} (no network, no spend; ids are placeholders)`);
  if (cmd === 'models') {
    show({ request: 'GET /models', checks: [SEEDANCE_MODEL, SEEDREAM_MODEL], fixture: 'fixtures/models.json' });
  } else if (cmd === 'roundtrip') {
    show({
      ledger: { task: TASK, kind: 'seedance', purpose: 'A: 480p standard, run to succeeded' },
      submit: { request: 'POST /contents/generations/tasks', body: bodyA() },
      poll: { request: 'GET /contents/generations/tasks/<TASK_A_ID>', everyMs: POLL_MS, giveUpAfterMin: 30 },
      onSucceeded: {
        download: ['content.video_url -> $KINE_SPIKE_OUT/byteplus/S1.1/A.mp4', 'content.last_frame_url -> $KINE_SPIKE_OUT/byteplus/S1.1/A-last-frame.jpg'],
        record: ['usage', 'every distinct raw status with elapsed seconds'],
      },
      list: [
        `GET /contents/generations/tasks?${buildListQuery({ taskIds: ['TASK_A_ID'] })}`,
        `GET /contents/generations/tasks?${buildListQuery({ model: SEEDANCE_MODEL, pageSize: 20 })}`,
      ],
      neverDeletes: 'task A (DELETE on a finished task deletes the record; S1.3/S1.6 need it in the list)',
    });
  } else if (cmd === 'delete-probe') {
    show({
      ledger: { task: TASK, kind: 'seedance', purpose: 'B: 480p, DELETE immediately' },
      submit: { request: 'POST /contents/generations/tasks', body: bodyB() },
      delete: 'DELETE /contents/generations/tasks/<TASK_B_ID>',
      then: 'GET /contents/generations/tasks/<TASK_B_ID> -> record final state (docs: queued -> cancelled, running -> no-op)',
    });
  } else usage();
}
function usage(): never {
  console.error('usage: node spikes/byteplus/seedance.ts <models|roundtrip|delete-probe> [--dry-run] (roundtrip: --resume=<taskId>)');
  process.exit(1);
}

function summarise(r: Resp) { return { httpStatus: r.status, headers: r.headers, body: r.body }; }

async function models() {
  const r = await request('GET', '/models');
  // UNVERIFIED shape: assumes data[].id
  const items: { id?: unknown }[] = Array.isArray(r.body?.data) ? r.body.data : [];
  const find = (id: string) => items.find((m) => m?.id === id) ?? null;
  const out = {
    httpStatus: r.status,
    [SEEDANCE_MODEL]: find(SEEDANCE_MODEL),
    [SEEDREAM_MODEL]: find(SEEDREAM_MODEL),
    totalListed: items.length,
    modelIds: items.map((m) => m?.id),
  };
  saveFixtureSafe('models.json', out);
  console.log(`models: HTTP ${r.status}; ${SEEDANCE_MODEL} listed=${!!out[SEEDANCE_MODEL]}; ${SEEDREAM_MODEL} listed=${!!out[SEEDREAM_MODEL]}`);
  if (r.status !== 200) process.exitCode = 1;
}

async function submit(purpose: string, body: ReturnType<typeof bodyA>) {
  const entry = ledger.allocate({ task: TASK, kind: 'seedance', purpose, params: { resolution: body.resolution, duration: body.duration } });
  const startedAt = Date.now();
  const r = await request('POST', '/contents/generations/tasks', body);
  const id: string | undefined = r.body?.id;
  if (r.status >= 200 && r.status < 300 && id) {
    rememberId(id);
    ledger.record(entry, { providerId: id, status: 'submitted' });
  } else {
    ledger.record(entry, { status: 'rejected' });
  }
  return { r, id, startedAt };
}

async function roundtrip(resumeId?: string) {
  let id = resumeId;
  let startedAt = Date.now();
  if (!id) {
    const s = await submit('A: 480p standard, run to succeeded', bodyA());
    startedAt = s.startedAt;
    saveFixtureSafe('seedance-create-response.json', summarise(s.r), { hashKeys: ['id'] });
    if (!s.id) { console.error(`create failed: HTTP ${s.r.status}`); show(s.r.body); process.exit(1); }
    id = s.id;
    console.log(`created task A (HTTP ${s.r.status})`);
  }
  // Local stdout only (never committed): lets a rerun resume with `roundtrip --resume=<id>`.
  console.log(`task A id (local only): ${id}`);

  const statuses: { raw: string; atSec: number }[] = [];
  let last: Resp | undefined;
  while (Date.now() - startedAt < GIVE_UP_MS) {
    const a = await attempt(() => request('GET', `/contents/generations/tasks/${encodeURIComponent(id!)}`));
    if (!a.ok) { console.error(`poll error (will retry): ${a.error}`); await sleep(POLL_MS); continue; }
    const g = a.value;
    last = g;
    const raw = String(g.body?.status ?? `HTTP ${g.status}`);
    if (statuses.at(-1)?.raw !== raw) {
      statuses.push({ raw, atSec: Math.round((Date.now() - startedAt) / 100) / 10 });
      console.log(`status ${raw} at ${statuses.at(-1)!.atSec}s`);
    }
    if (TERMINAL.has(raw)) break;
    await sleep(POLL_MS);
  }
  if (!last || !TERMINAL.has(String(last.body?.status))) {
    saveFixtureSafe('seedance-roundtrip-timeout.json', { statuses, last: last && summarise(last) });
    console.error('gave up after 30 min without a terminal status'); process.exit(1);
  }
  saveFixtureSafe('seedance-task-final.json', summarise(last));
  const summary: Record<string, unknown> = {
    statuses, finalStatus: last.body.status, usage: last.body.usage ?? null, error: last.body.error ?? null,
    queuedToTerminalSec: statuses.at(-1)?.atSec,
  };
  if (last.body.status === 'succeeded') {
    const dir = join(outDir(), TASK);
    const videoUrl = last.body.content?.video_url;
    const frameUrl = last.body.content?.last_frame_url;
    if (!isHttps(videoUrl)) { summary.video = 'no https content.video_url in succeeded task'; }
    else {
      const d = await attempt(() => download(videoUrl, join(dir, 'A.mp4'))); // exactly once
      summary.video = d.ok ? { file: '$KINE_SPIKE_OUT/byteplus/S1.1/A.mp4', ...d.value } : `download failed: ${d.error}`;
    }
    if (isHttps(frameUrl)) {
      // extension .jpg is UNVERIFIED (docs: JPEG)
      const d = await attempt(() => download(frameUrl, join(dir, 'A-last-frame.jpg')));
      summary.lastFrame = d.ok ? { file: '$KINE_SPIKE_OUT/byteplus/S1.1/A-last-frame.jpg', ...d.value } : `download failed: ${d.error}`;
    } else summary.lastFrame = null;
  }
  saveFixtureSafe('seedance-roundtrip-summary.json', summary);
  // List calls: 1 QPS, so wait between them.
  const byId = await request('GET', `/contents/generations/tasks?${buildListQuery({ taskIds: [id!] })}`);
  saveFixtureSafe('seedance-list-by-task-id.json', summarise(byId));
  await sleep(1100);
  const byModel = await request('GET', `/contents/generations/tasks?${buildListQuery({ model: SEEDANCE_MODEL, pageSize: 20 })}`);
  saveFixtureSafe('seedance-list-by-model.json', summarise(byModel));
  console.log(`done: final=${last.body.status}; fixtures written`);
  show(summary);
}

async function deleteProbe() {
  const { r: created, id } = await submit('B: 480p, DELETE immediately', bodyB());
  saveFixtureSafe('seedance-b-create-response.json', summarise(created), { hashKeys: ['id'] });
  if (!id) { console.error(`create failed: HTTP ${created.status}`); show(created.body); process.exit(1); }
  const del = await request('DELETE', `/contents/generations/tasks/${encodeURIComponent(id)}`);
  saveFixtureSafe('seedance-delete-response.json', summarise(del));
  const after = await request('GET', `/contents/generations/tasks/${encodeURIComponent(id)}`);
  saveFixtureSafe('seedance-delete-after-get.json', summarise(after));
  console.log(`delete: HTTP ${del.status}; after-GET: HTTP ${after.status}, status=${after.body?.status ?? '(none)'}`);
}

const [cmd, ...flags] = process.argv.slice(2);
if (!cmd || !['models', 'roundtrip', 'delete-probe'].includes(cmd)) usage();
if (flags.includes('--dry-run')) dryRun(cmd);
else if (!env().apiKey) console.log(NOT_RUN_MSG);
else {
  try {
    const resume = flags.find((f) => f.startsWith('--resume='))?.slice('--resume='.length);
    if (cmd === 'models') await models();
    else if (cmd === 'roundtrip') await roundtrip(resume);
    else await deleteProbe();
  } catch (e) {
    console.error(redact(String((e as Error).message ?? e)));
    process.exit(1);
  }
}
