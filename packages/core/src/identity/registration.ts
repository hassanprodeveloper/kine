// Identity registration through the BytePlus asset library (05 §8, 07 "BytePlus asset library", Q-2-25, Q-2-28, Q-2-54).
// Flow: identity row `pending` (before any HTTP) -> `CreateAssetGroup` once per project (id kept in project `kv`)
// -> `CreateAsset` with the in-memory Seedream URL, paced by a token bucket (R-P4) -> `GetAsset` every 5 s until
// `Active`/`Failed` or 10 min -> row `active`/`failed`. Every failure is a `failed` row with a one-line reason (no URL, no key).
// One poll timer per project, cleared on close (07 §11). Pending/processing rows resume on project open.
import type { KineError } from '@kine/schema';
import { ulid } from 'ulid';
import type { SettingsRepo } from '../app/settings';
import { KineErrorException, kineError } from '../errors';
import type { Timers } from '../host/ports';
import type { OpenProject } from '../project/service';
import { createAsset, createAssetGroup, getAsset, isCreateOutcomeUnknown } from '../providers/byteplus/assets';
import type { ControlPlaneClient } from '../providers/byteplus/control-plane';
import { BYTEPLUS_PROVIDER } from '../providers/byteplus/errors';
import type { KlingClient } from '../providers/kling/client';
import { registerElement, type ElementImages } from '../providers/kling/elements';
import { createTokenBucket, type TokenBucket } from '../tracker/limiter';
import { getResultUrl } from '../tracker/result-urls';

/** `GetAsset` cadence and give-up time: values from the spike (S1.md S1.5 "Script"); no documented interval (Q-2-28). */
export const ASSET_POLL_INTERVAL_MS = 5_000;
export const ASSET_POLL_TIMEOUT_MS = 10 * 60_000;
/** Project `kv` key of the asset group (Q-2-28). */
export const ASSET_GROUP_KV_KEY = 'byteplus.assetGroupId';
/** `CreateAsset` per minute by account tier (R-P4, production-observed 2026-11-28; UNVERIFIED in docs). */
export const ASSET_TIER_PER_MINUTE = { entry: 3, advanced: 120, premium: 300 } as const;
/** Asset image limits (05 §8 "Actions", UNVERIFIED, ark-mcp): ratio 0.4-2.5, sides 300-6000 px, < 30 MB. */
export const ASSET_LIMITS = { minRatio: 0.4, maxRatio: 2.5, minSide: 300, maxSide: 6000, maxBytes: 30_000_000 } as const;
/** DL-29: a create whose outcome is unknown is never retried. */
export const CREATE_OUTCOME_UNKNOWN = 'BytePlus may have created the portrait; check the asset library before registering again';
/** Consecutive `GetAsset` errors after which the row fails instead of waiting out the timeout (Q-2-75). */
export const MAX_POLL_ERRORS = 5;
export const SHEET_LINK_EXPIRED = 'Sheet link expired: generate a new sheet with Seedream and lock it to register';

type Tier = keyof typeof ASSET_TIER_PER_MINUTE;
type IdentityStatus = 'pending' | 'processing' | 'active' | 'failed';

export interface RegistrationDeps {
  now(): number;
  timers: Timers;
  client: ControlPlaneClient;
  settings: Pick<SettingsRepo, 'get'>;
  /** The live Seedream result URL of an asset, or null (default: the in-memory registry, Q-2-25). */
  getUrl?(assetId: string, now: number): string | null;
  /** Diagnostics only; receives the raw error. */
  onError?(where: string, e: unknown): void;
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
}

export interface IdentityRegistration {
  /** Validates, upserts the identity row `pending`, and runs the rest in the background. Throws `invalid_request` for an unlocked or non-character look. */
  startIdentityRegistration(project: OpenProject, lookId: string): { identityId: string; status: IdentityStatus };
  /** Resumes `pending`/`processing` rows of a project that was just opened (one timer per project). */
  resumeIdentityPolling(project: OpenProject): void;
  /** Clears the project's timer and ignores in-flight work (project close). */
  closeProject(projectId: string): void;
  stop(): void;
}

