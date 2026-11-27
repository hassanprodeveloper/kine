// Throwaway spike code (slice S, track S1). Never imported by app code.
// Runs with plain `node` (type stripping): erasable TypeScript only.
// Sources: docs/plans/slice-S.md "Shared exact values" + "S1 spend budget",
// docs/research/2026-11-27/Q-S-4.md. Keys come only from env and are never printed.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const BASE_URL = 'https://ark.ap-southeast.bytepluses.com/api/v3';
export const SEEDANCE_MODEL = 'dreamina-seedance-2-5-260628';
export const SEEDREAM_MODEL = 'dola-seedream-5-5-261028';
export const NOT_RUN_MSG = 'NOT RUN: KINE_SPIKE_BYTEPLUS_API_KEY unset';

// ---------- env ----------
export function env() {
  return {
    apiKey: process.env.KINE_SPIKE_BYTEPLUS_API_KEY,
    accessKey: process.env.KINE_SPIKE_BYTEPLUS_ACCESS_KEY,
    secretKey: process.env.KINE_SPIKE_BYTEPLUS_SECRET_KEY,
  };
}
function secretValues(): string[] {
  const e = env();
  return [e.apiKey, e.accessKey, e.secretKey].filter((v): v is string => typeof v === 'string' && v.length >= 6);
}

// ---------- paths ----------
export function outDir(): string {
  const root = process.env.KINE_SPIKE_OUT;
  if (root) return join(resolve(root), 'byteplus');
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: dirname(fileURLToPath(import.meta.url)), encoding: 'utf8',
  }).trim();
  return join(dirname(common), '.spike-out', 'byteplus');
}

// ---------- redaction ----------
const sha12 = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 12);
const knownIds = new Set<string>();
export function rememberId(id: unknown): void {
  if (typeof id === 'string' && id.length > 0) knownIds.add(id);
}
const TASK_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'cancelled', 'expired'];
const ID_KEYS = new Set(['task_id', 'draft_task_id', 'task_ids', 'filter.task_ids', 'providerId', 'asset_id']);
const SECRET_HEADER = /^(authorization|proxy-authorization|x-api-key|.*signature.*)$/i;

function redactString(s: string): string {
  let out = s;
  for (const sec of secretValues()) out = out.split(sec).join('<SECRET>');
  for (const id of knownIds) out = out.split(id).join(`<ID:sha256:${sha12(id)}>`);
  out = out.replace(/Bearer\s+[^\s"',]+/g, '<REDACTED>');
  out = out.replace(/data:[a-z]+\/[\w.+-]+;base64,[A-Za-z0-9+/=_-]+/g, (m) => `<B64:sha256:${sha12(m)}>`);
  out = out.replace(/https?:\/\/[^\s"'<>]+/g, '<URL>');
  out = out.replace(/asset:\/\/([A-Za-z0-9_.-]+)/g, (_m, id) => `asset://<ID:sha256:${sha12(id)}>`);
  out = out.replace(/[A-Za-z0-9+/_-]{64,}={0,2}/g, (m) => `<B64:sha256:${sha12(m)}>`);
  out = out.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<EMAIL>');
  return out;
}
const hashId = (v: string) => (v.startsWith('<ID:') ? v : `<ID:sha256:${sha12(v)}>`);

export function redact(value: unknown, opts: { hashKeys?: string[] } = {}, key?: string): unknown {
  const hashKeys = new Set(opts.hashKeys ?? []);
  if (typeof value === 'string') {
    if (key && (ID_KEYS.has(key) || hashKeys.has(key))) return hashId(value);
    return redactString(value);
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, opts, key));
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const isTask = typeof obj.status === 'string' && TASK_STATUSES.includes(obj.status);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SECRET_HEADER.test(k)) out[k] = '<REDACTED>';
      else if (k === 'id' && typeof v === 'string' && (isTask || key === 'draft_task')) out[k] = hashId(v);
      else out[k] = redact(v, opts, k);
    }
    return out;
  }
  return value;
}

