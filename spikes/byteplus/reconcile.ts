// S1.3 throwaway spike: reconcile a lost Seedance submit via the list endpoint (07 "Unknown submits", BytePlus row; Q-S-r9).
// Usage: node spikes/byteplus/reconcile.ts <lost-submit|evaluate-all> [--dry-run]
// Without KINE_SPIKE_BYTEPLUS_API_KEY every live subcommand prints NOT RUN and exits 0 (DL-26, Q-S-1). Plain node, erasable TS only.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NOT_RUN_MSG, SEEDANCE_MODEL, buildListQuery, buildSeedanceCreate, classifySubmit, env, ledger, outDir, redact, rememberId,
  request, saveFixtureSafe, type Entry,
} from './lib.ts';

// Exact values: window [submit_started_at - 5 s, + 120 s] (07-generation-tracker.md:145 via Q-S-r9); page_size 100 (07) within <=500 (05:39); list 1 QPS (05:39).
export const WINDOW_BEFORE_MS = 5_000;
export const WINDOW_AFTER_MS = 120_000;
export const LIST_PAGE_SIZE = 100;
export const LIST_THROTTLE_MS = 1_100;
const TASK = 'S1.3';

export type ListItem = {
  id: string; model?: string; status?: string; created_at?: number; // unix seconds (Q-S-4 §3)
  resolution?: string; ratio?: string; duration?: number; draft?: boolean;
};
export type MatchParams = { resolution?: string; ratio?: string; duration?: number; draft?: boolean };
export type MatchOutcome = { outcome: 'match' | 'none' | 'ambiguous'; candidates: ListItem[] };

// Pure. Params left undefined in the request (e.g. a finalize omits duration/ratio) are not compared.
// `draft` absent on an item counts as false. 0 candidates -> none (ask), exactly 1 -> match, >1 -> ambiguous (ask).
export function matchCandidates(
  listItems: ListItem[],
  req: { submitStartedAt: number; params: MatchParams }, // submitStartedAt: epoch ms
  claimedIds: Iterable<string> = [],
): MatchOutcome {
  const claimed = new Set(claimedIds);
  const lo = req.submitStartedAt - WINDOW_BEFORE_MS;
  const hi = req.submitStartedAt + WINDOW_AFTER_MS;
  const p = req.params;
  const candidates = listItems.filter((it) => {
    if (!it || typeof it.id !== 'string' || claimed.has(it.id)) return false;
    if (typeof it.created_at !== 'number') return false;
    const ms = it.created_at * 1000;
    if (ms < lo || ms > hi) return false;
    if (p.resolution !== undefined && it.resolution !== p.resolution) return false;
    if (p.ratio !== undefined && it.ratio !== p.ratio) return false;
    if (p.duration !== undefined && it.duration !== p.duration) return false;
    if (p.draft !== undefined && Boolean(it.draft) !== Boolean(p.draft)) return false;
    return true;
  });
  return { outcome: candidates.length === 0 ? 'none' : candidates.length === 1 ? 'match' : 'ambiguous', candidates };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const show = (v: unknown) => console.log(JSON.stringify(redact(v), null, 2));
const listQuery = (pageNum?: number) => buildListQuery({ model: SEEDANCE_MODEL, pageSize: LIST_PAGE_SIZE, ...(pageNum ? { pageNum } : {}) });

// All pages of the model list, >=1 s between calls (1 QPS). Stops at `total` or after 5 pages.
async function listAll(): Promise<{ items: ListItem[]; total: number | null; pages: number; httpStatuses: number[] }> {
  const items: ListItem[] = [];
  const httpStatuses: number[] = [];
  let total: number | null = null;
  let pages = 0;
  for (let page = 1; page <= 5; page++) {
    if (page > 1) await sleep(LIST_THROTTLE_MS);
    const r = await request('GET', `/contents/generations/tasks?${listQuery(page)}`);
    httpStatuses.push(r.status);
    pages++;
    if (r.status !== 200) break;
    const got: ListItem[] = Array.isArray(r.body?.items) ? r.body.items : [];
    for (const it of got) rememberId(it?.id);
    items.push(...got);
    if (typeof r.body?.total === 'number') total = r.body.total;
    if (got.length < LIST_PAGE_SIZE || (total !== null && items.length >= total)) break;
  }
  return { items, total, pages, httpStatuses };
}

// Params the ledger entry's request carried. The ledger stores resolution+duration only (lib.ts); ratio is the buildSeedanceCreate
// default 16:9 for S1.1/S1.3 submits and draft is read from the purpose text. Finalize submits sent neither duration nor ratio.
export function paramsFromEntry(e: Entry): MatchParams {
  const p = (e.params ?? {}) as { resolution?: string; duration?: number };
  const isFinal = /final|seed-resend/.test(e.purpose);
  return {
    resolution: p.resolution ?? (isFinal ? '1080p' : undefined),
    ...(isFinal ? {} : { ratio: '16:9', duration: p.duration }),
    draft: /^draft/.test(e.purpose),
  };
}

function dryRun() {
  const body = buildSeedanceCreate({ prompt: '<PROMPT>', resolution: '480p' });
  console.log('# --dry-run reconcile (no network, no spend)');
  show({
    lostSubmit: {
      steps: [
        'ledger.allocate(S1.3, seedance) BEFORE submit; submit_started_at = Date.now()',
        'POST /contents/generations/tasks (body below); returned id written ONLY to $KINE_SPIKE_OUT/byteplus/S1.3/sealed-id.txt',
        'sleep >=1.1 s, then list pages (>=1.1 s apart)',
        'matchCandidates(items, {submitStartedAt, params}, claimed = every OTHER ledger providerId); compare to sealed id',
      ],
      body,
      list: `GET /contents/generations/tasks?${listQuery(1)}`,
      window: `created_at*1000 in [submit_started_at - ${WINDOW_BEFORE_MS} ms, submit_started_at + ${WINDOW_AFTER_MS} ms]`,
      matchFields: ['resolution', 'ratio', 'duration', 'draft'],
    },
    evaluateAll: {
      steps: ['read ledger entries with providerId', 'one list call (paged, 1 QPS)', 'for each entry: claimed = others (variant A) / none (variant B); matchCandidates; table'],
      list: `GET /contents/generations/tasks?${listQuery(1)}`,
    },
  });
}

async function lostSubmit() {
  const params: MatchParams = { resolution: '480p', ratio: '16:9', duration: 4, draft: false };
  const claimed = ledger.entries().filter((e) => e.providerId).map((e) => e.providerId as string);
  const entry = ledger.allocate({ task: TASK, kind: 'seedance', purpose: 'lost-submit: 480p standard, ID sealed', params: { resolution: '480p', duration: 4 } });
  const submitStartedAt = Date.now();
  let r;
  try { r = await request('POST', '/contents/generations/tasks', buildSeedanceCreate({ prompt: 'A slow aerial shot over a calm mountain lake at sunrise, soft mist drifting over the water, no people', resolution: '480p' })); }
  catch (e) {
    ledger.record(entry, { status: 'unknown' });
    console.error(`WARNING: submit outcome unknown; ledger entry ${entry} stays COUNTED. (That IS a real lost submit; re-run evaluate-all/lost-submit matcher manually.)`);
    throw e;
  }
  const sealed: string | undefined = r.body?.id;
  const cls = classifySubmit(r.status, !!sealed);
  if (cls === 'submitted') { rememberId(sealed); ledger.record(entry, { providerId: sealed, status: 'submitted' }); }
  else ledger.record(entry, { status: cls });
  if (!sealed) { console.error(`submit returned HTTP ${r.status} without id (${cls})`); show(r.body); process.exit(1); }
  const dir = join(outDir(), TASK);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'sealed-id.txt'), sealed + '\n'); // never read by the matcher
  console.log(`submitted (HTTP ${r.status}); id sealed in $KINE_SPIKE_OUT/byteplus/S1.3/sealed-id.txt`);
  await sleep(LIST_THROTTLE_MS);
  const listed = await listAll();
  const m = matchCandidates(listed.items, { submitStartedAt, params }, claimed);
  const matchedSealed = m.outcome === 'match' && m.candidates[0].id === sealed;
  const report = {
    listHttp: listed.httpStatuses, listed: listed.items.length, total: listed.total, pages: listed.pages,
    claimedCount: claimed.length, outcome: m.outcome, candidateCount: m.candidates.length,
    candidateIsSealed: m.candidates.map((c) => c.id === sealed), matchedSealed,
    listItemKeys: [...new Set(listed.items.flatMap((i) => Object.keys(i)))].sort(),
  };
  saveFixtureSafe('reconcile-lost-submit.json', { report, candidates: m.candidates });
  console.log(matchedSealed ? 'PASS: matcher found the sealed task' : `FAIL/failure mode: outcome=${m.outcome}`);
  show(report);
}