interface IdentityRow {
  id: string;
  look_id: string;
  external_id: string | null;
  external_group_id: string | null;
  status: IdentityStatus;
  source_asset_id: string;
  updated_at: number;
}

interface ProjectState {
  project: OpenProject;
  closed: boolean;
  timer: unknown;
  armed: boolean;
  ticking: boolean;
  /** Identities whose group/CreateAsset flow is in flight in this session. */
  creating: Set<string>;
  groupInFlight: Promise<{ id: string; projectName: string }> | undefined;
  /** Pending `takeToken` sleeps; cleared on close. */
  sleeps: Set<{ handle: unknown; wake: () => void }>;
  /** Consecutive `GetAsset` errors per identity. */
  pollErrors: Map<string, number>;
}

/** One line, no URLs, bounded (events and logs must carry no URL, 07 §9). */
export function oneLine(text: string): string {
  const flat = text.replace(/https?:\/\/\S+/gi, '[link]').replace(/\s+/g, ' ').trim();
  return flat.length > 200 ? `${flat.slice(0, 199)}…` : flat;
}

/** A provider/transport error as a stored, URL-free KineError. */
function sanitize(e: unknown, at: number): KineError {
  if (e instanceof KineErrorException) {
    const k = e.kine;
    return {
      code: k.code,
      message: oneLine(k.message),
      retryable: false,
      ...(k.scope !== undefined ? { scope: k.scope } : {}),
      provider: BYTEPLUS_PROVIDER,
      ...(k.providerCode !== undefined ? { providerCode: oneLine(k.providerCode) } : {}),
      at,
    };
  }
  return { code: 'internal', message: 'Registration failed unexpectedly', retryable: false, provider: BYTEPLUS_PROVIDER, at };
}

const fail = (code: KineError['code'], message: string, at: number): KineError => ({
  code,
  message,
  retryable: false,
  scope: 'card',
  provider: BYTEPLUS_PROVIDER,
  at,
});

