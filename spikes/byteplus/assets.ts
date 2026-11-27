// S1.5 throwaway spike: BytePlus asset library with AK/SK (signed CreateAssetGroup / CreateAsset / GetAsset -> Active, asset:// in Seedance).
// Usage: node spikes/byteplus/assets.ts <test-access|register|use|trusted-output> [--dry-run]
// trusted-output (S1.6, G-4 option c): needs only the API key (no AK/SK): Seedance 480p/4 s with the S1.7 fox PNG as a base64 data URI reference_image.
// Without KINE_SPIKE_BYTEPLUS_ACCESS_KEY/_SECRET_KEY the live run prints NOT RUN and exits 0 (DL-26, Q-S-1, Q-S-5).
// Secrets only from env; signatures and Authorization headers are never printed (redactedHeaders).
//
// Signing procedure: OFFICIAL page https://docs.byteplus.com/en/docs/byteplus-platform/reference-how-to-calculate-a-signature
// (docs/research/2026-11-27/Q-S-5.md §2). Everything about the asset API itself (actions, fields, host, path, region, service,
// JSON body, ProjectName default) comes from the non-official byteplus-sa/ark-mcp repo and search summaries: UNVERIFIED.
import { createHash, createHmac } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  attempt, buildSeedanceCreate, buildSeedreamBody, classifySubmit, download, env, extractSeedreamImages, isHardPollError, isHttps,
  ledger, outDir, redact, rememberId, request, saveFixtureSafe, type Resp,
} from './lib.ts';

const TASK = 'S1.5';
const TASK_TRUSTED = 'S1.6';
export const NOT_RUN_AKSK = 'NOT RUN: AK/SK not set';
// UNVERIFIED (ark-mcp, Q-S-5)
export const ASSET_HOST = 'ark.ap-southeast-1.byteplusapi.com';
// UNVERIFIED (ark-mcp, Q-S-5)
export const ASSET_VERSION = '2024-01-01';
// UNVERIFIED (ark-mcp, Q-S-5)
export const ASSET_REGION = 'ap-southeast-1';
// UNVERIFIED (ark-mcp, Q-S-5)
export const ASSET_SERVICE = 'ark';
// UNVERIFIED (ark-mcp, Q-S-5): default project name; the real default is exactly what `register` must record.
export const DEFAULT_PROJECT = 'default';