async function evaluateAll() {
  const mine = ledger.entries().filter((e) => e.providerId && e.kind === 'seedance');
  if (mine.length === 0) { console.log('no ledger entries with a providerId; nothing to evaluate'); return; }
  for (const e of mine) rememberId(e.providerId);
  const listed = await listAll();
  if (listed.httpStatuses.at(-1) !== 200) { console.error(`list failed: HTTP ${listed.httpStatuses.at(-1)}`); process.exit(1); }
  const rows = mine.map((e) => {
    const startedAt = Date.parse(e.submittedAt);
    const params = paramsFromEntry(e);
    const others = mine.filter((o) => o.id !== e.id).map((o) => o.providerId as string);
    const find = (claimed: string[]) => {
      const m = matchCandidates(listed.items, { submitStartedAt: startedAt, params }, claimed);
      return { outcome: m.outcome, n: m.candidates.length, selfIn: m.candidates.some((c) => c.id === e.providerId) };
    };
    const present = listed.items.some((i) => i.id === e.providerId);
    return { task: e.task, purpose: e.purpose, id: e.providerId, inList: present, othersClaimed: find(others), noneClaimed: find([]) };
  });
  saveFixtureSafe('reconcile-evaluate-all.json', { listed: listed.items.length, total: listed.total, rows }, { hashKeys: ['id'] });
  console.log('| task | purpose | in list | others claimed | none claimed |\n|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.task} | ${r.purpose} | ${r.inList} | ${r.othersClaimed.outcome}(${r.othersClaimed.n}, self=${r.othersClaimed.selfIn}) | ${r.noneClaimed.outcome}(${r.noneClaimed.n}, self=${r.noneClaimed.selfIn}) |`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...flags] = process.argv.slice(2);
  if (!cmd || !['lost-submit', 'evaluate-all'].includes(cmd)) {
    console.error('usage: node spikes/byteplus/reconcile.ts <lost-submit|evaluate-all> [--dry-run]');
    process.exit(1);
  }
  if (flags.includes('--dry-run')) dryRun();
  else if (!env().apiKey) console.log(NOT_RUN_MSG);
  else {
    try { await (cmd === 'lost-submit' ? lostSubmit() : evaluateAll()); }
    catch (e) { console.error(redact(String((e as Error).message ?? e))); process.exit(1); }
  }
}
