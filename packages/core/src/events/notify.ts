// Notification batching (V14-T08, 09 §3): the first ready draft of a scene opens a window; every further draft of that scene
// inside it only counts; when it closes ONE `drafts_ready` is raised with the count. Windows are per scene.
import type { NotificationRaised } from '@kine/schema';
import type { Notifier, Timers } from '../host/ports';

/** 09 §3: batch window for "N drafts ready" (Q-V14-6 default). */
export const DRAFT_BATCH_WINDOW_MS = 60_000;

export interface DraftBatcher {
  add(sceneId: string): void;
  /** Drops open windows without raising (project closed). */
  stop(): void;
}

export function createDraftBatcher(o: { timers: Timers; windowMs?: number; flush(sceneId: string, count: number): void }): DraftBatcher {
  const open = new Map<string, { count: number; handle: unknown }>();
  return {
    add(sceneId) {
      const w = open.get(sceneId);
      if (w !== undefined) return void w.count++;
      const entry = { count: 1, handle: undefined as unknown };
      entry.handle = o.timers.setTimeout(() => {
        open.delete(sceneId);
        o.flush(sceneId, entry.count);
      }, o.windowMs ?? DRAFT_BATCH_WINDOW_MS);
      open.set(sceneId, entry);
    },
    stop() {
      for (const w of open.values()) o.timers.clearTimeout(w.handle);
      open.clear();
    },
  };
}

/** `S012_rooftop` -> `Scene 12`. */
export function sceneLabel(folderName: string): string {
  const m = /^S0*(\d+)/.exec(folderName);
  return m === null ? 'Scene' : `Scene ${m[1]}`;
}

export function draftsReady(projectId: string, sceneId: string, folderName: string, count: number): NotificationRaised {
  return {
    kind: 'drafts_ready',
    title: 'Drafts ready',
    body: `${sceneLabel(folderName)}: ${count} ${count === 1 ? 'draft' : 'drafts'} ready for review`,
    target: { projectId, sceneId },
  };
}

/** Forwards each committed `notification.raised` to the host notifier (main decides whether the window is in the background). */
export function forwardNotifications(events: { on(type: 'notification.raised', cb: (e: { data: NotificationRaised }) => void): () => void }, notifier: Notifier | undefined): () => void {
  return events.on('notification.raised', (e) => notifier?.notify(e.data));
}
