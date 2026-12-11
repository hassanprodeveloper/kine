// Playback (E1-T04): drives the store's currentTime/playing from the audio clock and draws frames.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/core/managers/playback-manager.ts (play/pause/seek/end handling) and
// renderer-manager.ts (render on a new frame time only). The timer (wall-clock) loop is replaced by the audio clock (clock.ts).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { frameOf, snapToFrame, ticksPerFrame, TICKS_PER_SECOND, type EditorElement, type EditorProject, type EditorTransform } from '@kine/schema';
import type { EditorState } from '../store/editor-store';
import { projectDuration } from '../store/selectors';
import { drawFrame, type RenderSources } from '../render/draw';
import { imageUrl, loadImageBitmap } from '../render/image-source';
import { buildRenderScene, topDrawnAsset } from '../render/scene';
import { AudioManager } from './audio-manager';
import { createClock, type Clock } from './clock';
import { PlaybackDecoder } from './decoder';

/** The part of the editor store the manager uses; `PreviewPanel` adapts the store provider's hook (the store object is not exported). */
export interface StoreLike {
  getState(): EditorState;
  subscribe(listener: (state: EditorState) => void): () => void;
}

export class PlaybackManager {
  private readonly decoder: PlaybackDecoder;
  private readonly audio = new AudioManager();
  private readonly sources: RenderSources;
  private clock: Clock | null = null;
  private raf = 0;
  private readonly written = new Set<number>();
  private lastDrawnFrame = -1;
  private drawing = false;
  private pending: number | null = null;
  private scene: ReturnType<typeof buildRenderScene> | null = null;
  private sceneProject: unknown = null;
  private readonly unsubscribe: () => void;
  private override: { id: string; transform: EditorTransform } | null = null;
  private dirty = false;
  private readonly sizes = new Map<string, { width: number; height: number }>();
  /** Called when a new source size is learned (the transform handles re-read it). */
  onDrawn: (() => void) | null = null;

  constructor(
    private readonly store: StoreLike,
    projectId: string,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.decoder = new PlaybackDecoder(projectId);
    this.sources = {
      frame: async (assetId, local) => {
        const src = await this.decoder.source(assetId);
        const frame = await src.frame(local / TICKS_PER_SECOND);
        if (frame !== null) this.remember(assetId, frame.width, frame.height);
        return frame;
      },
      image: async (assetId) => {
        const bitmap = await loadImageBitmap(imageUrl(projectId, assetId));
        if (bitmap !== null) this.remember(assetId, bitmap.width, bitmap.height);
        return bitmap;
      },
    };
    let prev = store.getState();
    this.unsubscribe = store.subscribe((s) => {
      const before = prev;
      prev = s;
      if (s.playing !== before.playing) void (s.playing ? this.startPlaying() : this.stopPlaying());
      else if (s.playing && s.currentTime !== before.currentTime && !this.written.has(s.currentTime)) void this.reanchor(s.currentTime);
      if (!s.playing && (s.currentTime !== before.currentTime || s.project !== before.project)) this.requestDraw(s.currentTime);
    });
    this.requestDraw(store.getState().currentTime);
  }

  private async startPlaying(): Promise<void> {
    const s = this.store.getState();
    const end = projectDuration(s.project);
    if (end <= 0) return s.setPlaying(false);
    const from = s.currentTime >= end ? 0 : s.currentTime;
    if (from !== s.currentTime) this.write(0, s.seek);
    await this.audio.resume();
    if (!this.store.getState().playing) return;
    // The audio clock when the context runs; else the performance timer so playback still advances.
    const now = this.audio.context.state === 'running' ? this.audio.now : () => performance.now() / 1000;
    this.clock = createClock(now);
    await this.reanchor(from);
    this.loop();
  }

  /** Playing and the time moved (a seek): restart the clock and the audio from the new time. */
  private async reanchor(from: number): Promise<void> {
    if (this.clock === null) return;
    this.clock.start(from);
    await this.audio.begin(this.store.getState().project, this.decoder, from, this.audio.now());
  }

