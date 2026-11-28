// BytePlus ModelArk control-plane client: asset library only (05 §1 control-plane row, §8 "Identity registration").
// `POST https://ark.ap-southeast-1.byteplusapi.com/?Action=<X>&Version=2024-01-01`, AK/SK HMAC-SHA256 (signer.ts).
// Endpoint, method, region `ap-southeast-1`, service `ark`: production-observed (owner production integration, 2026-11-28, R-P4).
// Request-body fields and the error body shape stay UNVERIFIED (ark-mcp, Q-S-5; live check G2-C).
import type { Dispatcher } from 'undici';
import type { ErrorCode, KineError } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import type { SecretStore } from '../../host/ports';
import { createHttpClient, metaOf, redactSecrets, tagMeta, type HttpLogger } from '../http';
import { BYTEPLUS_PROVIDER } from './errors';
import { encodeQuery, formatXDate, signRequest } from './signer';

export const CONTROL_PLANE_BASE_URL = 'https://ark.ap-southeast-1.byteplusapi.com';
export const CONTROL_PLANE_VERSION = '2024-01-01';
export const CONTROL_PLANE_REGION = 'ap-southeast-1';
export const CONTROL_PLANE_SERVICE = 'ark';
/** `ProjectName` default is UNVERIFIED (05 §8 "Scope", Q-2-28); 2.11 passes the app setting. */
export const DEFAULT_ASSET_PROJECT = 'default';

export type ControlPlaneAction = 'ListAssetGroups' | 'CreateAssetGroup' | 'CreateAsset' | 'GetAsset' | 'ListAssets';

export interface ControlPlaneResponse {
  status: number;
  /** Parsed JSON body (envelope UNVERIFIED), `undefined` when empty or not JSON. */
  json: unknown;
}

export type AccessTestResult =
  | { status: 'valid' }
  /** 401/403 from the control plane: the pair is wrong or lacks Advanced Creation Rights (rights error code UNVERIFIED). */
  | { status: 'invalid'; code: 'auth_invalid' | 'permission_denied' }
  | { status: 'no_key' };

export interface ControlPlaneClient {
  /** Signed call. Non-2xx throws a KineErrorException (see `mapControlPlaneError`). */
  call(action: ControlPlaneAction, body: unknown, opts?: { signal?: AbortSignal; timeoutMs?: number }): Promise<ControlPlaneResponse>;
  /** `ListAssetGroups{Filter:{GroupType:'AIGC'}, ProjectName}` (05 P-8; "cheap test" UNVERIFIED). */
  testAccess(opts?: { projectName?: string }): Promise<AccessTestResult>;
}

export interface ControlPlaneClientOptions {
  secrets: SecretStore;
  /** Test builds only (`KINE_TEST_BYTEPLUS_CONTROL_URL`, Q-2-35); the module enforces that. */
  baseUrl?: string;
  dispatcher?: Dispatcher;
  log?: HttpLogger;
  now?: () => number;
}

/** First `{Code|code, Message|message}` under a key named Error/error, any depth (shape UNVERIFIED; spikes/byteplus/assets.ts findErrorFields). */
function findErrorFields(body: unknown): { code?: string; message?: string } {
  if (typeof body !== 'object' || body === null) return {};
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (/^error$/i.test(k) && typeof v === 'object' && v !== null) {
      const e = v as Record<string, unknown>;
      const code = e['Code'] ?? e['code'];
      const message = e['Message'] ?? e['message'];
      return {
        ...(typeof code === 'string' && code.length > 0 ? { code } : {}),
        ...(typeof message === 'string' ? { message } : {}),
      };
    }
    const nested = findErrorFields(v);
    if (nested.code !== undefined || nested.message !== undefined) return nested;
  }
  return {};
}

