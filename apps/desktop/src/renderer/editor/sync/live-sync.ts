// Live sync (DL-134 (4), E2-T03b, A-E2-8/9): film events trigger `editor.sync`, at most one call per animation frame and one in flight.
// The engine's changes land through `store.applyRemote`, never through the user's undo history.
import type { Frame, KineClient } from '@kine/schema';
import type { EditorStore } from '../store/editor-store';

/** The film events that can change what the timeline shows (A-E2-9). */
const TRIGGERS: ReadonlySet<string> = new Set(['take.upserted', 'asset.updated', 'card.upserted', 'shot.upserted', 'shot.removed', 'shot.reordered', 'scene.upserted', 'scene.removed', 'scene.reordered']);

export function startLiveSync(
  client: Pick<KineClient, 'command' | 'query' | 'subscribe'>,
  store: EditorStore,
  projectId: string,
  schedule: (cb: () => void) => number = (cb) => requestAnimationFrame(cb),
  cancel: (handle: number) => void = (h) => cancelAnimationFrame(h),
): () => void {
  const stream = `project:${projectId}` as const;
  let disposed = false;
  let handle: number | null = null;
  let inFlight = false;
  let dirty = false;

  const warn = (e: unknown): void => console.warn('editor sync', e instanceof Error ? e.message : String(e));
  const refetch = async (): Promise<void> => {
    const r = await client.query('editor.get', {}, stream);
    if (!disposed && r.rev > store.getState().rev) store.getState().applyRemote(r.project, r.rev);
  };
  const flush = async (): Promise<void> => {
    handle = null;
    if (disposed) return;
    if (inFlight) {
      dirty = true;
      return;
    }
    inFlight = true;
    try {
      const r = await client.command('editor.sync', {}, stream);
      if (disposed) return;
      store.getState().setOffers(r.offers);
      if (r.rev > store.getState().rev) await refetch();
    } catch (e) {
      warn(e);
    } finally {
      inFlight = false;
      if (dirty && !disposed) {
        dirty = false;
        request();
      }
    }
  };
  const request = (): void => {
    if (disposed) return;
    if (inFlight) {
      dirty = true;
      return;
    }
    if (handle === null) handle = schedule(() => void flush());
  };

  const unsubscribe = client.subscribe(stream, null, (f: Frame) => {
    let trigger = false;
    for (const ev of f.events) {
      if (TRIGGERS.has(ev.type)) trigger = true;
      else if (ev.type === 'editor.updated') {
        const rev = (ev.data as { rev?: number }).rev;
        if (typeof rev === 'number' && rev > store.getState().rev) refetch().catch(warn);
      }
    }
    if (trigger) request();
  });
  // Changes made while the editor was closed land on open.
  request();
  return () => {
    disposed = true;
    unsubscribe();
    if (handle !== null) cancel(handle);
    handle = null;
  };
}
