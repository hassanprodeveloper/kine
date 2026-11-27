// S1.7 throwaway spike: Seedream 5.5 synchronous generation (sizes, watermark, b64 vs url, refs limit, usage).
// Usage: node spikes/byteplus/seedream.ts matrix [--dry-run]
// Order (ledger task S1.7, allocation 4): A 1K/url, B 2K/b64_json, C 1280x720/url, then the 11-refs probe
// (expected 4xx InvalidParameter*, uncounted), then D 10 refs. If the probe is ACCEPTED it bills a slot and D is skipped.
// Without KINE_SPIKE_BYTEPLUS_API_KEY the live run prints NOT RUN and exits 0 (DL-26, Q-S-1).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  NOT_RUN_MSG, attempt, buildSeedreamBody, classifyRefsProbe, classifySubmit, download, env, extractSeedreamImages, isHttps,
  ledger, outDir, pngDimensions, redact, refsEvidence, refsSource, request, saveFixtureSafe, seedreamRefs, SEEDREAM_MAX_REFS, usageKeys, type Resp,
} from './lib.ts';

const TASK = 'S1.7';
const TIMEOUT_MS = 180_000; // sync image calls (05-provider-layer.md:30)
const URL_TTL_MS = 24 * 3_600_000; // URLs expire 24 h after generation (Q-S-4 §4)
const FOX = '3D cartoon fox character turnaround sheet, front, side and back views, flat neutral background, clean studio lighting';
const LIGHTHOUSE = 'A stylized paper-cut illustration of a lighthouse on a rocky coast at dusk, no people';
const BALLOON = 'A stylized papercraft hot air balloon drifting over rolling green hills, no people';
const FOX_REFS = 'The same cartoon fox sitting in a sunlit forest clearing, same character design as the references';

type Step = { label: string; file: string; body: ReturnType<typeof buildSeedreamBody>; purpose: string };
const stepA = (): Step => ({ label: 'A', file: 'A-1K.png', purpose: '1K / url / png (fox turnaround; reused by S1.5/S1.6)', body: buildSeedreamBody({ prompt: FOX, size: '1K', responseFormat: 'url' }) });
const stepB = (): Step => ({ label: 'B', file: 'B-2K.png', purpose: '2K / b64_json / png', body: buildSeedreamBody({ prompt: LIGHTHOUSE, size: '2K', responseFormat: 'b64_json' }) });
const stepC = (): Step => ({ label: 'C', file: 'C-1280x720.png', purpose: 'custom 1280x720 (921,600 px, documented minimum) / url', body: buildSeedreamBody({ prompt: BALLOON, size: '1280x720', responseFormat: 'url' }) });
const stepRefs = (label: string, ref: string, n: number, purpose: string): Step => ({
  label, file: `${label}-${n}refs.png`, purpose,
  body: buildSeedreamBody({ prompt: FOX_REFS, size: '1K', responseFormat: 'url', image: seedreamRefs(ref, n) }),
});
const stepD = (ref: string) => stepRefs('D', ref, SEEDREAM_MAX_REFS, `${SEEDREAM_MAX_REFS} refs (A's output repeated) / url`);
const stepProbe = (ref: string) => stepRefs('P', ref, SEEDREAM_MAX_REFS + 1, `${SEEDREAM_MAX_REFS + 1}-refs probe, expected 4xx InvalidParameter*`);

const show = (v: unknown) => console.log(JSON.stringify(redact(v), null, 2));

function dryRun() {
  console.log('# --dry-run matrix (no network, no spend; URLs/base64 are placeholders)');
  const REF = 'https://<URL_OF_A_OUTPUT>';
  const steps = [stepA(), stepB(), stepC(), stepProbe(REF), stepD(REF)];
  show({
    ledger: { task: TASK, kind: 'seedream', allocation: 4, note: 'probe is 4xx-rejected (uncounted); if accepted it counts and D is skipped' },
    request: 'POST /images/generations', clientTimeoutMs: TIMEOUT_MS,
    steps: steps.map((s) => ({ label: s.label, purpose: s.purpose, file: s.file, body: s.body.image ? { ...s.body, image: `[${(s.body.image as string[]).length} x <URL>]` } : s.body })),
    record: ['latency', 'usage (raw + key list)', 'returned dimensions from the PNG header', 'url vs b64 presence', 'manifest.json (local)'],
  });
}