// ---------- signer (pure; official procedure) ----------
export type SignInput = { method: string; path: string; query: Record<string, string>; headers: Record<string, string>; body: string };
export type SignOpts = { ak: string; sk: string; date: string; region: string; service: string };
const sha256hex = (s: string) => createHash('sha256').update(s).digest('hex');
const hmac = (key: string | Buffer, s: string) => createHmac('sha256', key).update(s).digest();
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function sign(req: SignInput, o: SignOpts) {
  const bodyHash = sha256hex(req.body);
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers)) lower[k.toLowerCase()] = String(v).trim();
  lower['x-content-sha256'] = bodyHash;
  lower['x-date'] = o.date;
  const names = Object.keys(lower).sort();
  const signedHeaders = names.join(';');
  const canonicalHeaders = names.map((n) => `${n}:${lower[n]}\n`).join('');
  const canonicalQuery = Object.keys(req.query).sort().map((k) => `${enc(k)}=${enc(req.query[k])}`).join('&');
  const canonicalRequest = [req.method.toUpperCase(), req.path || '/', canonicalQuery, canonicalHeaders, signedHeaders, bodyHash].join('\n');
  const day = o.date.slice(0, 8);
  const credentialScope = `${day}/${o.region}/${o.service}/request`;
  const stringToSign = ['HMAC-SHA256', o.date, credentialScope, sha256hex(canonicalRequest)].join('\n');
  const kSigning = hmac(hmac(hmac(hmac(o.sk, day), o.region), o.service), 'request');
  const signature = hmac(kSigning, stringToSign).toString('hex');
  const headers: Record<string, string> = {
    'Content-Type': lower['content-type'] ?? 'application/json',
    Host: lower.host,
    'X-Content-Sha256': bodyHash,
    'X-Date': o.date,
    Authorization: `HMAC-SHA256 Credential=${o.ak}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
  return { canonicalRequest, stringToSign, signature, signedHeaders, credentialScope, bodySha256: bodyHash, headers };
}
export const utcDate = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
export function redactedHeaders(h: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) out[k] = /^(authorization|proxy-authorization|x-security-token)$|signature/i.test(k) ? '<REDACTED>' : v;
  return out;
}

// ---------- request builders (pure) ----------
export type AssetAction = 'CreateAssetGroup' | 'CreateAsset' | 'GetAsset' | 'ListAssetGroups';
// Field sets UNVERIFIED (ark-mcp, Q-S-5): required subsets are not stated anywhere readable.
export function buildAssetRequest(action: AssetAction, p: { Name?: string; GroupId?: string; URL?: string; Id?: string }, project = DEFAULT_PROJECT) {
  let payload: Record<string, unknown>;
  switch (action) {
    case 'CreateAssetGroup': payload = { Name: p.Name, GroupType: 'AIGC', ProjectName: project }; break; // UNVERIFIED (ark-mcp, Q-S-5)
    case 'CreateAsset': payload = { GroupId: p.GroupId, URL: p.URL, AssetType: 'Image', Name: p.Name, ProjectName: project }; break; // UNVERIFIED (ark-mcp, Q-S-5)
    case 'GetAsset': payload = { Id: p.Id, ProjectName: project }; break; // UNVERIFIED (ark-mcp, Q-S-5)
    case 'ListAssetGroups': payload = { Filter: { GroupType: 'AIGC' }, ProjectName: project }; break; // UNVERIFIED (ark-mcp, Q-S-5): Filter required else MissingParameter.Filter
  }
  return { method: 'POST', path: '/', query: { Action: action, Version: ASSET_VERSION }, body: JSON.stringify(payload) };
}
export function classifyAssetStatus(status: unknown): 'active' | 'failed' | 'pending' {
  if (status === 'Active') return 'active'; // UNVERIFIED (search summary of official guide, Q-S-5)
  if (status === 'Failed') return 'failed';
  return 'pending';
}
// Best-effort: first {code,message} under any key named Error/error (any depth). Shape itself is UNVERIFIED; the raw redacted body is recorded too.
export function findErrorFields(body: unknown): { code: unknown; message: unknown } | null {
  if (!body || typeof body !== 'object') return null;
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (/^error$/i.test(k) && v && typeof v === 'object') {
      const e = v as Record<string, unknown>;
      return { code: e.Code ?? e.code ?? null, message: e.Message ?? e.message ?? null };
    }
    const nested = findErrorFields(v);
    if (nested) return nested;
  }
  return null;
}
// Seedance ref: asset://<id> in image_url.url, role reference_image (Q-S-4; official summary in Q-S-5 §5). Prompt refers to "Image 1" by position.
export function buildSeedanceAssetUse(assetId: string) {
  return buildSeedanceCreate({
    prompt: 'The character from Image 1 walks slowly through a sunlit forest clearing, gentle camera push-in, no other people',
    resolution: '480p', duration: 4, images: [{ url: `asset://${assetId}`, role: 'reference_image' }],
  });
}

// S1.6 (G-4 option c, 05-provider-layer.md:336): "trusted output" = an unedited Seedream 5.x output of the same account, sent to Seedance as a
// base64 data URI instead of a registered asset. Official claim (search summary, not exercised): accepted within 30 days
// (https://docs.byteplus.com/en/docs/modelark/seedance-portrait-asset-guide). Probe: does Seedance 480p / 4 s accept it with role reference_image?
export function buildTrustedOutputBody(dataUri: string) {
  if (!dataUri.startsWith('data:image/')) throw new Error('trusted-output reference must be a base64 data URI (data:image/<format>;base64,...)');
  return buildSeedanceCreate({
    prompt: 'The cartoon fox from Image 1 walks slowly through a sunlit forest clearing, gentle camera push-in, no other people',
    resolution: '480p', duration: 4, images: [{ url: dataUri, role: 'reference_image' }],
  });
}
// accepted = 2xx with a task id; real_person_detected = 400 Input*SensitiveContentDetected.PrivacyInformation (05-provider-layer.md:88);
// rejected_other = any other 4xx; inconclusive = 5xx / no id / network (may have billed, ledger counts it as unknown).
export function classifyTrustedOutput(httpStatus: number, body: any): 'accepted' | 'real_person_detected' | 'rejected_other' | 'inconclusive' { // spike: untyped provider JSON
  if (httpStatus >= 200 && httpStatus < 300) return typeof body?.id === 'string' ? 'accepted' : 'inconclusive';
  if (httpStatus >= 400 && httpStatus < 500) {
    const code = body?.error?.code;
    return typeof code === 'string' && /^Input.*SensitiveContentDetected\.PrivacyInformation$/.test(code) ? 'real_person_detected' : 'rejected_other';
  }
  return 'inconclusive';
}
// Q-S-15: a re-run of `register` reuses the saved group (same project) instead of creating a new one.
export function reusableGroupId(st: { groupId?: string; project?: string }, project: string): string | null {
  return st.groupId && st.project === project ? st.groupId : null;
}

