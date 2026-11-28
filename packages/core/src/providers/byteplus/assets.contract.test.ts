// Contract tests for the asset-library client (05 §8). Bodies and the `Result` envelope are UNVERIFIED (ark-mcp, Q-S-5; live check G2-C);
// actions and statuses are production-observed 2026-11-28 (R-P4). Fixtures carry their `source`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MockAgent } from 'undici';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SecretStore } from '../../host/ports';
import { createAssetGroup, createAsset, getAsset, listAssetGroups } from './assets';
import { createControlPlaneClient, type ControlPlaneClient } from './control-plane';

const AK = 'AK-placeholder-0001';
const SK = 'SK-placeholder-0002';
const HOST = 'ark.ap-southeast-1.byteplusapi.com';
const fixture = (name: string): { source: string; status: number; body: unknown } =>
  JSON.parse(readFileSync(resolve(__dirname, '../../../test/fixtures/byteplus/assets', name), 'utf8'));

let agent: MockAgent;
let sent: { path: string; body: string; headers: Record<string, string> }[];
let client: ControlPlaneClient;

function reply(file: string): void {
  const f = fixture(file);
  agent
    .get(`https://${HOST}`)
    .intercept({ path: /^\/\?/, method: 'POST' })
    .reply(f.status, (opts) => {
      sent.push({ path: opts.path, body: String(opts.body), headers: opts.headers as Record<string, string> });
      return f.body;
    });
}

beforeEach(() => {
  agent = new MockAgent();
  agent.disableNetConnect();
  sent = [];
  const secrets: SecretStore = { get: async (_p, k) => (k === 'access_key' ? AK : k === 'secret_key' ? SK : null) };
  client = createControlPlaneClient({ secrets, dispatcher: agent, now: () => Date.UTC(2026, 10, 28, 10, 0, 0) });
});

describe('fixtures', () => {
  it.each(['create-group-ok', 'create-asset-ok', 'get-processing', 'get-active', 'get-failed', 'rights-missing'])('%s is labelled with its source', (n) => {
    expect(fixture(`${n}.json`).source).toMatch(/^(production-observed 2026-11-28|docs, UNVERIFIED)/);
  });
});

describe('asset-library client', () => {
  it('CreateAssetGroup sends {Name, GroupType:"AIGC", ProjectName} signed, and returns Result.Id', async () => {
    reply('create-group-ok.json');
    const r = await createAssetGroup(client, { name: 'kine-p1', projectName: 'default' });
    expect(r).toEqual({ groupId: 'group-fixture-0001' });
    expect(sent[0]?.path).toBe('/?Action=CreateAssetGroup&Version=2024-01-01');
    expect(JSON.parse(sent[0]!.body)).toEqual({ Name: 'kine-p1', GroupType: 'AIGC', ProjectName: 'default' });
    expect(sent[0]?.headers['authorization'] ?? sent[0]?.headers['Authorization']).toContain(`Credential=${AK}/20261128/ap-southeast-1/ark/request`);
  });

  it('CreateAsset sends {GroupId, URL, AssetType:"Image", Name, ProjectName} and returns Result.Id', async () => {
    reply('create-asset-ok.json');
    const r = await createAsset(client, { groupId: 'group-fixture-0001', url: 'https://cdn.example/sheet.png', name: 'kine-look', projectName: 'proj-x' });
    expect(r).toEqual({ assetId: 'asset-fixture-0001' });
    expect(sent[0]?.path).toBe('/?Action=CreateAsset&Version=2024-01-01');
    expect(JSON.parse(sent[0]!.body)).toEqual({
      GroupId: 'group-fixture-0001',
      URL: 'https://cdn.example/sheet.png',
      AssetType: 'Image',
      Name: 'kine-look',
      ProjectName: 'proj-x',
    });
  });

  it.each([
    ['get-processing.json', 'processing'],
    ['get-active.json', 'active'],
    ['get-failed.json', 'failed'],
  ] as const)('GetAsset %s maps to %s and sends {Id, ProjectName}', async (file, status) => {
    reply(file);
    const r = await getAsset(client, { id: 'asset-fixture-0001', projectName: 'proj-x' });
    expect(r).toEqual({ id: 'asset-fixture-0001', status });
    expect(sent[0]?.path).toBe('/?Action=GetAsset&Version=2024-01-01');
    expect(JSON.parse(sent[0]!.body)).toEqual({ Id: 'asset-fixture-0001', ProjectName: 'proj-x' });
  });

  it('an unknown status string keeps polling (processing); a body without Result is a provider_error', async () => {
    agent.get(`https://${HOST}`).intercept({ path: /^\/\?/, method: 'POST' }).reply(200, { Result: { Id: 'a', Status: 'Queued' } });
    await expect(getAsset(client, { id: 'a', projectName: 'default' })).resolves.toEqual({ id: 'a', status: 'processing' });
    agent.get(`https://${HOST}`).intercept({ path: /^\/\?/, method: 'POST' }).reply(200, { nothing: true });
    await expect(createAssetGroup(client, { name: 'n', projectName: 'default' })).rejects.toMatchObject({ kine: { code: 'provider_error' } });
  });

  it('a missing-rights 403 surfaces permission_denied with the provider code', async () => {
    reply('rights-missing.json');
    await expect(createAssetGroup(client, { name: 'n', projectName: 'default' })).rejects.toMatchObject({
      kine: { code: 'permission_denied', providerCode: 'AccessDenied' },
    });
  });

  it('listAssetGroups sends the required Filter.GroupType AIGC', async () => {
    agent.get(`https://${HOST}`).intercept({ path: /^\/\?/, method: 'POST' }).reply(200, (o) => {
      sent.push({ path: o.path, body: String(o.body), headers: {} });
      return { Result: {} };
    });
    await listAssetGroups(client, { projectName: 'default' });
    expect(JSON.parse(sent[0]!.body)).toEqual({ Filter: { GroupType: 'AIGC' }, ProjectName: 'default' });
  });
});