type ManifestEntry = {
  label: string; file: string | null; size: string; response_format: string; refs: number; createdAt: string; urlExpiresAt: string | null;
  latencyMs: number | null; http: number | null; hasUrl: boolean; hasB64: boolean; imagesReturned: number; usage: unknown;
  dimensions: { width: number; height: number } | null; dimensionsMatchSize: boolean | null; bytes: number | null;
  url: string | null; // local-only (needed by S1.5/S1.6 within 24 h); never committed
  watermarkVisible: boolean | null; // null until a human/builder inspects the PNG
  note?: string;
};

// Summary safe to commit: no URLs/base64 (redact handles the rest).
function summarise(r: Resp, step: Step) {
  const b = r.body;
  return {
    http: r.status,
    request: { ...step.body, image: step.body.image ? `${(step.body.image as string[] | string).length} ref(s)` : undefined },
    response: b && typeof b === 'object'
      ? { created: b.created, model: b.model, usage: b.usage, error: b.error,
          data: Array.isArray(b.data) ? b.data.map((d: any) => ({ size: d?.size, output_format: d?.output_format, background: d?.background, // spike: untyped provider JSON
            url: d?.url ? '<present>' : undefined, b64_json: d?.b64_json ? '<present>' : undefined, error: d?.error })) : b.data }
      : String(b).slice(0, 500),
    headers: r.headers,
  };
}

async function run(dir: string, step: Step): Promise<{ entry: ManifestEntry; resp: Resp | null; counted: boolean; hardStop: boolean }> {
  const id = ledger.allocate({ task: TASK, kind: 'seedream', purpose: step.purpose, params: { size: step.body.size, response_format: step.body.response_format, refs: Array.isArray(step.body.image) ? step.body.image.length : 0 } });
  const t0 = Date.now();
  const sent = await attempt(() => request('POST', '/images/generations', step.body, TIMEOUT_MS));
  const latencyMs = Date.now() - t0;
  const refs = Array.isArray(step.body.image) ? step.body.image.length : 0;
  const base: ManifestEntry = {
    label: step.label, file: null, size: step.body.size, response_format: step.body.response_format, refs, createdAt: new Date().toISOString(),
    urlExpiresAt: null, latencyMs, http: null, hasUrl: false, hasB64: false, imagesReturned: 0, usage: null, dimensions: null,
    dimensionsMatchSize: null, bytes: null, url: null, watermarkVisible: null,
  };
  if (!sent.ok) {
    // network error/timeout after the request left: a billed image may exist -> stays counted
    ledger.record(id, { status: 'unknown' });
    return { entry: { ...base, note: `request error (counted as unknown): ${sent.error}` }, resp: null, counted: true, hardStop: false };
  }
  const r = sent.value;
  const imgs = extractSeedreamImages(r.body);
  const status = classifySubmit(r.status, imgs.some((i) => i.hasUrl || i.hasB64));
  ledger.record(id, { status });
  saveFixtureSafe(`seedream-${step.label}.json`, summarise(r, step));
  const entry: ManifestEntry = { ...base, http: r.status, hasUrl: imgs.some((i) => i.hasUrl), hasB64: imgs.some((i) => i.hasB64), imagesReturned: imgs.length, usage: r.body?.usage ?? null };
  const created = typeof r.body?.created === 'number' ? r.body.created * 1000 : Date.now();
  entry.createdAt = new Date(created).toISOString();
  if (entry.hasUrl) entry.urlExpiresAt = new Date(created + URL_TTL_MS).toISOString();
  const first = r.body?.data?.[0];
  if (status === 'submitted' && first) {
    const dest = join(dir, step.file);
    // never lose a billed result: each persistence step is isolated
    const saved = await attempt(async () => {
      if (typeof first.b64_json === 'string' && first.b64_json) { const buf = Buffer.from(first.b64_json, 'base64'); writeFileSync(dest, buf); return { bytes: buf.length }; }
      if (isHttps(first.url)) { entry.url = first.url; return download(first.url, dest); }
      throw new Error('no https url and no b64_json in data[0]');
    });
    if (saved.ok) {
      entry.file = step.file; entry.bytes = saved.value.bytes;
      const dim = pngDimensions(readFileSync(dest));
      entry.dimensions = dim;
      const m = /^(\d+)x(\d+)$/.exec(step.body.size);
      entry.dimensionsMatchSize = dim && m ? dim.width === Number(m[1]) && dim.height === Number(m[2]) : null; // tier: no WxH to compare, recorded raw
    } else entry.note = `image not saved: ${saved.error}`;
  }
  return { entry, resp: r, counted: status !== 'rejected', hardStop: r.status === 401 || r.status === 403 };
}