// ---------- fixture hygiene ----------
export function findProblems(text: string): string[] {
  const p: string[] = [];
  for (const sec of secretValues()) if (text.includes(sec)) p.push('env secret value present');
  if (/Bearer\s/.test(text)) p.push('"Bearer " present');
  if (/data:[a-z]+\/[\w.+-]+;base64,/.test(text)) p.push('data: URI present');
  if (/https?:\/\//.test(text)) p.push('http(s) URL present');
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text)) p.push('e-mail address present');
  return p;
}
export function assertClean(text: string, label = 'text'): void {
  const p = findProblems(text);
  if (p.length) throw new Error(`${label} is not clean: ${p.join('; ')}`);
}
export function scanDir(dir: string): { files: number; problems: string[] } {
  const res = { files: 0, problems: [] as string[] };
  if (!existsSync(dir)) return res;
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const f = join(d, name);
      if (statSync(f).isDirectory()) walk(f);
      else {
        res.files++;
        for (const pr of findProblems(readFileSync(f, 'utf8'))) res.problems.push(`${f}: ${pr}`);
      }
    }
  };
  walk(dir);
  return res;
}
export const fixturesDir = () => join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

export function saveFixture(name: string, data: unknown, opts: { dir?: string; hashKeys?: string[] } = {}): string {
  const dir = opts.dir ?? fixturesDir();
  mkdirSync(dir, { recursive: true });
  const text = JSON.stringify({ recordedAt: new Date().toISOString(), data: redact(data, { hashKeys: opts.hashKeys }) }, null, 2) + '\n';
  assertClean(text, `fixture ${name}`);
  const file = join(dir, name);
  writeFileSync(file, text);
  return file;
}

// ---------- request builders (pure) ----------
export type ImageRef = { url: string; role: 'first_frame' | 'last_frame' | 'reference_image' };
export type SeedanceOpts = {
  prompt: string; resolution: '480p' | '720p' | '1080p' | '4k'; model?: string; duration?: number; ratio?: string;
  generateAudio?: boolean; draft?: boolean; seed?: number; images?: ImageRef[]; executionExpiresAfter?: number;
  outputFormat?: 'mp4' | 'mov';
};
// Defaults = S1 spend budget row (plan): duration 4, 16:9, no audio, no watermark, explicit return_last_frame (API default is false).
export function buildSeedanceCreate(o: SeedanceOpts) {
  const content: Record<string, unknown>[] = [{ type: 'text', text: o.prompt }];
  for (const im of o.images ?? []) content.push({ type: 'image_url', image_url: { url: im.url }, role: im.role });
  const body: Record<string, unknown> = {
    model: o.model ?? SEEDANCE_MODEL,
    content,
    resolution: o.resolution,
    ratio: o.ratio ?? '16:9',
    duration: o.duration ?? 4,
    generate_audio: o.generateAudio ?? false,
    return_last_frame: true,
    watermark: false,
    execution_expires_after: o.executionExpiresAfter ?? 3600,
  };
  if (o.draft) body.draft = true;
  if (o.seed !== undefined) body.seed = o.seed;
  if (o.outputFormat) body.output_format = o.outputFormat;
  return body as { model: string; content: Record<string, unknown>[]; resolution: string; ratio: string; duration: number; generate_audio: boolean;
    return_last_frame: boolean; watermark: boolean; execution_expires_after: number; draft?: boolean; seed?: number };
}
// Finalize: no prompt, refs, duration, ratio, seed, generate_audio (05-provider-layer.md:371; Q-S-4 §2).
export function buildFinalize(draftId: string, resolution: '1080p' | '4k') {
  if (resolution !== '1080p' && resolution !== '4k') throw new Error('finalize resolution must be 1080p or 4k');
  return { model: SEEDANCE_MODEL, content: [{ type: 'draft_task', draft_task: { id: draftId } }], resolution };
}
// Fields the finalize request must NOT resend (docs: "An error occurs even if their values match"; Q-S-4 §2; 05-provider-layer.md:371).
export const FINALIZE_RESEND_LIST = ['prompt', 'content.text', 'image_url', 'video_url', 'audio_url', 'duration', 'ratio', 'seed', 'generate_audio', 'omni_reference_task_type'] as const;
// Q-S-r7: valid finalize body plus `seed` (42, Q-S-r8) - the probe expected to be rejected (InvalidParameter.* per 05-provider-layer.md:90).
export function buildSeedResendProbe(draftId: string, seed = 42) {
  return { ...buildFinalize(draftId, '1080p'), seed };
}
// Every key (any depth) whose name mentions draft or expir*, with its value; used to record draft/expiry fields of GET responses.
export function pickDraftFields(body: unknown, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return out;
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (/draft|expir/i.test(k)) out[path] = v;
    else if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, pickDraftFields(v, path));
  }
  return out;
}
// Docs-only (Q-S-4 §2, not exercised): drafts created at/after 2026-10-28 10:00 UTC+8 (= 02:00 UTC) are valid 14 d, earlier 7 d.
export function draftValidityDays(createdAtUnixSec: number): 7 | 14 {
  return createdAtUnixSec >= Date.UTC(2026, 9, 28, 2, 0, 0) / 1000 ? 14 : 7;
}
// Ledger status for a POST that may have created a billed task. Only a definitive 4xx is "rejected" (not counted);
// 2xx without an id, 3xx, 5xx and anything else may still have billed -> "unknown" (counted).
export function classifySubmit(httpStatus: number, hasId: boolean): 'submitted' | 'rejected' | 'unknown' {
  if (httpStatus >= 200 && httpStatus < 300 && hasId) return 'submitted';
  if (httpStatus >= 400 && httpStatus < 500) return 'rejected';
  return 'unknown';
}
export const HARD_POLL_STATUSES = [401, 403, 404];
export const MAX_HARD_POLL_ERRORS = 5;
export function isHardPollError(httpStatus: number): boolean { return HARD_POLL_STATUSES.includes(httpStatus); }