export function createIdentityRegistration(deps: RegistrationDeps): IdentityRegistration {
  const pollInterval = deps.pollIntervalMs ?? ASSET_POLL_INTERVAL_MS;
  const pollTimeout = deps.pollTimeoutMs ?? ASSET_POLL_TIMEOUT_MS;
  const getUrl = deps.getUrl ?? getResultUrl;
  const states = new Map<string, ProjectState>();
  const report = (where: string, e: unknown): void => deps.onError?.(where, e);

  // CreateAsset is rate-limited per account, not per project: one bucket for the engine, rebuilt when the tier changes (R-P4).
  let bucket: { tier: Tier; b: TokenBucket } | undefined;
  const bucketFor = (): TokenBucket => {
    const tier = deps.settings.get('provider.byteplus.assetTier');
    if (bucket === undefined || bucket.tier !== tier) {
      const perMin = ASSET_TIER_PER_MINUTE[tier];
      bucket = { tier, b: createTokenBucket({ ratePerSec: perMin / 60, capacity: perMin, now: deps.now }) };
    }
    return bucket.b;
  };

  const stateOf = (project: OpenProject): ProjectState => {
    let s = states.get(project.id);
    if (s === undefined || s.project !== project) {
      s = { project, closed: false, timer: undefined, armed: false, ticking: false, creating: new Set(), groupInFlight: undefined, sleeps: new Set(), pollErrors: new Map() };
      states.set(project.id, s);
    }
    return s;
  };
  const projectName = (): string => deps.settings.get('provider.byteplus.assetProjectName');

  const row = (s: ProjectState, id: string): IdentityRow | undefined =>
    s.project.db.sqlite.prepare('SELECT id, look_id, external_id, external_group_id, status, source_asset_id, updated_at FROM identity WHERE id = ?').get(id) as
      | IdentityRow
      | undefined;

  /** Writes the changed columns and emits `identity.updated` in one transaction. A closed project is left alone. */
  function update(
    s: ProjectState,
    id: string,
    patch: { status: IdentityStatus; external_id?: string | null; external_group_id?: string | null; error?: KineError | null },
  ): void {
    if (s.closed) return;
    const at = deps.now();
    s.project.tx((tx) => {
      const sets = ['status = ?', 'updated_at = ?'];
      const args: unknown[] = [patch.status, at];
      if (patch.external_id !== undefined) {
        sets.push('external_id = ?');
        args.push(patch.external_id);
      }
      if (patch.external_group_id !== undefined) {
        sets.push('external_group_id = ?');
        args.push(patch.external_group_id);
      }
      if (patch.error !== undefined) {
        sets.push('error_json = ?');
        args.push(patch.error === null ? null : JSON.stringify(patch.error));
      }
      tx.sqlite.prepare(`UPDATE identity SET ${sets.join(', ')} WHERE id = ?`).run(...args, id);
      s.project.events.emit([
        {
          type: 'identity.updated',
          entityId: id,
          data: {
            status: patch.status,
            updated_at: at,
            ...(patch.external_id !== undefined ? { external_id: patch.external_id } : {}),
            ...(patch.external_group_id !== undefined ? { external_group_id: patch.external_group_id } : {}),
            ...(patch.error !== undefined ? { error: patch.error } : {}),
          },
        },
      ]);
    });
  }
  const failRow = (s: ProjectState, id: string, error: KineError): void => update(s, id, { status: 'failed', error });

  /** The group of this project, created once (Q-2-28); reused only for the same `ProjectName` (S1.6 `reusableGroupId`, 05 §8 "Scope"). */
  async function ensureGroup(s: ProjectState): Promise<string> {
    const wanted = projectName();
    const read = (): { id: string; projectName: string } | undefined => {
      const r = s.project.db.sqlite.prepare('SELECT value_json AS v FROM kv WHERE key = ?').get(ASSET_GROUP_KV_KEY) as { v: string } | undefined;
      if (r === undefined) return undefined;
      try {
        const v = JSON.parse(r.v) as { id?: unknown; projectName?: unknown };
        return typeof v.id === 'string' && typeof v.projectName === 'string' ? { id: v.id, projectName: v.projectName } : undefined;
      } catch {
        return undefined;
      }
    };
    const have = read();
    if (have !== undefined && have.projectName === wanted) return have.id;
    // Two looks locked together must not create two groups: share the in-flight creation.
    s.groupInFlight ??= (async () => {
      try {
        const { groupId } = await createAssetGroup(deps.client, { name: `kine-${s.project.id}`, projectName: wanted }, { now: deps.now });
        const value = { id: groupId, projectName: wanted };
        if (!s.closed) {
          s.project.tx((tx) => {
            tx.sqlite.prepare('INSERT INTO kv (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json').run(
              ASSET_GROUP_KV_KEY,
              JSON.stringify(value),
            );
          });
        }
        return value;
      } finally {
        s.groupInFlight = undefined;
      }
    })();
    return (await s.groupInFlight).id;
  }

  /** Waits for a `CreateAsset` token (3 / 120 / 300 per minute by tier). */
  const sleep = (s: ProjectState, ms: number): Promise<void> =>
    new Promise((resolve) => {
      const entry = { handle: undefined as unknown, wake: resolve };
      entry.handle = deps.timers.setTimeout(() => {
        s.sleeps.delete(entry);
        resolve();
      }, ms);
      s.sleeps.add(entry);
    });

  async function takeToken(s: ProjectState): Promise<void> {
    for (;;) {
      if (s.closed) return;
      const b = bucketFor();
      if (b.tryTake()) return;
      await sleep(s, Math.max(1, b.msUntil()));
    }
  }

  function arm(s: ProjectState, delay: number): void {
    if (s.closed || s.armed) return;
    s.armed = true;
    s.timer = deps.timers.setTimeout(() => {
      s.armed = false;
      void tick(s);
    }, delay);
  }

  async function tick(s: ProjectState): Promise<void> {
    if (s.closed || s.ticking) return;
    s.ticking = true;
    try {
      const rows = s.project.db.sqlite
        .prepare("SELECT id, look_id, external_id, external_group_id, status, source_asset_id, updated_at FROM identity WHERE status = 'processing' AND external_id IS NOT NULL")
        .all() as IdentityRow[];
      for (const r of rows) {
        if (s.closed) return;
        if (deps.now() - r.updated_at >= pollTimeout) {
          failRow(s, r.id, fail('timeout', 'BytePlus did not finish registering the portrait within 10 minutes', deps.now()));
          continue;
        }
        try {
          const a = await getAsset(deps.client, { id: r.external_id as string, projectName: projectName() }, { now: deps.now });
          if (s.closed) return;
          s.pollErrors.delete(r.id);
          if (a.status === 'active') update(s, r.id, { status: 'active', error: null });
          else if (a.status === 'failed') failRow(s, r.id, fail('provider_error', 'BytePlus rejected the portrait during registration', deps.now()));
        } catch (e) {
          // Rights/credential errors end it at once; others after MAX_POLL_ERRORS in a row (counter resets on a good answer).
          const code = e instanceof KineErrorException ? e.kine.code : undefined;
          report('poll', e);
          const n = (s.pollErrors.get(r.id) ?? 0) + 1;
          s.pollErrors.set(r.id, n);
          if (code === 'auth_invalid' || code === 'permission_denied' || n >= MAX_POLL_ERRORS) {
            s.pollErrors.delete(r.id);
            failRow(s, r.id, sanitize(e, deps.now()));
          }
        }
      }
    } finally {
      s.ticking = false;
    }
    if (s.closed) return;
    const left = s.project.db.sqlite.prepare("SELECT 1 FROM identity WHERE status = 'processing' AND external_id IS NOT NULL LIMIT 1").get();
    if (left !== undefined) arm(s, pollInterval);
  }

  /** group -> CreateAsset -> row `processing` -> polling. Any error ends in a `failed` row. */
  async function createFlow(s: ProjectState, id: string, url: string): Promise<void> {
    s.creating.add(id);
    let createSent = false;
    try {
      const groupId = await ensureGroup(s);
      await takeToken(s);
      if (s.closed) return;
      const r = row(s, id);
      if (r === undefined) return;
      createSent = true;
      const { assetId } = await createAsset(
        deps.client,
        { groupId, url, name: `kine-${r.look_id}`, projectName: projectName() },
        { now: deps.now },
      );
      update(s, id, { status: 'processing', external_id: assetId, external_group_id: groupId });
      arm(s, pollInterval);
    } catch (e) {
      report('create', e);
      if (!s.closed) {
        // DL-29: no retry; the row keeps whatever external_id it already had (failRow does not touch it).
        if (createSent && isCreateOutcomeUnknown(e)) failRow(s, id, { ...sanitize(e, deps.now()), code: 'submit_unconfirmed', message: CREATE_OUTCOME_UNKNOWN });
        else failRow(s, id, sanitize(e, deps.now()));
      }
    } finally {
      s.creating.delete(id);
    }
  }

  /** Image limits of the sheet (05 §8): checked before `CreateAsset`. Unknown dimensions are not rejected. */
  function limitProblem(s: ProjectState, assetId: string): string | null {
    const a = s.project.db.sqlite.prepare('SELECT width, height, size_bytes AS bytes FROM asset WHERE id = ?').get(assetId) as
      | { width: number | null; height: number | null; bytes: number | null }
      | undefined;
    if (a === undefined) return null;
    const { width: w, height: h, bytes } = a;
    if (w !== null && h !== null && w > 0 && h > 0) {
      const ratio = w / h;
      if (ratio < ASSET_LIMITS.minRatio || ratio > ASSET_LIMITS.maxRatio) return 'The sheet aspect ratio must be between 0.4 and 2.5 to register';
      if (Math.min(w, h) < ASSET_LIMITS.minSide || Math.max(w, h) > ASSET_LIMITS.maxSide) return 'The sheet sides must be between 300 and 6000 px to register';
    }
    if (bytes !== null && bytes >= ASSET_LIMITS.maxBytes) return 'The sheet must be smaller than 30 MB to register';
    return null;
  }

  /** Runs the create flow for a `pending` row, or fails it fast without a live URL / within limits. */
  function begin(s: ProjectState, r: IdentityRow): void {
    const now = deps.now();
    const url = getUrl(r.source_asset_id, now);
    if (url === null) return failRow(s, r.id, fail('invalid_request', SHEET_LINK_EXPIRED, now));
    const problem = limitProblem(s, r.source_asset_id);
    if (problem !== null) return failRow(s, r.id, fail('invalid_request', problem, now));
    void createFlow(s, r.id, url);
  }

  return {
    startIdentityRegistration(project, lookId) {
      if (project.readOnly) throw kineError('locked', 'This film is read-only', { at: deps.now() });
      const s = stateOf(project);
      const look = project.db.sqlite
        .prepare('SELECT l.locked_sheet_asset_id AS locked, s.kind AS kind FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.id = ? AND s.deleted_at IS NULL')
        .get(lookId) as { locked: string | null; kind: string } | undefined;
      const at = deps.now();
      if (look === undefined) throw kineError('invalid_request', `unknown look ${lookId}`, { at });
      if (look.kind !== 'character') throw kineError('invalid_request', 'Only character looks can be registered as a Seedance identity', { at });
      if (look.locked === null) throw kineError('invalid_request', 'Lock the look before registering it', { at });

      const existing = project.db.sqlite
        .prepare("SELECT id, look_id, external_id, external_group_id, status, source_asset_id, updated_at FROM identity WHERE look_id = ? AND provider = 'byteplus' AND kind = 'byteplus_asset'")
        .get(lookId) as IdentityRow | undefined;
      // Already registered, or in flight in this session: nothing to restart.
      if (existing !== undefined && (existing.status === 'active' || s.creating.has(existing.id) || (existing.status === 'processing' && existing.external_id !== null))) {
        // Nothing to restart; only make sure a processing row (e.g. after a crash) is being polled.
        if (existing.status === 'processing') arm(s, 0);
        return { identityId: existing.id, status: existing.status };
      }

      // Node-first: the row exists (and is announced) before any HTTP call.
      const id = existing?.id ?? ulid(at);
      project.tx((tx) => {
        if (existing === undefined) {
          tx.sqlite
            .prepare("INSERT INTO identity (id, look_id, provider, kind, external_id, external_group_id, status, source_asset_id, error_json, created_at, updated_at) VALUES (?, ?, 'byteplus', 'byteplus_asset', NULL, NULL, 'pending', ?, NULL, ?, ?)")
            .run(id, lookId, look.locked, at, at);
        } else {
          tx.sqlite
            .prepare("UPDATE identity SET status = 'pending', source_asset_id = ?, error_json = NULL, updated_at = ? WHERE id = ?")
            .run(look.locked, at, id);
        }
        project.events.emit([
          {
            type: 'identity.updated',
            entityId: id,
            data: {
              look_id: lookId,
              provider: 'byteplus',
              kind: 'byteplus_asset',
              status: 'pending',
              // A re-registered row keeps a known external_id until a new asset replaces it (Q-2-75): not announced as null.
              ...(existing === undefined ? { external_id: null, external_group_id: null, created_at: at } : {}),
              source_asset_id: look.locked as string,
              error: null,
              updated_at: at,
            },
          },
        ]);
      });
      const fresh = row(s, id) as IdentityRow;
      begin(s, fresh);
      return { identityId: id, status: row(s, id)?.status ?? 'pending' };
    },

    resumeIdentityPolling(project) {
      if (project.readOnly) return;
      const s = stateOf(project);
      const rows = project.db.sqlite
        .prepare("SELECT id, look_id, external_id, external_group_id, status, source_asset_id, updated_at FROM identity WHERE status IN ('pending','processing') AND provider = 'byteplus'")
        .all() as IdentityRow[];
      let polling = false;
      for (const r of rows) {
        if (r.status === 'processing' && r.external_id !== null) polling = true;
        else if (!s.creating.has(r.id)) begin(s, r); // pending: the URL is in memory only, so after a restart this fails fast (Q-2-25)
      }
      if (polling) arm(s, 0);
    },

    closeProject(projectId) {
      const s = states.get(projectId);
      if (s === undefined) return;
      s.closed = true;
      if (s.armed) deps.timers.clearTimeout(s.timer);
      s.armed = false;
      for (const sl of s.sleeps) {
        deps.timers.clearTimeout(sl.handle);
        sl.wake(); // lets a waiting create flow see `closed` and end
      }
      s.sleeps.clear();
      states.delete(projectId);
    },

    stop() {
      for (const id of [...states.keys()]) this.closeProject(id);
    },
  };
}