async function matrix() {
  const dir = join(outDir(), TASK);
  mkdirSync(dir, { recursive: true });
  const manifestFile = join(dir, 'manifest.json');
  const manifest: { entries: ManifestEntry[]; refsLimit?: { sent: number; http: number | null; enforced: boolean | null; code: string | null; source: 'url' | 'data-uri'; strength: 'normal' | 'weaker' | 'none' } } =
    existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : { entries: [] };
  const save = () => writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
  const done = (l: string) => manifest.entries.some((e) => e.label === l && e.http !== null);
  const push = (e: ManifestEntry) => { manifest.entries = manifest.entries.filter((x) => x.label !== e.label); manifest.entries.push(e); save(); };

  for (const step of [stepA(), stepB(), stepC()]) {
    if (done(step.label)) { console.log(`${step.label}: already recorded, skipped`); continue; }
    const out = await run(dir, step);
    push(out.entry);
    console.log(`${step.label}: HTTP ${out.entry.http ?? 'error'}, ${out.entry.latencyMs} ms, dims ${JSON.stringify(out.entry.dimensions)}, url=${out.entry.hasUrl} b64=${out.entry.hasB64}${out.entry.note ? ` (${out.entry.note})` : ''}`);
    if (out.hardStop) { console.log('stopping: 401/403, fix the key and re-run (matrix resumes)'); return; }
  }
  // ref source for D/probe: A's URL (24 h), else A's PNG as a data URI, else skip with a reason
  const a = manifest.entries.find((e) => e.label === 'A');
  const aFile = a?.file ? join(dir, a.file) : null;
  const aStillValid = a?.url && a.urlExpiresAt && Date.parse(a.urlExpiresAt) > Date.now();
  const ref = aStillValid ? (a!.url as string) : aFile && existsSync(aFile) ? `data:image/png;base64,${readFileSync(aFile).toString('base64')}` : null;
  if (!ref) { console.log('refs probe and D skipped: no usable output of A (re-run after fixing A)'); return; }

  if (!done('P')) try {
    const out = await run(dir, stepProbe(ref));
    push(out.entry);
    // S1.7 review carry (Q-S-15): a data-URI probe is weaker evidence (a rejection may come from request size, not the 10-ref limit)
    const source = refsSource(ref);
    const verdict = out.resp ? classifyRefsProbe(out.resp.status, out.resp.body) : null;
    manifest.refsLimit = { sent: SEEDREAM_MAX_REFS + 1, http: out.resp?.status ?? null, enforced: verdict,
      code: out.resp?.body?.error?.code ?? null, source, strength: refsEvidence(source, verdict).strength };
    save();
    console.log(`P (11 refs): HTTP ${out.resp?.status ?? 'error'}, limit enforced=${manifest.refsLimit.enforced} (ref source ${manifest.refsLimit.source}, evidence ${manifest.refsLimit.strength})`);
  } catch (e) { console.log(`P skipped: ${redact(String((e as Error).message))}`); }
  if (!done('D')) {
    try {
      const out = await run(dir, stepD(ref));
      push(out.entry);
      console.log(`D (10 refs): HTTP ${out.entry.http ?? 'error'}, ${out.entry.latencyMs} ms, dims ${JSON.stringify(out.entry.dimensions)}`);
    } catch (e) {
      console.log(`D skipped: ${redact(String((e as Error).message))} (an accepted probe uses the 4th slot)`);
    }
  }
  console.log(`done: manifest at ${manifestFile}; fixtures in spikes/byteplus/fixtures/; inspect each PNG for a watermark and set watermarkVisible`);
  const counts = ledger.counts();
  console.log(`ledger: ${counts.seedream} Seedream image(s) counted`);
  const keys = manifest.entries.map((e) => (e.usage ? Object.keys(e.usage as object).sort().join(',') : null));
  console.log(`usage keys per call: ${JSON.stringify(keys)} (${JSON.stringify(usageKeys({ usage: manifest.entries[0]?.usage }))})`);
}

const [cmd, ...flags] = process.argv.slice(2);
if (cmd !== 'matrix') { console.error('usage: node spikes/byteplus/seedream.ts matrix [--dry-run]'); process.exit(2); }
if (flags.includes('--dry-run')) dryRun();
else if (!env().apiKey) console.log(NOT_RUN_MSG);
else {
  try { await matrix(); } catch (e) { console.error(redact(String((e as Error).message ?? e))); process.exit(1); }
}
