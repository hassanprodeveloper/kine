// Project stream loader (Q-1-89): `project.snapshot` -> seed the entity slices -> subscribe
// `project:<id>` from the snapshot's lastSeq; `stream.reset` re-snapshots (03 §5). Seeding with
// `setState` is the accepted exception to Q-1-51, as `app-snapshot.ts` does for the app snapshot.
import { useCallback, useEffect, useState } from 'react';
import { ProjectSnapshotResultSchema } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import type { StoreApi } from 'zustand/vanilla';
import { getKine } from '../kine';
import { applyFrame, applyReset, initialEntities } from './apply-frame';
import { kineStore } from './index';
import type { KineState } from './types';

type Snapshot = { project: { id: string }; lastSeq: number } & Record<string, unknown>;

/** The `project.snapshot` result, validated against the registered section schemas (03 §4). */
export const parseSnapshot = (raw: unknown): Snapshot => ProjectSnapshotResultSchema.parse(raw) as unknown as Snapshot;

const isRecordWithId = (v: unknown): v is { id: string } =>
  typeof v === 'object' && v !== null && typeof (v as { id?: unknown }).id === 'string';

/** Entities from a snapshot: array sections keyed by `id` into the slice of the same name, `project` into `project`. */
export function seedFromSnapshot(snap: Snapshot): KineState['entities'] {
  const entities = initialEntities();
  entities['project'] = { [snap.project.id]: snap.project };
  // `shotsCards` (W22) is a map of Shots node id -> card ids, kept as its own slice for the Shots node strip.
  if (typeof snap['shotsCards'] === 'object' && snap['shotsCards'] !== null) entities['shotsCards'] = { ...(snap['shotsCards'] as Record<string, unknown>) };
  // `sceneSubjects` rows have no id: keyed `<scene_id>:<subject_id>`.
  if (Array.isArray(snap['sceneSubjects'])) {
    entities['sceneSubjects'] = Object.fromEntries((snap['sceneSubjects'] as { sceneId: string; subjectId: string }[]).map((r) => [`${r.sceneId}:${r.subjectId}`, r]));
  }
  // `ideas` rows are keyed by their Idea node id (V14-T05).
  if (Array.isArray(snap['ideas'])) {
    entities['ideas'] = Object.fromEntries((snap['ideas'] as { node_id: string }[]).map((r) => [r.node_id, r]));
  }
  for (const [key, value] of Object.entries(snap)) {
    if (key === 'project' || key === 'ideas' || key === 'lastSeq' || !Array.isArray(value) || !(key in entities) || key === 'sceneSubjects') continue;
    entities[key] = Object.fromEntries(value.filter(isRecordWithId).map((row) => [row.id, row]));
  }
  return entities;
}

export function connectProjectStream(
  client: KineClient,
  store: StoreApi<KineState>,
  projectId: string,
  onError?: (err: unknown) => void,
): { ready: Promise<void>; dispose: () => void } {
  const stream = `project:${projectId}` as const;
  let unsub: (() => void) | null = null;
  let disposed = false;
  const start = async (): Promise<void> => {
    const snap = parseSnapshot(await client.query('project.snapshot', {}, stream));
    if (disposed) return;
    const s = store.getState();
    const entities = seedFromSnapshot(snap);
    // Fixture-shaped idea content (S4-T14: `{logline, structure, chips}`, no `node_id`) already in the store is kept next to the rows.
    const kept = Object.entries(s.entities['ideas'] ?? {}).filter(([, v]) => (v as { node_id?: unknown }).node_id === undefined);
    if (kept.length > 0) entities['ideas'] = { ...Object.fromEntries(kept), ...entities['ideas'] };
    store.setState({ entities, streams: { ...s.streams, [stream]: snap.lastSeq } });
    unsub = client.subscribe(
      stream,
      snap.lastSeq,
      (f) => applyFrame(store, f),
      () => {
        unsub?.();
        unsub = null;
        applyReset(store, stream);
        void run();
      },
    );
  };
  /** A failed (re-)snapshot is reported, never swallowed; nothing is subscribed then. */
  const run = (): Promise<void> =>
    start().catch((err: unknown) => {
      if (!disposed) onError?.(err);
    });
  return {
    ready: run(),
    dispose: () => {
      disposed = true;
      unsub?.();
      unsub = null;
    },
  };
}

/** Loads and follows the open project's stream while mounted; `error` is set when the snapshot fails, `retry` reloads. */
export function useProjectStream(
  projectId: string | null,
  client: KineClient = getKine(),
): { error: Error | null; retry: () => void } {
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (projectId === null) return;
    setError(null);
    const conn = connectProjectStream(client, kineStore, projectId, (e) => setError(e instanceof Error ? e : new Error(String(e))));
    return conn.dispose;
  }, [client, projectId, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { error, retry };
}