export type ListFilter = { taskIds?: string[]; model?: string; status?: string; pageNum?: number; pageSize?: number };
export function buildListQuery(f: ListFilter): string {
  const inRange = (n: number, what: string) => {
    if (!Number.isInteger(n) || n < 1 || n > 500) throw new Error(`${what} must be an integer in [1,500]`);
    return n;
  };
  const q: string[] = [];
  if (f.pageNum !== undefined) q.push(`page_num=${inRange(f.pageNum, 'page_num')}`);
  if (f.pageSize !== undefined) q.push(`page_size=${inRange(f.pageSize, 'page_size')}`);
  // order kept stable for goldens: filters first when paging is absent
  const filters: string[] = [];
  for (const id of f.taskIds ?? []) filters.push(`filter.task_ids=${encodeURIComponent(id)}`);
  if (f.model) filters.push(`filter.model=${encodeURIComponent(f.model)}`);
  if (f.status) filters.push(`filter.status=${encodeURIComponent(f.status)}`);
  const page = q.filter((x) => x.startsWith('page_num'));
  const size = q.filter((x) => x.startsWith('page_size'));
  return [...page, ...filters, ...size].join('&');
}
export type SeedreamOpts = {
  prompt: string; size: string; model?: string; image?: string | string[]; responseFormat?: 'url' | 'b64_json';
  outputFormat?: 'png' | 'jpeg'; background?: 'auto' | 'transparent' | 'opaque';
};
// Size is a tier OR WxH, never both (Q-S-4 §4). Tiers/pixel range below are the 5.5 row of that table.
export const SEEDREAM_TIERS = ['1K', '1.5K', '2K'];
export const SEEDREAM_MIN_PIXELS = 921_600;
export const SEEDREAM_MAX_PIXELS = 8_294_400;
export const SEEDREAM_MAX_REFS = 10; // 5.5 (5.0 lite: 14)
export function seedreamSize(o: { tier?: string; width?: number; height?: number }): string {
  const hasDims = o.width !== undefined || o.height !== undefined;
  if (o.tier !== undefined && hasDims) throw new Error('size: give either a tier or width x height, not both');
  if (o.tier !== undefined) return o.tier;
  if (!hasDims) throw new Error('size: give either a tier or width x height');
  if (o.width === undefined || o.height === undefined) throw new Error('size: width and height are both required');
  return `${o.width}x${o.height}`;
}
// null = not valid for 5.5 per the docs.
export function classifySeedreamSize(size: string): { kind: 'tier' } | { kind: 'pixels'; pixels: number } | null {
  if (SEEDREAM_TIERS.includes(size)) return { kind: 'tier' };
  const m = /^(\d+)x(\d+)$/.exec(size);
  if (!m) return null;
  const w = Number(m[1]); const h = Number(m[2]);
  const pixels = w * h;
  if (pixels < SEEDREAM_MIN_PIXELS || pixels > SEEDREAM_MAX_PIXELS) return null;
  const ratio = w / h;
  if (ratio < 1 / 16 || ratio > 16) return null;
  return { kind: 'pixels', pixels };
}
export function buildSeedreamBody(o: SeedreamOpts) {
  if (!classifySeedreamSize(o.size)) throw new Error(`size "${o.size}" is not a documented 5.5 tier or WxH`);
  const body: Record<string, unknown> = { model: o.model ?? SEEDREAM_MODEL, prompt: o.prompt };
  if (o.image !== undefined) body.image = o.image; // the refs-limit probe deliberately sends 11
  body.size = o.size;
  body.response_format = o.responseFormat ?? 'url';
  body.watermark = false; // API default is true (Q-S-4 §4)
  body.output_format = o.outputFormat ?? 'png';
  if (o.background) body.background = o.background;
  return body as { model: string; prompt: string; image?: string | string[]; size: string; response_format: string;
    watermark: boolean; output_format: string; background?: string };
}
export function seedreamRefs(ref: string, n: number): string[] {
  if (!Number.isInteger(n) || n < 1) throw new Error('seedreamRefs: n must be a positive integer');
  return Array.from({ length: n }, () => ref);
}
// PNG header: 8-byte signature, then IHDR chunk (length 13) with width/height as big-endian uint32 at 16/20.
export function pngDimensions(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (sig.some((b, i) => buf[i] !== b)) return null;
  if (Buffer.from(buf.subarray(12, 16)).toString('ascii') !== 'IHDR') return null;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return { width: dv.getUint32(16), height: dv.getUint32(20) };
}
export type SeedreamImage = { hasUrl: boolean; hasB64: boolean; error: string | null };
export function extractSeedreamImages(body: any): SeedreamImage[] { // spike: untyped provider JSON
  const data = body?.data;
  if (!Array.isArray(data)) return [];
  return data.map((d: any) => ({
    hasUrl: typeof d?.url === 'string' && d.url.length > 0,
    hasB64: typeof d?.b64_json === 'string' && d.b64_json.length > 0,
    error: d?.error ? String(d.error.code ?? 'error') : null,
  }));
}
// Refs-limit probe (11 refs): true = rejected with InvalidParameter* (limit enforced), false = accepted (not enforced),
// null = inconclusive (auth, rate limit, 5xx, other 4xx code, empty body).
export function classifyRefsProbe(httpStatus: number, body: any): boolean | null { // spike: untyped provider JSON
  if (httpStatus >= 200 && httpStatus < 300) return extractSeedreamImages(body).some((i) => i.hasUrl || i.hasB64) ? false : null;
  if (httpStatus >= 400 && httpStatus < 500) {
    const code = body?.error?.code ?? body?.code;
    return typeof code === 'string' && code.startsWith('InvalidParameter') ? true : null;
  }
  return null;
}
// Carried from S1.7 review: the refs probe may send A's URL (normal evidence) or A's PNG as a data URI (a much larger request;
// a rejection could come from size rather than from the 10-ref limit), so a data-URI probe is recorded as weaker evidence.
export type RefsSource = 'url' | 'data-uri';
export const refsSource = (ref: string): RefsSource => (ref.startsWith('data:') ? 'data-uri' : 'url');
export function refsEvidence(source: RefsSource, verdict: boolean | null): { verdict: boolean | null; strength: 'normal' | 'weaker' | 'none' } {
  if (verdict === null) return { verdict, strength: 'none' };
  return { verdict, strength: source === 'url' ? 'normal' : 'weaker' };
}
export function usageKeys(body: any): string[] | null { // spike: untyped provider JSON
  const u = body?.usage;
  return u && typeof u === 'object' ? Object.keys(u).sort() : null;
}

