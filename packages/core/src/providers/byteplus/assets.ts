// Asset-library calls over the control-plane client (05 §8, 07 §"BytePlus asset library").
// Actions, `GroupType:'AIGC'`, `AssetType:'Image'` and the statuses Processing/Active/Failed: production-observed (owner production
// integration, 2026-11-28, R-P4). Full request bodies and the `Result.Id` / `Result.Status` envelope stay UNVERIFIED
// (ark-mcp, Q-S-5, docs/spikes/S1.md S1.5 table; live check G2-C): contract tests in assets.contract.test.ts pin them.
// The `Name` values (`kine-<project id>` for groups, `kine-<look id>` for assets) are Kine choices, not provider requirements.
import { KineErrorException, kineError } from '../../errors';
import { metaOf, tagMeta } from '../http';
import type { ControlPlaneClient } from './control-plane';
import { BYTEPLUS_PROVIDER } from './errors';

export type AssetStatus = 'processing' | 'active' | 'failed';

const field = (json: unknown, key: string): unknown => {
  if (typeof json !== 'object' || json === null) return undefined;
  const result = (json as Record<string, unknown>)['Result'];
  if (typeof result !== 'object' || result === null) return undefined;
  return (result as Record<string, unknown>)[key];
};

function requireId(json: unknown, what: string, at: number): string {
  const id = field(json, 'Id');
  if (typeof id === 'string' && id.length > 0) return id;
  // 2xx without an id: the provider may still have created it (DL-29), so tag it as sent-and-answered.
  throw tagMeta(kineError('provider_error', `BytePlus asset library returned no ${what} id`, { provider: BYTEPLUS_PROVIDER, scope: 'card', retryable: false, at }), {
    phase: 'after_send',
    status: 200,
  });
}

/**
 * DL-29 for creates: after the request was sent, a 5xx, a transport failure or a 2xx without an id leave it unknown whether the
 * provider created the object. Never retried; 4xx answers (and failures before send) are definitive.
 */
export function isCreateOutcomeUnknown(e: unknown): boolean {
  if (!(e instanceof KineErrorException)) return false;
  const m = metaOf(e);
  if (m === undefined || m.phase !== 'after_send') return false;
  return m.status === undefined || m.status >= 500 || (m.status >= 200 && m.status < 300);
}

/** `CreateAssetGroup{Name, GroupType:'AIGC', ProjectName}` -> `Result.Id`. */
export async function createAssetGroup(
  client: ControlPlaneClient,
  p: { name: string; projectName: string },
  o: { signal?: AbortSignal; now?: () => number } = {},
): Promise<{ groupId: string }> {
  const res = await client.call('CreateAssetGroup', { Name: p.name, GroupType: 'AIGC', ProjectName: p.projectName }, o.signal ? { signal: o.signal } : {});
  return { groupId: requireId(res.json, 'group', (o.now ?? Date.now)()) };
}

/** `CreateAsset{GroupId, URL, AssetType:'Image', Name, ProjectName}` (async) -> `Result.Id`. `URL` must be public HTTPS (R-P4). */
export async function createAsset(
  client: ControlPlaneClient,
  p: { groupId: string; url: string; name: string; projectName: string },
  o: { signal?: AbortSignal; now?: () => number } = {},
): Promise<{ assetId: string }> {
  const res = await client.call(
    'CreateAsset',
    { GroupId: p.groupId, URL: p.url, AssetType: 'Image', Name: p.name, ProjectName: p.projectName },
    o.signal ? { signal: o.signal } : {},
  );
  return { assetId: requireId(res.json, 'asset', (o.now ?? Date.now)()) };
}

/** `GetAsset{Id, ProjectName}` -> `Processing` | `Active` | `Failed`; any other value keeps polling (spike `classifyAssetStatus`). */
export async function getAsset(
  client: ControlPlaneClient,
  p: { id: string; projectName: string },
  o: { signal?: AbortSignal; now?: () => number } = {},
): Promise<{ id: string; status: AssetStatus }> {
  const res = await client.call('GetAsset', { Id: p.id, ProjectName: p.projectName }, o.signal ? { signal: o.signal } : {});
  const raw = field(res.json, 'Status');
  if (typeof raw !== 'string') {
    throw kineError('provider_error', 'BytePlus asset library returned no asset status', { provider: BYTEPLUS_PROVIDER, scope: 'card', retryable: true, at: (o.now ?? Date.now)() });
  }
  const status: AssetStatus = raw === 'Active' ? 'active' : raw === 'Failed' ? 'failed' : 'processing';
  return { id: p.id, status };
}

/** `ListAssetGroups{Filter:{GroupType:'AIGC'}, ProjectName}` (`Filter` is required, 05 §8). The response shape is UNVERIFIED, so `result` is returned as-is. */
export async function listAssetGroups(
  client: ControlPlaneClient,
  p: { projectName: string },
  o: { signal?: AbortSignal } = {},
): Promise<{ result: unknown }> {
  const res = await client.call('ListAssetGroups', { Filter: { GroupType: 'AIGC' }, ProjectName: p.projectName }, o.signal ? { signal: o.signal } : {});
  return { result: typeof res.json === 'object' && res.json !== null ? (res.json as Record<string, unknown>)['Result'] : undefined };
}