// ---------- signed HTTP ----------
const resultOf = (b: any) => b?.Result ?? null; // spike: untyped provider JSON; Result envelope UNVERIFIED (ark-mcp, Q-S-5)
async function assetCall(action: AssetAction, p: Parameters<typeof buildAssetRequest>[1], project = DEFAULT_PROJECT, timeoutMs = 60_000): Promise<Resp> {
  const { accessKey, secretKey } = env();
  if (!accessKey || !secretKey) throw new Error(NOT_RUN_AKSK);
  const r = buildAssetRequest(action, p, project);
  const s = sign({ ...r, headers: { 'Content-Type': 'application/json', Host: ASSET_HOST } },
    { ak: accessKey, sk: secretKey, date: utcDate(), region: ASSET_REGION, service: ASSET_SERVICE });
  const qs = Object.entries(r.query).map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
  const res = await fetch(`https://${ASSET_HOST}${r.path}?${qs}`, { method: r.method, headers: s.headers, body: r.body, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let body: any = text; // spike: untyped provider JSON
  try { body = text ? JSON.parse(text) : null; } catch { /* keep raw text */ }
  const headers: Record<string, string> = {};
  for (const h of ['content-type', 'x-request-id', 'x-tt-logid', 'date']) { const v = res.headers.get(h); if (v) headers[h] = v; }
  return { status: res.status, body, headers };
}
const summary = (action: string, r: Resp, extra: Record<string, unknown> = {}) => ({ action, http: r.status, error: findErrorFields(r.body), body: r.body, headers: r.headers, ...extra });

// ---------- state / output ----------
type State = { groupId?: string; assetId?: string; assetStatus?: string; project?: string; timings?: Record<string, number>; seedanceTaskId?: string };
const dir = () => join(outDir(), TASK);
const stateFile = () => join(dir(), 'state.json');
const loadState = (): State => (existsSync(stateFile()) ? JSON.parse(readFileSync(stateFile(), 'utf8')) : {});
const saveState = (s: State) => { mkdirSync(dir(), { recursive: true }); writeFileSync(stateFile(), JSON.stringify(s, null, 2) + '\n'); };
const show = (v: unknown) => console.log(JSON.stringify(redact(v), null, 2));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- dry run ----------
function dryRun(cmd: string) {
  console.log(`# --dry-run ${cmd} (no network, no spend; fake AK/SK, fixed date; signature and Authorization are <REDACTED>)`);
  const fake = { ak: 'AKDRYRUN000000000000', sk: 'SKDRYRUN000000000000000000000000000', date: '20261127T000000Z', region: ASSET_REGION, service: ASSET_SERVICE };
  const view = (action: AssetAction, p: Parameters<typeof buildAssetRequest>[1]) => {
    const r = buildAssetRequest(action, p);
    const s = sign({ ...r, headers: { 'Content-Type': 'application/json', Host: ASSET_HOST } }, fake);
    const short = (t: string) => t.split(s.bodySha256).join(`${s.bodySha256.slice(0, 12)}...`); // not secret; shortened so redact() keeps it readable
    return {
      request: `POST /?Action=${action}&Version=${ASSET_VERSION} (host ${ASSET_HOST})`, body: JSON.parse(r.body),
      signing: { signedHeaders: s.signedHeaders, credentialScope: s.credentialScope, bodySha256: short(s.bodySha256), canonicalRequest: short(s.canonicalRequest), signature: '<REDACTED>' },
      headers: Object.fromEntries(Object.entries(redactedHeaders(s.headers)).map(([k, v]) => [k, short(v)])),
    };
  };
  const unverified = 'every asset-API value here (actions, fields, host, path, region, service, JSON body, ProjectName default) is UNVERIFIED (ark-mcp, Q-S-5); only the signing procedure is official';
  if (cmd === 'test-access') show({ note: unverified, call: view('ListAssetGroups', {}), record: 'HTTP status, error code/message (missing Advanced Creation Rights shape), response envelope' });
  else if (cmd === 'register') {
    show({
      note: unverified,
      step1: view('CreateAssetGroup', { Name: 'kine-spike-S1.5' }),
      step2_seedream: { ledger: { task: TASK, kind: 'seedream', allocation: 1 }, request: 'POST /images/generations', body: buildSeedreamBody({ prompt: 'fox turnaround sheet', size: '1K', responseFormat: 'url' }) },
      step3: view('CreateAsset', { GroupId: '<GROUP_ID>', URL: 'https://<FRESH_SEEDREAM_URL>', Name: 'kine-spike-sheet' }),
      step4_poll: { ...view('GetAsset', { Id: '<ASSET_ID>' }), everyMs: 5000, giveUpAfterMin: 10, stopOn: ['Active', 'Failed'] },
      record: ['HTTP + error shape per call', 'Active latency', 'ProjectName behaviour (default accepted? GetAsset with another ProjectName)'],
    });
  } else if (cmd === 'trusted-output') {
    show({
      note: 'G-4 option (c); API key only (no AK/SK). Live: reads $KINE_SPIKE_OUT/byteplus/S1.7/A-1K.png (S1.7 output A) and sends it as a data URI.',
      ledger: { task: TASK_TRUSTED, kind: 'seedance', allocation: 1 }, request: 'POST /contents/generations/tasks',
      body: buildTrustedOutputBody('data:image/png;base64,<S1.7_A-1K_PNG_BASE64>'),
      record: ['accepted or rejected (HTTP, code)', 'real_person_detected = 400 Input*SensitiveContentDetected.PrivacyInformation', 'output on success'],
    });
  } else if (cmd === 'use') {
    show({ ledger: { task: TASK, kind: 'seedance', allocation: 1 }, request: 'POST /contents/generations/tasks', body: buildSeedanceAssetUse('<ASSET_ID>'), record: ['accepted or rejected (HTTP, code)', 'output on success'] });
  }
}

// ---------- live ----------
async function testAccess() {
  const r = await assetCall('ListAssetGroups', {});
  const s = summary('ListAssetGroups', r);
  show(s);
  saveFixtureSafe('assets-test-access.json', s);
  console.log(r.status >= 200 && r.status < 300 ? 'test-access: signed call accepted' : `test-access: HTTP ${r.status} (record the error shape; missing Advanced Creation Rights ends the spike here)`);
}

async function register() {
  const st = loadState();
  let gid = reusableGroupId(st, DEFAULT_PROJECT); // Q-S-15: reuse the saved group on re-runs
  if (gid) console.log('register: reusing saved asset group');
  else {
    const g = await assetCall('CreateAssetGroup', { Name: 'kine-spike-S1.5' });
    saveFixtureSafe('assets-create-group.json', summary('CreateAssetGroup', g), { hashKeys: ['Id', 'GroupId'] });
    const created = resultOf(g.body)?.Id;
    if (g.status < 200 || g.status >= 300 || typeof created !== 'string') { show(summary('CreateAssetGroup', g)); console.log('stopped: CreateAssetGroup failed (error shape recorded)'); return; }
    gid = created; rememberId(gid); st.groupId = gid; st.project = DEFAULT_PROJECT; saveState(st);
  }

  // fresh Seedream sheet only after the group exists, so a rights failure above costs nothing
  const body = buildSeedreamBody({ prompt: 'Original 3D cartoon fox character turnaround sheet, front, side and back views, flat neutral background', size: '1K', responseFormat: 'url' });
  const id = ledger.allocate({ task: TASK, kind: 'seedream', purpose: 'fresh sheet for CreateAsset', params: { size: '1K' } });
  const sent = await attempt(() => request('POST', '/images/generations', body, 180_000));
  if (!sent.ok) { ledger.record(id, { status: 'unknown' }); console.log(`stopped: Seedream request error (counted as unknown): ${sent.error}`); return; }
  const imgs = extractSeedreamImages(sent.value.body);
  ledger.record(id, { status: classifySubmit(sent.value.status, imgs.some((i) => i.hasUrl)) });
  const url = sent.value.body?.data?.[0]?.url;
  if (!isHttps(url)) { console.log(`stopped: no https URL from Seedream (HTTP ${sent.value.status})`); return; }

  const a = await assetCall('CreateAsset', { GroupId: gid, URL: url, Name: 'kine-spike-sheet' });
  saveFixtureSafe('assets-create-asset.json', summary('CreateAsset', a), { hashKeys: ['Id', 'GroupId'] });
  const aid = resultOf(a.body)?.Id;
  if (a.status < 200 || a.status >= 300 || typeof aid !== 'string') { show(summary('CreateAsset', a)); console.log('stopped: CreateAsset failed (error shape recorded)'); return; }
  rememberId(aid); st.assetId = aid; saveState(st);

  const t0 = Date.now(); let hard = 0; let last: Resp | null = null;
  while (Date.now() - t0 < 10 * 60_000) {
    const polled = await attempt(() => assetCall('GetAsset', { Id: aid }));
    if (polled.ok) {
      last = polled.value;
      if (isHardPollError(last.status) && ++hard >= 5) break;
      const status = resultOf(last.body)?.Status;
      st.assetStatus = status; saveState(st);
      const c = classifyAssetStatus(status);
      if (c !== 'pending') break;
    }
    await sleep(5_000);
  }
  st.timings = { activeOrFailedMs: Date.now() - t0 }; saveState(st);
  if (last) saveFixtureSafe('assets-get-asset.json', summary('GetAsset', last, { elapsedMs: Date.now() - t0 }), { hashKeys: ['Id', 'GroupId'] });
  // ProjectName behaviour: GetAsset with a different ProjectName (free, no spend)
  const other = await attempt(() => assetCall('GetAsset', { Id: aid }, 'kine-spike-nonexistent-project'));
  if (other.ok) saveFixtureSafe('assets-get-asset-other-project.json', summary('GetAsset', other.value), { hashKeys: ['Id', 'GroupId'] });
  console.log(`register: final status ${st.assetStatus ?? 'unknown'} after ${Date.now() - t0} ms`);
}

async function use() {
  const st = loadState();
  if (!st.assetId) { console.log('stopped: no registered asset; run `register` first'); return; }
  if (st.assetStatus !== 'Active') { console.log(`stopped: asset status is ${st.assetStatus ?? 'unknown'}, not Active`); return; }
  const body = buildSeedanceAssetUse(st.assetId);
  const id = ledger.allocate({ task: TASK, kind: 'seedance', purpose: 'asset:// reference_image acceptance', params: { resolution: '480p', duration: 4 } });
  const sent = await attempt(() => request('POST', '/contents/generations/tasks', body));
  if (!sent.ok) { ledger.record(id, { status: 'unknown' }); console.log(`stopped: request error (counted as unknown): ${sent.error}`); return; }
  const r = sent.value;
  const tid = r.body?.id;
  ledger.record(id, { status: classifySubmit(r.status, typeof tid === 'string'), ...(typeof tid === 'string' ? { providerId: tid } : {}) });
  saveFixtureSafe('assets-use-submit.json', { http: r.status, error: r.body?.error ?? null, body: r.body, headers: r.headers });
  if (typeof tid !== 'string') { console.log(`asset:// REJECTED or unknown: HTTP ${r.status}, code ${r.body?.error?.code ?? 'n/a'}`); return; }
  rememberId(tid); st.seedanceTaskId = tid; saveState(st);
  console.log('asset:// accepted at submit; polling');
  const t0 = Date.now(); let hard = 0; let final: Resp | null = null;
  while (Date.now() - t0 < 30 * 60_000) {
    await sleep(10_000);
    const p = await attempt(() => request('GET', `/contents/generations/tasks/${tid}`));
    if (!p.ok) continue;
    if (isHardPollError(p.value.status) && ++hard >= 5) break;
    if (['succeeded', 'failed', 'cancelled', 'expired'].includes(p.value.body?.status)) { final = p.value; break; }
  }
  if (final) {
    saveFixtureSafe('assets-use-final.json', { http: final.status, body: final.body });
    const v = final.body?.content?.video_url;
    if (final.body?.status === 'succeeded' && isHttps(v)) await attempt(() => download(v, join(dir(), 'use.mp4')));
    console.log(`task ${final.body?.status}`);
  } else console.log('stopped: no terminal status in time');
}

async function trustedOutput() {
  const png = join(outDir(), 'S1.7', 'A-1K.png');
  if (!existsSync(png)) { console.log(`stopped: ${png} missing; run \`node spikes/byteplus/seedream.ts matrix\` (S1.7 output A) first`); return; }
  const body = buildTrustedOutputBody(`data:image/png;base64,${readFileSync(png).toString('base64')}`);
  const id = ledger.allocate({ task: TASK_TRUSTED, kind: 'seedance', purpose: 'trusted-output data-URI reference_image acceptance', params: { resolution: '480p', duration: 4 } });
  const sent = await attempt(() => request('POST', '/contents/generations/tasks', body));
  if (!sent.ok) { ledger.record(id, { status: 'unknown' }); console.log(`stopped: request error (counted as unknown): ${sent.error}`); return; }
  const r = sent.value;
  const tid = r.body?.id;
  ledger.record(id, { status: classifySubmit(r.status, typeof tid === 'string'), ...(typeof tid === 'string' ? { providerId: tid } : {}) });
  const verdict = classifyTrustedOutput(r.status, r.body);
  saveFixtureSafe('trusted-output-submit.json', { http: r.status, verdict, error: r.body?.error ?? null, body: r.body, headers: r.headers });
  console.log(`trusted-output: ${verdict} (HTTP ${r.status}, code ${r.body?.error?.code ?? 'n/a'})`);
  if (verdict !== 'accepted') return;
  rememberId(tid);
  const t0 = Date.now(); let hard = 0; let final: Resp | null = null;
  while (Date.now() - t0 < 30 * 60_000) {
    await sleep(10_000);
    const p = await attempt(() => request('GET', `/contents/generations/tasks/${tid}`));
    if (!p.ok) continue;
    if (isHardPollError(p.value.status) && ++hard >= 5) break;
    if (['succeeded', 'failed', 'cancelled', 'expired'].includes(p.value.body?.status)) { final = p.value; break; }
  }
  if (final) {
    saveFixtureSafe('trusted-output-final.json', { http: final.status, body: final.body });
    console.log(`task ${final.body?.status}${final.body?.error?.code ? ` (${final.body.error.code})` : ''}`);
    const v = final.body?.content?.video_url;
    if (final.body?.status === 'succeeded' && isHttps(v)) {
      mkdirSync(join(outDir(), TASK_TRUSTED), { recursive: true });
      await attempt(() => download(v, join(outDir(), TASK_TRUSTED, 'trusted-output.mp4')));
    }
  } else console.log('stopped: no terminal status in time');
}

async function main() {
  const [cmd, ...flags] = process.argv.slice(2);
  if (!['test-access', 'register', 'use', 'trusted-output'].includes(cmd ?? '')) {
    console.error('usage: node spikes/byteplus/assets.ts <test-access|register|use|trusted-output> [--dry-run]');
    process.exit(2);
  }
  if (flags.includes('--dry-run')) dryRun(cmd);
  else {
    const e = env();
    if (cmd === 'trusted-output') { // API key only, no AK/SK
      if (!e.apiKey) console.log('NOT RUN: KINE_SPIKE_BYTEPLUS_API_KEY unset');
      else { try { await trustedOutput(); } catch (err) { console.error(redact(String((err as Error).message ?? err))); process.exit(1); } }
    } else if (!e.accessKey || !e.secretKey) console.log(NOT_RUN_AKSK);
    else if (cmd !== 'test-access' && !e.apiKey) console.log('NOT RUN: KINE_SPIKE_BYTEPLUS_API_KEY unset');
    else {
      try { await ({ 'test-access': testAccess, register, use } as Record<string, () => Promise<void>>)[cmd](); }
      catch (err) { console.error(redact(String((err as Error).message ?? err))); process.exit(1); }
    }
  }
}
if (import.meta.main) await main();