  /** Write the time through the store and remember it, so the subscriber can tell a seek from the clock's own writes. */
  private write(ticks: number, fn: (t: number) => void): void {
    this.written.add(ticks);
    if (this.written.size > 64) this.written.delete(this.written.values().next().value as number);
    fn(ticks);
  }

  private stopPlaying(): void {
    cancelAnimationFrame(this.raf);
    this.clock?.pause();
    this.clock = null;
    this.audio.stop();
    this.requestDraw(this.store.getState().currentTime);
  }

  private loop = (): void => {
    const clock = this.clock;
    if (clock === null) return;
    const s = this.store.getState();
    const end = projectDuration(s.project);
    const t = clock.time();
    if (t >= end) {
      this.write(end, s.tick);
      s.setPlaying(false);
      this.requestDraw(Math.max(0, end - ticksPerFrame(s.fps)));
      return;
    }
    this.write(t, s.tick);
    this.requestDraw(t);
    this.raf = requestAnimationFrame(this.loop);
  };

  private remember(assetId: string, width: number, height: number): void {
    if (this.sizes.has(assetId)) return;
    this.sizes.set(assetId, { width, height });
    this.onDrawn?.();
  }

  /** The decoded size of a video or image asset once a frame of it has been drawn (the transform box base, A-E6-2). */
  sourceSize(assetId: string): { width: number; height: number } | null {
    return this.sizes.get(assetId) ?? null;
  }

  /** A live, unsaved transform for one element while a handle drag runs (A-E6-10); null restores the project. Redraws the current frame. */
  setTransformOverride(id: string, transform: EditorTransform | null): void {
    this.override = transform === null ? null : { id, transform };
    this.dirty = true;
    this.requestDraw(this.store.getState().currentTime);
  }

  /** Draw the frame holding `t`; only when the frame index is new. Latest request wins while a decode runs. */
  private requestDraw(t: number): void {
    const { fps, project } = this.store.getState();
    const frame = frameOf(t, fps);
    if (frame === this.lastDrawnFrame && project === this.sceneProject && !this.dirty) return;
    if (this.drawing) {
      this.pending = t;
      return;
    }
    this.drawing = true;
    if (project !== this.sceneProject || this.dirty) {
      this.scene = buildRenderScene(this.override === null ? project : withTransform(project, this.override.id, this.override.transform));
      this.sceneProject = project;
      this.dirty = false;
    }
    const frameTime = snapToFrame(frame * ticksPerFrame(fps), fps);
    this.lastDrawnFrame = frame;
    const ctx = this.canvas.getContext('2d');
    const stage = { width: this.canvas.width, height: this.canvas.height };
    void (ctx === null ? Promise.resolve({ drawn: [] as string[] }) : drawFrame(ctx, this.scene!, frameTime, stage, this.sources))
      .catch(() => ({ drawn: [] as string[] }))
      .then(({ drawn }) => {
        this.canvas.dataset['frameTime'] = String(frameTime);
        this.canvas.dataset['frameAsset'] = topDrawnAsset(project, drawn);
        this.drawing = false;
        if (this.pending !== null) {
          const next = this.pending;
          this.pending = null;
          this.requestDraw(next);
        }
      });
  }

  dispose(): void {
    this.unsubscribe();
    cancelAnimationFrame(this.raf);
    this.audio.dispose();
    this.decoder.dispose();
  }
}

/** The project with one element's transform replaced; only the track and element on the path are copied. */
function withTransform(project: EditorProject, id: string, transform: EditorTransform): EditorProject {
  const patch = (tracks: EditorProject['tracks']['overlay']) =>
    tracks.map((t) => (t.elements.some((e) => e.id === id) ? { ...t, elements: t.elements.map((e) => (e.id === id ? ({ ...e, transform } as EditorElement) : e)) } : t));
  return { ...project, tracks: { ...project.tracks, main: patch([project.tracks.main])[0]!, overlay: patch(project.tracks.overlay) } };
}
