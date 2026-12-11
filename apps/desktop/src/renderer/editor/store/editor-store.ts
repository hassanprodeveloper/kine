// The editor store (E1-T02b): one vanilla zustand store per editor screen (pattern `R/store/index.ts`).
import { emptyEditorProject, snapToFrame, type EditorFps, type EditorProject, type EditorSyncChange, type EditorSyncOffer, type KineClient } from '@kine/schema';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { kineStore } from '../../store';
import type { KeyframeRef } from '../animation/commands';
import { createCommandManager } from '../commands/manager';
import { applyPatch, type ProjectPatch } from '../commands/patch';
import type { Command } from '../commands/types';
import { deleteCommand } from '../timeline/ops/delete';
import { toggleMarkerCommand } from '../timeline/ops/markers';
import { addTrackCommand, removeTrackCommand, toggleTrackHiddenCommand, toggleTrackMuteCommand } from '../timeline/ops/tracks';
import { splitCommand, type SplitKeep } from '../timeline/ops/split';
import { trimCommand } from '../timeline/ops/trim';
import type { ResizeSide } from '../timeline/group-resize/types';
import { allElements, elementById, projectDuration } from './selectors';

/** What the timeline panel lends the key dispatcher: its zoom (a panel state) and its focus (E3-T05). Not reactive state. */
export interface TimelineBridge {
  zoomIn(): void;
  zoomOut(): void;
  zoomFit(): void;
  /** Moves focus to the track area when it sat inside it (a deleted clip held it). */
  refocus(): void;
}