// ---------- spend ledger ----------
type Kind = 'seedance' | 'seedream';
export type Entry = { id: number; task: string; kind: Kind; purpose: string; params: unknown; status: string; submittedAt: string; providerId?: string };
// Per-task allocation = plan "S1 spend budget" table; reserve (1 Seedance, 5 Seedream) is released only via KINE_SPIKE_RESERVE.
const ALLOC: Record<string, Record<Kind, number>> = {
  'S1.1': { seedance: 2, seedream: 0 }, 'S1.2': { seedance: 2, seedream: 0 }, 'S1.3': { seedance: 1, seedream: 0 },
  'S1.4': { seedance: 2, seedream: 0 }, 'S1.7': { seedance: 0, seedream: 4 }, 'S1.5': { seedance: 1, seedream: 1 },
  'S1.6': { seedance: 1, seedream: 0 },
};
const CAP: Record<Kind, number> = { seedance: 10, seedream: 10 };

export function createLedger(file: () => string = () => join(outDir(), 'spend-ledger.json')) {
  const load = (): { entries: Entry[] } => (existsSync(file()) ? JSON.parse(readFileSync(file(), 'utf8')) : { entries: [] });
  const save = (l: { entries: Entry[] }) => {
    mkdirSync(dirname(file()), { recursive: true });
    writeFileSync(file(), JSON.stringify(l, null, 2) + '\n');
  };
  const counted = (l: { entries: Entry[] }, f: (e: Entry) => boolean) => l.entries.filter((e) => e.status !== 'rejected' && f(e)).length;
  return {
    // Persist BEFORE the submit. Throws when the task allocation or the track cap would be exceeded.
    allocate(a: { task: string; kind: Kind; purpose: string; params: unknown }): number {
      const l = load();
      const reserve = Number.parseInt(process.env.KINE_SPIKE_RESERVE ?? '0', 10) || 0;
      const alloc = (ALLOC[a.task]?.[a.kind] ?? 0) + reserve;
      if (counted(l, (e) => e.task === a.task && e.kind === a.kind) >= alloc)
        throw new Error(`spend ledger: ${a.task} ${a.kind} allocation (${alloc}) exhausted`);
      if (counted(l, (e) => e.kind === a.kind) >= CAP[a.kind])
        throw new Error(`spend ledger: track cap (${CAP[a.kind]} ${a.kind}) reached`);
      const id = l.entries.length + 1;
      l.entries.push({ id, task: a.task, kind: a.kind, purpose: a.purpose, params: a.params, status: 'allocated', submittedAt: new Date().toISOString() });
      save(l);
      return id;
    },
    record(id: number, patch: { providerId?: string; status: string }): void {
      const l = load();
      const e = l.entries.find((x) => x.id === id);
      if (!e) throw new Error(`spend ledger: no entry ${id}`);
      Object.assign(e, patch);
      save(l);
    },
    // Read-only view (S1.3 evaluate-all): every entry, including rejected/unknown ones.
    entries(): Entry[] { return load().entries; },
    counts(): Record<Kind, number> {
      const l = load();
      return { seedance: counted(l, (e) => e.kind === 'seedance'), seedream: counted(l, (e) => e.kind === 'seedream') };
    },
  };
}
export const ledger = createLedger();

