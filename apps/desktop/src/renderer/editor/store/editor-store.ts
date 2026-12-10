// The editor store (E1-T02b): one vanilla zustand store per editor screen (pattern `R/store/index.ts`).
import { emptyEditorProject, snapToFrame, type EditorFps, type EditorProject, type EditorSyncChange, type EditorSyncOffer, type KineClient } from '@kine/schema';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { kineStore } from '../../store';
import { elementById, projectDuration } from './selectors';

export interface EditorState {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  project: EditorProject;
  rev: number;
  fps: EditorFps;
  /** Width / height of the preview stage. */
  aspect: number;
  selectedId: string | null;
  /** Ticks. */
  currentTime: number;
  playing: boolean;
  /** Changes `editor.sync` offered for clips the user edited (E2-T03b); the offers UI is E2-T04. */
  offers: EditorSyncOffer[];
  /** Offer ids dismissed in this editor session (E2-T04, A-E2-11). */
  dismissed: Set<string>;
  load(): Promise<void>;
  dismissOffer(id: string): void;
  /** `editor.sync {accept:[id]}`, then the new offers; a higher rev is refetched and applied (E2-T04). */
  acceptOffer(id: string): Promise<void>;
  /** "Rebuild from canvas" (E2-T04): a dry run only lists the changes and never refetches; the real run replaces the timeline. */
  rebuild(dryRun: boolean): Promise<EditorSyncChange[]>;
  select(id: string | null): void;
  seek(ticks: number): void;
  setPlaying(playing: boolean): void;
  /** The playback clock writes the time without snapping (E1-T04). */
  tick(ticks: number): void;
  setOffers(offers: EditorSyncOffer[]): void;
  /**
   * Takes a project the engine changed (live sync). It is the only path for engine-made changes and records no history:
   * E3's undo stack must not hook it (CONVENTIONS § Architecture: auto changes never enter the user's undo stack).
   * The selection is kept while its id exists, the time is clamped to the new duration without snapping, `playing` is unchanged.
   */
  applyRemote(project: EditorProject, rev: number): void;
}

export type EditorStore = StoreApi<EditorState>;

/** `W:H` as a ratio; 16/9 when absent or unparsable (A-E1-8). */
export function parseAspect(raw: unknown): number {
  const m = typeof raw === 'string' ? /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/.exec(raw) : null;
  const w = m === null ? 0 : Number(m[1]);
  const h = m === null ? 0 : Number(m[2]);
  return w > 0 && h > 0 ? w / h : 16 / 9;
}

function projectAspect(projectId: string): number {
  const p = kineStore.getState().entities['project']?.[projectId] as { settings?: { aspect?: string | null } } | undefined;
  return parseAspect(p?.settings?.aspect);
}

export function createEditorStore(client: Pick<KineClient, 'query' | 'command'>, projectId: string): EditorStore {
  const stream = `project:${projectId}` as const;
  return createStore<EditorState>((set, get) => {
  const refetchIfNewer = async (rev: number): Promise<void> => {
    if (rev <= get().rev) return;
    const r = await client.query('editor.get', {}, stream);
    if (r.rev > get().rev) get().applyRemote(r.project, r.rev);
  };
  return {
    status: 'loading',
    error: null,
    project: emptyEditorProject(),
    rev: 0,
    fps: 24,
    aspect: projectAspect(projectId),
    selectedId: null,
    currentTime: 0,
    playing: false,
    offers: [],
    dismissed: new Set<string>(),
    async load() {
      set({ status: 'loading', error: null });
      try {
        let r = await client.query('editor.get', {}, stream);
        if (r.rev === 0) {
          const a = await client.command('editor.assemble', {}, stream);
          if (a.assembled) r = await client.query('editor.get', {}, stream);
        }
        set({ status: 'ready', project: r.project, rev: r.rev, fps: r.fps, aspect: projectAspect(projectId) });
      } catch (e) {
        set({ status: 'error', error: e instanceof Error ? e.message : 'Could not load the editor' });
      }
    },
    dismissOffer: (id) => set({ dismissed: new Set(get().dismissed).add(id) }),
    async acceptOffer(id) {
      const r = await client.command('editor.sync', { accept: [id] }, stream);
      set({ offers: r.offers });
      await refetchIfNewer(r.rev);
    },
    async rebuild(dryRun) {
      const r = await client.command('editor.sync', { rebuild: true, dryRun }, stream);
      if (!dryRun) {
        set({ offers: r.offers });
        await refetchIfNewer(r.rev);
      }
      return r.changes;
    },
    select: (id) => set({ selectedId: id }),
    seek(ticks) {
      const { project, fps } = get();
      const max = projectDuration(project);
      set({ currentTime: snapToFrame(Math.min(Math.max(ticks, 0), max), fps) });
    },
    setPlaying: (playing) => set({ playing }),
    tick: (ticks) => set({ currentTime: ticks }),
    setOffers: (offers) => set({ offers }),
    applyRemote(project, rev) {
      const { selectedId, currentTime } = get();
      set({
        project,
        rev,
        selectedId: selectedId !== null && elementById(project, selectedId) !== undefined ? selectedId : null,
        currentTime: Math.min(currentTime, projectDuration(project)),
      });
    },
  };
  });
}
