// S1.1/S1.2 throwaway spike: Seedance 2.5 create/get/list/delete round trip and draft -> final flow.
// Usage: node spikes/byteplus/seedance.ts <models|roundtrip|delete-probe|draft-final|seed-check> [--dry-run]
// seed-check (S1.4): two same-seed (42) 480p tasks back-to-back -> compare MP4 hash, last-frame hash, BMP mean abs diff (Q-S-r8).
// draft-final: draft 480p -> seed-resend probe -> valid 1080p finalize (optional --resume-draft=<id>).
// Without KINE_SPIKE_BYTEPLUS_API_KEY every live subcommand prints NOT RUN and exits 0 (DL-26, Q-S-1).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SEED_THRESHOLD, bmpMeanAbsDiff, classifySeedCreateError, seedVerdict } from './compare.ts';
import {
  NOT_RUN_MSG, SEEDANCE_MODEL, SEEDREAM_MODEL, buildListQuery, buildSeedanceCreate, download, env, ledger, outDir,
  attempt, isHttps, redact, rememberId, request, saveFixture, saveFixtureSafe, type Resp,
  FINALIZE_RESEND_LIST, MAX_HARD_POLL_ERRORS, buildFinalize, classifySubmit, isHardPollError, buildSeedResendProbe, draftValidityDays, pickDraftFields,
} from './lib.ts';

const TASK = 'S1.1';
const PROMPT = 'A slow aerial shot over a calm mountain lake at sunrise, soft mist drifting over the water, no people';
const POLL_MS = 10_000;          // GET 10 s apart, well under 20 QPS
const GIVE_UP_MS = 30 * 60_000;  // give up after 30 min
const TERMINAL = new Set(['succeeded', 'failed', 'cancelled', 'expired']);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const show = (v: unknown) => console.log(JSON.stringify(redact(v), null, 2));