// ---------- HTTP ----------
// spike: untyped provider JSON, narrowed at use sites
export type Resp = { status: number; body: any; headers: Record<string, string> };
const KEEP_HEADERS = ['content-type', 'retry-after', 'x-request-id', 'x-tt-logid', 'date'];
export async function request(method: string, path: string, body?: unknown, timeoutMs = 60_000): Promise<Resp> {
  const { apiKey } = env();
  if (!apiKey) throw new Error(NOT_RUN_MSG);
  const res = await fetch(BASE_URL + path, {
    method,
    headers: { Authorization: `Bearer ${apiKey}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let parsed: any = text; // spike: untyped provider JSON
  try { parsed = text ? JSON.parse(text) : null; } catch { /* keep raw text */ }
  const headers: Record<string, string> = {};
  for (const h of KEEP_HEADERS) { const v = res.headers.get(h); if (v) headers[h] = v; }
  return { status: res.status, body: parsed, headers };
}

// ---------- download (once; 2.5 allows <=100 downloads per URL) ----------
export async function download(url: string, dest: string): Promise<{ bytes: number; sha256: string }> {
  if (!isHttps(url)) throw new Error('download refused: URL is not https');
  mkdirSync(dirname(dest), { recursive: true });
  const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok || !res.body) throw new Error(`download failed: HTTP ${res.status}`);
  const hash = createHash('sha256');
  let bytes = 0;
  const tap = new Transform({ transform(chunk, _e, cb) { hash.update(chunk); bytes += chunk.length; cb(null, chunk); } });
  await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), tap, createWriteStream(dest + '.part'));
  renameSync(dest + '.part', dest);
  return { bytes, sha256: hash.digest('hex') };
}

export function isHttps(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try { return new URL(url).protocol === 'https:'; } catch { return false; }
}

// Run fn; never throws. Used so one network error/timeout after a billed submit does not abort the poll loop.
export async function attempt<T>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try { return { ok: true, value: await fn() }; } catch (e) { return { ok: false, error: redactString(String((e as Error)?.message ?? e)) }; }
}

// Non-fatal fixture save: on failure (e.g. assertClean) warn and keep the raw result under $KINE_SPIKE_OUT/byteplus/raw/.
export function saveFixtureSafe(name: string, data: unknown, opts: { dir?: string; hashKeys?: string[]; rawDir?: string } = {}): string | null {
  try { return saveFixture(name, data, opts); } catch (e) {
    try {
      const raw = opts.rawDir ?? join(outDir(), 'raw');
      mkdirSync(raw, { recursive: true });
      writeFileSync(join(raw, name), JSON.stringify(data, null, 2) + '\n');
      console.error(`warning: fixture ${name} not saved (${redactString(String((e as Error).message))}); raw kept under ${raw}`);
    } catch { console.error(`warning: fixture ${name} not saved`); }
    return null;
  }
}
