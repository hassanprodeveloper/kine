import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { errors, MockAgent } from 'undici';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SecretKind, SecretStore } from '../../host/ports';
import { createControlPlaneClient, CONTROL_PLANE_BASE_URL, type ControlPlaneClient } from './control-plane';
import { signRequest } from './signer';

const AK = 'AK-placeholder-0001';
const SK = 'SK-placeholder-0002';
const NOW = Date.UTC(2026, 10, 28, 10, 15, 30);
const HOST = 'ark.ap-southeast-1.byteplusapi.com';

const fixture = <T = Record<string, unknown>>(name: string): T =>
  JSON.parse(readFileSync(resolve(__dirname, '../../../test/fixtures/byteplus/control-plane', name), 'utf8')) as T;
const request = fixture<{ query: Record<string, string>; body: unknown }>('list-asset-groups.request.json');

let agent: MockAgent;
let sent: { headers: Record<string, string>; body: string; path: string }[];
let logs: string[];
let keys: Partial<Record<SecretKind, string>>;

function client(): ControlPlaneClient {
  const secrets: SecretStore = { get: async (_p, k) => keys[k] ?? null };
  const sink = (o: Record<string, unknown>, m?: string) => void logs.push(JSON.stringify({ o, m }));
  return createControlPlaneClient({ secrets, dispatcher: agent, now: () => NOW, log: { debug: sink, warn: sink } });
}
function reply(file: string) {
  const f = fixture<{ status: number; body: unknown }>(file);
  agent
    .get(`https://${HOST}`)
    .intercept({ path: /^\/\?/, method: 'POST' })
    .reply(f.status, (opts) => {
      sent.push({ headers: opts.headers as Record<string, string>, body: String(opts.body), path: opts.path });
      return f.body;
    });
}

beforeEach(() => {
  agent = new MockAgent();
  agent.disableNetConnect();
  sent = [];
  logs = [];
  keys = { access_key: AK, secret_key: SK };
});

describe('ControlPlaneClient.call', () => {
  it('POSTs a signed JSON request to /?Action=<X>&Version=2024-01-01 on the production host', async () => {
    reply('list-asset-groups.ok.json');
    await client().call('ListAssetGroups', request.body);
    expect(CONTROL_PLANE_BASE_URL).toBe(`https://${HOST}`);
    const [s] = sent;
    expect(s?.path).toBe('/?Action=ListAssetGroups&Version=2024-01-01');
    expect(JSON.parse(s?.body ?? '')).toEqual({ Filter: { GroupType: 'AIGC' }, ProjectName: 'default' });
    const h = Object.fromEntries(Object.entries(s?.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    expect(h['x-date']).toBe('20261128T101530Z');
    expect(h['x-content-sha256']).toMatch(/^[0-9a-f]{64}$/);
    expect(h['content-type']).toBe('application/json');
    // the Authorization header is exactly what the pure signer produces for the same inputs
    const want = signRequest(
      { method: 'POST', path: '/', query: request.query, headers: { 'content-type': 'application/json', host: HOST }, body: s?.body ?? '' },
      { ak: AK, sk: SK, region: 'ap-southeast-1', service: 'ark', date: '20261128T101530Z' },
    );
    expect(h['authorization']).toBe(want.headers['Authorization']);
    expect(h['authorization']).toContain(`Credential=${AK}/20261128/ap-southeast-1/ark/request`);
    expect(h['authorization']).toContain('SignedHeaders=content-type;host;x-content-sha256;x-date');
  });

  it('401 -> auth_invalid, 403 -> permission_denied, keeping the provider code and message', async () => {
    reply('error-401.json');
    await expect(client().call('ListAssetGroups', request.body)).rejects.toMatchObject({
      kine: { code: 'auth_invalid', providerCode: 'AuthenticationError', provider: 'byteplus' },
    });
    reply('error-403.json');
    await expect(client().call('ListAssetGroups', request.body)).rejects.toMatchObject({
      kine: { code: 'permission_denied', providerCode: 'AccessDenied', providerMessage: 'Advanced Creation Rights are required.' },
    });
  });

  it('any other non-2xx -> provider_error with the provider code', async () => {
    reply('error-500.json');
    await expect(client().call('ListAssetGroups', request.body)).rejects.toMatchObject({
      kine: { code: 'provider_error', providerCode: 'InternalError' },
    });
  });

  it('a connect timeout -> timeout', async () => {
    agent.get(`https://${HOST}`).intercept({ path: /^\/\?/, method: 'POST' }).replyWithError(new errors.ConnectTimeoutError());
    await expect(client().call('ListAssetGroups', request.body)).rejects.toMatchObject({ kine: { code: 'timeout' } });
  });

  it('no saved AK/SK -> auth_invalid without any request', async () => {
    keys = { access_key: AK };
    await expect(client().call('ListAssetGroups', request.body)).rejects.toMatchObject({ kine: { code: 'auth_invalid' } });
    expect(sent).toEqual([]);
  });

  it('never writes the AK, SK or signature to logs, errors or thrown messages', async () => {
    reply('list-asset-groups.ok.json');
    await client().call('ListAssetGroups', request.body);
    reply('error-403.json');
    const e = await client().call('ListAssetGroups', request.body).catch((x: unknown) => x);
    const authz = sent[0]?.headers['authorization'] ?? sent[0]?.headers['Authorization'] ?? '';
    const sig = /Signature=([0-9a-f]{64})/.exec(authz)?.[1] ?? 'no-signature';
    const everything = JSON.stringify([logs, e]);
    for (const secret of [AK, SK, sig]) expect(everything).not.toContain(secret);
    expect(logs.length).toBeGreaterThan(0);
  });

  it('redacts a secret echoed back by the provider', async () => {
    agent
      .get(`https://${HOST}`)
      .intercept({ path: /^\/\?/, method: 'POST' })
      .reply(403, { error: { code: 'AccessDenied', message: `key ${AK} is not allowed` } });
    const e = await client().call('ListAssetGroups', request.body).catch((x: unknown) => x);
    expect(JSON.stringify(e)).not.toContain(AK);
  });
});

describe('ControlPlaneClient.testAccess', () => {
  it('2xx -> valid, sending ListAssetGroups with Filter.GroupType AIGC and the default ProjectName', async () => {
    reply('list-asset-groups.ok.json');
    expect(await client().testAccess()).toEqual({ status: 'valid' });
    expect(JSON.parse(sent[0]?.body ?? '')).toEqual(request.body);
  });
  it('uses a given ProjectName', async () => {
    reply('list-asset-groups.ok.json');
    await client().testAccess({ projectName: 'film' });
    expect(JSON.parse(sent[0]?.body ?? '')).toEqual({ Filter: { GroupType: 'AIGC' }, ProjectName: 'film' });
  });
  it('401 and 403 -> invalid, carrying the mapped error code', async () => {
    reply('error-401.json');
    expect(await client().testAccess()).toEqual({ status: 'invalid', code: 'auth_invalid' });
    reply('error-403.json');
    expect(await client().testAccess()).toEqual({ status: 'invalid', code: 'permission_denied' });
  });
  it('other failures are thrown, not reported as an invalid key', async () => {
    reply('error-500.json');
    await expect(client().testAccess()).rejects.toMatchObject({ kine: { code: 'provider_error' } });
  });
  it('no saved AK/SK -> no_key', async () => {
    keys = {};
    expect(await client().testAccess()).toEqual({ status: 'no_key' });
  });
});