const bodyA = () => buildSeedanceCreate({ prompt: PROMPT, resolution: '480p' });
const draftBody = () => buildSeedanceCreate({ prompt: PROMPT, resolution: '480p', draft: true });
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
  } else if (cmd === 'draft-final') {
    // the placeholder id is hashed by redact(); print it back as <DRAFT_ID>
    console.log(JSON.stringify(redact({
      step1_draft: {
        ledger: { task: 'S1.2', kind: 'seedance', purpose: 'draft: 480p draft:true, run to succeeded' },
        submit: { request: 'POST /contents/generations/tasks', body: draftBody() },
        poll: { request: 'GET /contents/generations/tasks/<DRAFT_ID>', everyMs: POLL_MS, giveUpAfterMin: 30, retriesTransientErrors: true },
        record: ['every key matching /draft|expir/i (pickDraftFields)', 'created_at', 'usage', 'resolution', 'status timeline'],
        download: 'content.video_url -> $KINE_SPIKE_OUT/byteplus/S1.2/draft.mp4 (once)',
      },
      step2_seedResendProbe: {
        ledger: { task: 'S1.2', kind: 'seedance', purpose: 'seed-resend probe (becomes the final if accepted)' },
        submit: { request: 'POST /contents/generations/tasks', body: buildSeedResendProbe('<DRAFT_ID>') },
        expected: 'rejected, class InvalidParameter.* (05-provider-layer.md:90); record exact HTTP status, code, message',
        ifAccepted: 'record "seed resend accepted, contradicts docs"; this task is the final; no second final sent',
      },
      step3_finalize: {
        onlyIfProbeRejected: true,
        ledger: { task: 'S1.2', kind: 'seedance', purpose: 'final: 1080p via draft_task' },
        submit: { request: 'POST /contents/generations/tasks', body: buildFinalize('<DRAFT_ID>', '1080p') },
        omitted: FINALIZE_RESEND_LIST,
        poll: 'same as step 1', record: ['usage', 'resolution', 'latency', 'draft_task_id'],
        download: 'content.video_url -> $KINE_SPIKE_OUT/byteplus/S1.2/final.mp4 (once)',
      },
      docsOnlyDraftValidity: { createdOnOrAfter_2026_10_28_1000_UTC8: '14 d', earlier: '7 d', note: 'not exercised' },
    }), null, 2).replace(/<ID:sha256:[0-9a-f]{12}>/g, '<DRAFT_ID>'));
  } else if (cmd === 'seed-check') {
    const body = () => buildSeedanceCreate({ prompt: PROMPT, resolution: '480p', seed: 42 });
    console.log(JSON.stringify(redact({
      note: 'seed 42 is an integer in the documented range [-1, 2147483647]; docs document seed for Seedance 1.0 only, 2.x UNVERIFIED (Q-S-4)',
      run1: { ledger: { task: 'S1.4', kind: 'seedance', purpose: 'seed run 1' }, submit: { request: 'POST /contents/generations/tasks', body: body() } },
      run2: { ledger: { task: 'S1.4', kind: 'seedance', purpose: 'seed run 2' }, submit: 'identical body, sent seconds after run 1 (also the ambiguous case for S1.6 reconcile)' },
      onRejection: 'record HTTP status/code/message, stop; verdict false only if a 4xx names seed, else null (inconclusive); run 1 id + --resume hint printed (run 2 not sent)',
      poll: { everyMs: POLL_MS, giveUpAfterMin: 30, retriesTransientErrors: true },
      download: ['content.video_url -> $KINE_SPIKE_OUT/byteplus/S1.4/run{1,2}.mp4', 'content.last_frame_url -> run{1,2}-last-frame.jpg'],
      compare: ['SHA-256 of the MP4s', 'SHA-256 of the last frames', `sips -s format bmp, then bmpMeanAbsDiff; threshold ${SEED_THRESHOLD}/255`],
      verdict: 'seed.supported = true only if last-frame hashes identical or diff <= 2/255; false if a 4xx create error names seed or both frames differ by > 2/255; otherwise null (inconclusive, re-run)',
    }), null, 2));
  } else usage();
}
function usage(): never {
  console.error('usage: node spikes/byteplus/seedance.ts <models|roundtrip|delete-probe|draft-final|seed-check> [--dry-run] (seed-check: --resume=<idRun1>,<idRun2>; roundtrip: --resume=<taskId>; draft-final: --resume-draft=<draftId>)');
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

type AnyBody = { resolution: string; duration?: number };
async function submit(purpose: string, body: AnyBody, task = TASK) {
  const entry = ledger.allocate({ task, kind: 'seedance', purpose, params: { resolution: body.resolution, duration: body.duration } });
  const startedAt = Date.now();
  let r: Resp;
  try {
    r = await request('POST', '/contents/generations/tasks', body);
  } catch (e) {
    // Network error/timeout after the request may have been sent: the task may exist and be billed. Keep it counted.
    ledger.record(entry, { status: 'unknown' });
    console.error(`WARNING: submit outcome unknown (${redact(String((e as Error).message ?? e))}); ledger entry ${entry} stays COUNTED. Release only manually via KINE_SPIKE_RESERVE.`);
    throw e;
  }
  const id: string | undefined = r.body?.id;
  const cls = classifySubmit(r.status, !!id);
  if (cls === 'submitted') {
    rememberId(id);
    ledger.record(entry, { providerId: id, status: 'submitted' });
  } else {
    ledger.record(entry, { status: cls });
    if (cls === 'unknown') console.error(`WARNING: submit returned HTTP ${r.status} without a task id; a task may still have been created and billed. Ledger entry ${entry} stays COUNTED (release only manually via KINE_SPIKE_RESERVE).`);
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
  let hard = 0;
  while (Date.now() - startedAt < GIVE_UP_MS) {
    const a = await attempt(() => request('GET', `/contents/generations/tasks/${encodeURIComponent(id!)}`));
    if (!a.ok) { console.error(`poll error (will retry): ${a.error}`); await sleep(POLL_MS); continue; }
    const g = a.value;
    last = g;
    hard = isHardPollError(g.status) ? hard + 1 : 0;
    if (hard >= MAX_HARD_POLL_ERRORS) { console.error(`poll: ${hard} consecutive HTTP ${g.status}; giving up (task id/key wrong or task deleted)`); break; }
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

// Poll a billed task to a terminal status. Transient errors retry inside the give-up window.
async function pollToTerminal(id: string, startedAt: number) {
  const statuses: { raw: string; atSec: number }[] = [];
  let last: Resp | undefined;
  let hard = 0;
  while (Date.now() - startedAt < GIVE_UP_MS) {
    const a = await attempt(() => request('GET', `/contents/generations/tasks/${encodeURIComponent(id)}`));
    if (!a.ok) { console.error(`poll error (will retry): ${a.error}`); await sleep(POLL_MS); continue; }
    last = a.value;
    hard = isHardPollError(last.status) ? hard + 1 : 0;
    if (hard >= MAX_HARD_POLL_ERRORS) { console.error(`poll: ${hard} consecutive HTTP ${last.status}; giving up (task id/key wrong or task deleted)`); break; }
    const raw = String(last.body?.status ?? `HTTP ${last.status}`);
    if (statuses.at(-1)?.raw !== raw) {
      statuses.push({ raw, atSec: Math.round((Date.now() - startedAt) / 100) / 10 });
      console.log(`status ${raw} at ${statuses.at(-1)!.atSec}s`);
    }
    if (TERMINAL.has(raw)) break;
    await sleep(POLL_MS);
  }
  const done = !!last && TERMINAL.has(String(last.body?.status));
  return { statuses, last, done, totalSec: statuses.at(-1)?.atSec };
}

async function draftFinal(resumeDraft?: string) {
  const T = 'S1.2';
  const dir = join(outDir(), T);
  const report: Record<string, unknown> = {};
  // ---- step 1: draft ----
  let draftId = resumeDraft;
  let started = Date.now();
  if (!draftId) {
    const s = await submit('draft: 480p draft:true, run to succeeded', draftBody(), T);
    started = s.startedAt;
    saveFixtureSafe('seedance-draft-create-response.json', summarise(s.r), { hashKeys: ['id'] });
    if (!s.id) { console.error(`draft create failed: HTTP ${s.r.status}`); show(s.r.body); process.exit(1); }
    draftId = s.id;
  } else rememberId(draftId);
  console.log(`draft id (local only; resume with --resume-draft=<id>): ${draftId}`);
  const d = await pollToTerminal(draftId, started);
  if (!d.last) { console.error('draft: no response within 30 min'); process.exit(1); }
  saveFixtureSafe('seedance-draft-final-state.json', summarise(d.last));
  report.draft = {
    statuses: d.statuses, finalStatus: d.last.body?.status, usage: d.last.body?.usage ?? null, error: d.last.body?.error ?? null,
    resolution: d.last.body?.resolution ?? null, createdAt: d.last.body?.created_at ?? null,
    draftAndExpiryFields: pickDraftFields(d.last.body),
    docsValidityDays: typeof d.last.body?.created_at === 'number' ? draftValidityDays(d.last.body.created_at) : null,
    latencySec: d.totalSec,
  };
  if (!d.done || d.last.body.status !== 'succeeded') {
    saveFixtureSafe('seedance-draft-final-report.json', report);
    console.error(`draft did not succeed (status ${d.last.body?.status}); stopping, no final sent`); show(report); process.exit(1);
  }
  const dv = d.last.body.content?.video_url;
  if (isHttps(dv)) {
    const dl = await attempt(() => download(dv, join(dir, 'draft.mp4')));
    (report.draft as Record<string, unknown>).video = dl.ok ? { file: '$KINE_SPIKE_OUT/byteplus/S1.2/draft.mp4', ...dl.value } : `download failed: ${dl.error}`;
  }
  // ---- step 2: seed-resend probe (Q-S-r7) ----
  await sleep(1100);
  const probeBody = buildSeedResendProbe(draftId);
  const p = await submit('seed-resend probe (becomes the final if accepted)', probeBody, T);
  saveFixtureSafe('seedance-seed-resend-response.json', summarise(p.r), { hashKeys: ['id'] });
  report.seedResendProbe = {
    httpStatus: p.r.status, accepted: !!p.id, errorCode: p.r.body?.error?.code ?? null, errorMessage: p.r.body?.error?.message ?? null,
    body: p.id ? null : p.r.body,
  };
  let finalId: string | undefined;
  let finalStarted = Date.now();
  if (p.id) {
    report.seedResendNote = 'seed resend accepted, contradicts docs; probe task is the final';
    finalId = p.id; finalStarted = p.startedAt;
  } else {
    // ---- step 3: valid finalize ----
    const f = await submit('final: 1080p via draft_task', buildFinalize(draftId, '1080p'), T);
    finalStarted = f.startedAt;
    saveFixtureSafe('seedance-final-create-response.json', summarise(f.r), { hashKeys: ['id'] });
    if (!f.id) {
      saveFixtureSafe('seedance-draft-final-report.json', report);
      console.error(`final create failed: HTTP ${f.r.status}`); show(f.r.body); process.exit(1);
    }
    finalId = f.id;
  }
  console.log(`final id (local only): ${finalId}`);
  const fin = await pollToTerminal(finalId, finalStarted);
  if (fin.last) saveFixtureSafe('seedance-final-state.json', summarise(fin.last));
  report.final = {
    statuses: fin.statuses, finalStatus: fin.last?.body?.status ?? null, usage: fin.last?.body?.usage ?? null, error: fin.last?.body?.error ?? null,
    resolution: fin.last?.body?.resolution ?? null, draftAndExpiryFields: pickDraftFields(fin.last?.body), latencySec: fin.totalSec,
  };
  const fv = fin.last?.body?.content?.video_url;
  if (fin.last?.body?.status === 'succeeded' && isHttps(fv)) {
    const dl = await attempt(() => download(fv, join(dir, 'final.mp4')));
    (report.final as Record<string, unknown>).video = dl.ok ? { file: '$KINE_SPIKE_OUT/byteplus/S1.2/final.mp4', ...dl.value } : `download failed: ${dl.error}`;
  }
  report.usageDraftVsFinal = { draft: (report.draft as Record<string, unknown>).usage, final: (report.final as Record<string, unknown>).usage };
  saveFixtureSafe('seedance-draft-final-report.json', report);
  console.log('done: fixtures written');
  show(report);
}

async function seedCheck(resume?: string) {
  const T = 'S1.4';
  const dir = join(outDir(), T);
  const body = buildSeedanceCreate({ prompt: PROMPT, resolution: '480p', seed: 42 });
  const runs: { id: string; started: number }[] = [];
  if (resume) {
    for (const id of resume.split(',').filter(Boolean)) { rememberId(id); runs.push({ id, started: Date.now() }); }
    if (runs.length !== 2) { console.error('--resume needs exactly <idRun1>,<idRun2>'); process.exit(1); }
  } else {
    for (const n of [1, 2]) {
      const s = await submit(`seed run ${n}: 480p seed 42`, body, T);
      saveFixtureSafe(`seedance-seed-run${n}-create-response.json`, summarise(s.r), { hashKeys: ['id'] });
      if (!s.id) {
        const c = classifySeedCreateError({ httpStatus: s.r.status, hasId: false, code: s.r.body?.error?.code, message: s.r.body?.error?.message });
        const out = { run: n, httpStatus: s.r.status, errorCode: s.r.body?.error?.code ?? null, errorMessage: s.r.body?.error?.message ?? null, submitClass: c.class, verdictSeedSupported: c.verdict, reason: c.reason };
        saveFixtureSafe('seedance-seed-check-report.json', out);
        console.error(`seed run ${n} create failed: HTTP ${s.r.status}; ${c.reason}`);
        if (c.class === 'unknown') console.error('WARNING: a billed task may exist for this run; its ledger entry stays counted.');
        if (runs.length) console.error(`run 1 was submitted and may still be billed: id (local only) ${runs[0].id}; poll it with: seedance.ts roundtrip --resume=${runs[0].id} ; or re-run seed-check.`);
        show(out); process.exit(1);
      }
      runs.push({ id: s.id, started: s.startedAt });
      console.log(`run ${n} id (local only; resume with --resume=<id1>,<id2>): ${s.id}`);
    }
  }
  const results = [];
  for (const [i, run] of runs.entries()) {
    const n = i + 1;
    const p = await pollToTerminal(run.id, run.started);
    if (p.last) saveFixtureSafe(`seedance-seed-run${n}-state.json`, summarise(p.last));
    const info: Record<string, unknown> = { run: n, statuses: p.statuses, finalStatus: p.last?.body?.status ?? null, usage: p.last?.body?.usage ?? null, error: p.last?.body?.error ?? null, seedEchoed: p.last?.body?.seed ?? null };
    const v = p.last?.body?.content?.video_url;
    const f = p.last?.body?.content?.last_frame_url;
    if (p.last?.body?.status === 'succeeded') {
      const dv = isHttps(v) ? await attempt(() => download(v, join(dir, `run${n}.mp4`))) : null;
      const df = isHttps(f) ? await attempt(() => download(f, join(dir, `run${n}-last-frame.jpg`))) : null;
      info.video = dv ? (dv.ok ? dv.value : `download failed: ${dv.error}`) : 'no https content.video_url';
      info.lastFrame = df ? (df.ok ? df.value : `download failed: ${df.error}`) : 'no https content.last_frame_url';
    }
    results.push(info);
  }
  const sha = (r: Record<string, unknown>, k: string) => (typeof r[k] === 'object' && r[k] ? (r[k] as { sha256: string }).sha256 : null);
  const videoHashEqual = sha(results[0], 'video') !== null && sha(results[0], 'video') === sha(results[1], 'video');
  const frameHashEqual = sha(results[0], 'lastFrame') !== null && sha(results[0], 'lastFrame') === sha(results[1], 'lastFrame');
  let meanAbsDiff: number | null = null;
  let diffError: string | null = null;
  try {
    const bmps = [1, 2].map((n) => {
      const out = join(dir, `run${n}-last-frame.bmp`);
      execFileSync('sips', ['-s', 'format', 'bmp', join(dir, `run${n}-last-frame.jpg`), '--out', out], { stdio: 'pipe' });
      return readFileSync(out);
    });
    meanAbsDiff = bmpMeanAbsDiff(bmps[0], bmps[1]);
  } catch (e) { diffError = redact(String((e as Error).message ?? e)) as string; }
  const succeeded = results.every((r) => r.finalStatus === 'succeeded');
  const report = {
    videoHashEqual, frameHashEqual, meanAbsDiff, thresholdOf255: SEED_THRESHOLD, diffError, runs: results,
    verdictSeedSupported: succeeded ? seedVerdict({ frameHashEqual, meanAbsDiff }) : null,
    note: !succeeded ? 'a run did not succeed; inconclusive, re-run needed' : meanAbsDiff === null && !frameHashEqual ? 'frames could not be compared (download/sips failed); inconclusive, re-run needed' : undefined,
  };
  saveFixtureSafe('seedance-seed-check-report.json', report);
  console.log('done: fixtures written');
  show(report);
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
if (!cmd || !['models', 'roundtrip', 'delete-probe', 'draft-final', 'seed-check'].includes(cmd)) usage();
if (flags.includes('--dry-run')) dryRun(cmd);
else if (!env().apiKey) console.log(NOT_RUN_MSG);
else {
  try {
    const resume = flags.find((f) => f.startsWith('--resume='))?.slice('--resume='.length);
    if (cmd === 'models') await models();
    else if (cmd === 'roundtrip') await roundtrip(resume);
    else if (cmd === 'seed-check') await seedCheck(flags.find((f) => f.startsWith('--resume='))?.slice('--resume='.length));
    else if (cmd === 'draft-final') await draftFinal(flags.find((f) => f.startsWith('--resume-draft='))?.slice('--resume-draft='.length));
    else await deleteProbe();
  } catch (e) {
    console.error(redact(String((e as Error).message ?? e)));
    process.exit(1);
  }
}