/** 401 -> auth_invalid, 403 -> permission_denied, anything else -> provider_error; provider code and message are kept. */
export function mapControlPlaneError(status: number, body: unknown, at: number, secrets: readonly string[]): KineError {
  const raw = findErrorFields(body);
  const code = raw.code === undefined ? undefined : redactSecrets(raw.code, secrets);
  const providerMessage = raw.message === undefined ? undefined : redactSecrets(raw.message, secrets);
  const kineCode: ErrorCode = status === 401 ? 'auth_invalid' : status === 403 ? 'permission_denied' : 'provider_error';
  const message =
    providerMessage !== undefined && providerMessage.length > 0 ? providerMessage : `BytePlus asset library request failed (HTTP ${status})`;
  return kineError(kineCode, message, {
    retryable: kineCode === 'provider_error',
    provider: BYTEPLUS_PROVIDER,
    scope: kineCode === 'provider_error' ? 'card' : 'provider',
    ...(code !== undefined ? { providerCode: code } : {}),
    ...(providerMessage !== undefined ? { providerMessage } : {}),
    at,
  }).kine;
}

export function createControlPlaneClient(opts: ControlPlaneClientOptions): ControlPlaneClient {
  const now = opts.now ?? Date.now;
  const baseUrl = opts.baseUrl ?? CONTROL_PLANE_BASE_URL;
  const host = new URL(baseUrl).host;
  const http = createHttpClient({
    provider: BYTEPLUS_PROVIDER,
    baseUrl,
    ...(opts.dispatcher ? { dispatcher: opts.dispatcher } : {}),
    ...(opts.log ? { log: opts.log } : {}),
  });

  async function readKeys(): Promise<{ ak: string; sk: string }> {
    const [ak, sk] = await Promise.all([opts.secrets.get(BYTEPLUS_PROVIDER, 'access_key'), opts.secrets.get(BYTEPLUS_PROVIDER, 'secret_key')]);
    if (ak === null || ak.length === 0 || sk === null || sk.length === 0) {
      throw tagMeta(
        kineError('auth_invalid', 'No BytePlus Access Key / Secret Key pair is saved', { scope: 'provider', provider: BYTEPLUS_PROVIDER, at: now() }),
        { phase: 'before_send', reason: 'no_key' },
      );
    }
    return { ak, sk };
  }

  const client: ControlPlaneClient = {
    async call(action, body, o = {}) {
      const { ak, sk } = await readKeys();
      const query = { Action: action, Version: CONTROL_PLANE_VERSION };
      // http.ts serialises `body` with JSON.stringify: sign exactly those bytes.
      const payload = JSON.stringify(body);
      const signed = signRequest(
        { method: 'POST', path: '/', query, headers: { 'content-type': 'application/json', host }, body: payload },
        { ak, sk, region: CONTROL_PLANE_REGION, service: CONTROL_PLANE_SERVICE, date: formatXDate(new Date(now())) },
      );
      // Lower-case names: http.ts sets `content-type` itself and must not meet a second spelling of it.
      const headers = Object.fromEntries(Object.entries(signed.headers).map(([k, v]) => [k.toLowerCase(), v]));
      const res = await http.request({
        method: 'POST',
        path: `/?${encodeQuery(query)}`,
        headers: { ...headers, accept: 'application/json' },
        body,
        ...(o.signal ? { signal: o.signal } : {}),
        ...(o.timeoutMs !== undefined ? { timeoutMs: o.timeoutMs } : {}),
      });
      if (res.status >= 200 && res.status < 300) return { status: res.status, json: res.json };
      const kine = mapControlPlaneError(res.status, res.json, now(), [ak, sk]);
      throw tagMeta(new KineErrorException(kine), { phase: 'after_send', status: res.status });
    },

    async testAccess(o = {}) {
      try {
        await client.call('ListAssetGroups', { Filter: { GroupType: 'AIGC' }, ProjectName: o.projectName ?? DEFAULT_ASSET_PROJECT });
        return { status: 'valid' };
      } catch (e) {
        if (!(e instanceof KineErrorException)) throw e;
        const code = e.kine.code;
        if (metaOf(e)?.reason === 'no_key') return { status: 'no_key' };
        if (code === 'auth_invalid' || code === 'permission_denied') return { status: 'invalid', code };
        throw e;
      }
    },
  };
  return client;
}