/**
 * Kling element identity (V14-T03, 05 §8): the `kling_element` row exists `pending` before any HTTP, then the element is created and
 * polled from the headshot + body crops; the row ends `active` with the element id, or `failed` with a one-line reason.
 */
export async function registerKlingElement(
  deps: { project: OpenProject; client: KlingClient; now(): number; sleep?(ms: number): Promise<void> },
  a: { lookId: string; sourceAssetId: string; name: string; images: ElementImages; signal?: AbortSignal },
): Promise<{ identityId: string; status: IdentityStatus }> {
  const { project } = deps;
  const at = deps.now();
  const existing = project.db.sqlite.prepare("SELECT id, status FROM identity WHERE look_id = ? AND kind = 'kling_element'").get(a.lookId) as { id: string; status: IdentityStatus } | undefined;
  if (existing?.status === 'active') return { identityId: existing.id, status: 'active' };
  const id = existing?.id ?? ulid(at);
  const write = (status: IdentityStatus, patch: { external_id?: string; error?: KineError | null } = {}): void =>
    project.tx((tx) => {
      const now = deps.now();
      if (status === 'pending' && existing === undefined) {
        tx.sqlite
          .prepare("INSERT INTO identity (id, look_id, provider, kind, external_id, external_group_id, status, source_asset_id, error_json, created_at, updated_at) VALUES (?, ?, 'kling', 'kling_element', NULL, NULL, 'pending', ?, NULL, ?, ?)")
          .run(id, a.lookId, a.sourceAssetId, now, now);
      } else {
        tx.sqlite
          .prepare('UPDATE identity SET status = ?, external_id = COALESCE(?, external_id), error_json = ?, updated_at = ? WHERE id = ?')
          .run(status, patch.external_id ?? null, patch.error ? JSON.stringify(patch.error) : null, now, id);
      }
      project.events.emit([{ type: 'identity.updated', entityId: id, data: { status, updated_at: now, ...(patch.external_id !== undefined ? { external_id: patch.external_id } : {}), ...(patch.error !== undefined ? { error: patch.error } : {}) } }]);
    });
  write('pending');
  try {
    const r = await registerElement(deps.client, { name: a.name, images: a.images, ...(a.signal ? { signal: a.signal } : {}), ...(deps.sleep ? { sleep: deps.sleep } : {}), now: deps.now });
    if (r.status === 'active') {
      write('active', { external_id: r.elementId, error: null });
      return { identityId: id, status: 'active' };
    }
    write('failed', { error: kineError('provider_error', oneLine(r.status === 'failed' ? r.reason : 'Kling element failed'), { scope: 'provider', provider: 'kling', at: deps.now() }).kine });
  } catch (e) {
    write('failed', { error: sanitize(e, deps.now()) });
  }
  return { identityId: id, status: 'failed' };
}