export interface EditorState {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  project: EditorProject;
  rev: number;
  fps: EditorFps;
  /** Width / height of the preview stage. */
  aspect: number;
  /** The last id added to the selection, or null (Properties and the offers code read it; A-E3-6). */
  selectedId: string | null;
  selectedIds: string[];
  /** Keys selected in the keyframe lane (E7-T04b); cleared whenever the clip selection changes. */
  selectedKeyframes: KeyframeRef[];
  /** `replace` selects `refs`; `toggle` adds them, or removes them when all are selected. */
  selectKeyframes(refs: readonly KeyframeRef[], mode?: 'replace' | 'toggle'): void;
  /** Timeline snapping while dragging; session only (A-E3-7). */
  snapping: boolean;
  /** Ripple mode: edits close or open gaps (E3-T03b); session only. */
  ripple: boolean;
  /** Set by the timeline panel while mounted (E3-T05). */
  timeline: TimelineBridge | null;
  setTimelineBridge(bridge: TimelineBridge | null): void;
  /** Ticks. */
  currentTime: number;
  playing: boolean;
  /** Changes `editor.sync` offered for clips the user edited (E2-T03b); the offers UI is E2-T04. */
  offers: EditorSyncOffer[];
  canUndo: boolean;
  canRedo: boolean;
  /** A save is queued or in flight. */
  saving: boolean;
  saveError: string | null;
  /** Offer ids dismissed in this editor session (E2-T04, A-E2-11). */
  dismissed: Set<string>;
  load(): Promise<void>;
  dismissOffer(id: string): void;
  /** `editor.sync {accept:[id]}`, then the new offers; a higher rev is refetched and applied (E2-T04). */
  acceptOffer(id: string): Promise<void>;
  /** "Rebuild from canvas" (E2-T04): a dry run only lists the changes and never refetches; the real run replaces the timeline. */
  rebuild(dryRun: boolean): Promise<EditorSyncChange[]>;
  /** Runs a user edit (E3-T01b): applied at once, saved with `editor.save` as `origin:'user'` (A-E3-4). */
  execute(cmd: Command): void;
  undo(): void;
  redo(): void;
  retrySave(): void;
  /** `replace` selects only `id`; `toggle` adds or removes it; `null` clears (A-E3-6). */
  select(id: string | null, mode?: 'replace' | 'toggle'): void;
  /** Every element except placeholders. */
  selectAll(): void;
  setSnapping(on: boolean): void;
  setRipple(on: boolean): void;
  /** Splits the selection (or every visible clip) at `currentTime` (E3-T03b). */
  split(keep: SplitKeep): void;
  deleteSelected(): void;
  /** Track and marker edits (E3-T04, A-E3-13, A-E3-14): one undoable command each. */
  addTrack(kind: 'overlay' | 'audio'): void;
  removeTrack(trackId: string): void;
  toggleTrackMute(trackId: string): void;
  toggleTrackHidden(trackId: string): void;
  /** Adds or removes a user marker at the playhead. */
  toggleMarkerAtPlayhead(): void;
  /** `deltaTime` moves the dragged edge: positive is right. */
  trim(ids: readonly string[], side: ResizeSide, deltaTime: number): void;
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
  const manager = createCommandManager(() => get().project);
  /** Forward patches the engine has not stored yet (A-E3-4); rebased onto every newer remote project. */
  let pending: ProjectPatch[] = [];
  let inFlight = false;
  let dirty = false;
  const rebase = (remote: EditorProject): EditorProject => pending.reduce((p, patch) => applyPatch(p, patch, 'forward'), remote);
  const flags = () => ({ canUndo: manager.canUndo, canRedo: manager.canRedo });
  const saveOnce = async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const sent = pending.length;
      try {
        const r = await client.command('editor.save', { project: get().project, baseRev: get().rev, origin: 'user' }, stream);
        set({ rev: r.rev });
        pending = pending.slice(sent);
        return true;
      } catch (e) {
        const message = e instanceof Error ? e.message : '';
        if (attempt === 0 && message.includes('stale_rev:')) {
          try {
            const remote = await client.query('editor.get', {}, stream);
            set({ project: rebase(remote.project), rev: remote.rev });
            continue;
          } catch {
            return false;
          }
        }
        return false;
      }
    }
    return false;
  };
  const flush = async (): Promise<void> => {
    if (inFlight) {
      dirty = true;
      return;
    }
    inFlight = true;
    set({ saving: true, saveError: null });
    try {
      do {
        dirty = false;
        if (!(await saveOnce())) {
          set({ saveError: 'Changes not saved' });
          dirty = false;
        }
      } while (dirty);
    } finally {
      inFlight = false;
      set({ saving: false });
    }
  };
  const applied = (a: { project: EditorProject; patch: ProjectPatch; selection?: readonly string[] }): void => {
    pending = [...pending, a.patch];
    set({ project: a.project, ...flags(), ...(a.selection === undefined ? {} : { selectedKeyframes: [], selectedIds: [...a.selection], selectedId: a.selection[a.selection.length - 1] ?? null }) });
    void flush();
  };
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
    selectedIds: [],
    selectedKeyframes: [],
    selectKeyframes(refs, mode = 'replace') {
      const cur = get().selectedKeyframes;
      const same = (a: KeyframeRef, b: KeyframeRef) => a.elementId === b.elementId && a.path === b.path && a.keyId === b.keyId;
      if (mode === 'replace') return set({ selectedKeyframes: [...refs] });
      const all = refs.every((r) => cur.some((c) => same(c, r)));
      set({ selectedKeyframes: all ? cur.filter((c) => !refs.some((r) => same(c, r))) : [...cur, ...refs.filter((r) => !cur.some((c) => same(c, r)))] });
    },
    snapping: true,
    ripple: false,
    timeline: null,
    setTimelineBridge: (timeline) => set({ timeline }),
    currentTime: 0,
    playing: false,
    offers: [],
    canUndo: false,
    canRedo: false,
    saving: false,
    saveError: null,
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
        manager.clear();
        pending = [];
        set(flags());
      }
      return r.changes;
    },
    execute(cmd) {
      const { fps, currentTime, selectedIds } = get();
      const a = manager.execute(cmd, { fps, currentTime, selectedIds });
      if (a !== false) applied(a);
    },
    undo() {
      const a = manager.undo();
      if (a !== null) applied(a);
    },
    redo() {
      const a = manager.redo();
      if (a !== null) applied(a);
    },
    retrySave() {
      set({ saveError: null });
      void flush();
    },
    select(id, mode = 'replace') {
      if (id === null) return set({ selectedId: null, selectedIds: [], selectedKeyframes: [] });
      const cur = get().selectedIds;
      const ids = mode === 'toggle' ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : [id];
      set({ selectedIds: ids, selectedId: ids[ids.length - 1] ?? null, selectedKeyframes: [] });
    },
    selectAll() {
      const ids = allElements(get().project).filter((e) => e.type !== 'placeholder').map((e) => e.id);
      set({ selectedIds: ids, selectedId: ids[ids.length - 1] ?? null, selectedKeyframes: [] });
    },
    setSnapping: (snapping) => set({ snapping }),
    setRipple(ripple) {
      manager.rippleEnabled = ripple;
      set({ ripple });
    },
    split: (keep) => get().execute(splitCommand({ at: get().currentTime, keep })),
    deleteSelected() {
      if (get().selectedIds.length > 0) get().execute(deleteCommand());
    },
    addTrack: (kind) => get().execute(addTrackCommand(kind)),
    removeTrack: (trackId) => get().execute(removeTrackCommand(trackId)),
    toggleTrackMute: (trackId) => get().execute(toggleTrackMuteCommand(trackId)),
    toggleTrackHidden: (trackId) => get().execute(toggleTrackHiddenCommand(trackId)),
    toggleMarkerAtPlayhead: () => get().execute(toggleMarkerCommand(get().currentTime)),
    trim: (ids, side, deltaTime) => get().execute(trimCommand({ ids, side, deltaTime })),
    seek(ticks) {
      const { project, fps } = get();
      const max = projectDuration(project);
      set({ currentTime: snapToFrame(Math.min(Math.max(ticks, 0), max), fps) });
    },
    setPlaying: (playing) => set({ playing }),
    tick: (ticks) => set({ currentTime: ticks }),
    setOffers: (offers) => set({ offers }),
    applyRemote(project, rev) {
      const { selectedIds, currentTime } = get();
      if (pending.length > 0) project = rebase(project);
      const kept = selectedIds.filter((id) => elementById(project, id) !== undefined);
      set({
        project,
        rev,
        selectedIds: kept,
        selectedId: kept[kept.length - 1] ?? null,
        selectedKeyframes: get().selectedKeyframes.filter((r) => kept.includes(r.elementId)),
        currentTime: Math.min(currentTime, projectDuration(project)),
      });
    },
  };
  });
}
