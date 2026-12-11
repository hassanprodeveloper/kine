// Audio for the preview (E1-T04): one AudioContext, whose currentTime is the playback clock.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/core/managers/audio-manager.ts, reduced: it schedules the decoded buffers of the
// main-track video clips from a timeline time on (no gain nodes, no overlay or audio tracks, no mixing until E3/E5).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { TICKS_PER_SECOND, type EditorProject } from '@kine/schema';
import type { PlaybackDecoder } from './decoder';
import { clipAt } from './resolve';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private nodes: AudioBufferSourceNode[] = [];
  private generation = 0;

  /** Created on first use (play), so a screen that never plays holds no audio device. */
  get context(): AudioContext {
    this.ctx ??= new AudioContext();
    return this.ctx;
  }

  /** The audio clock in seconds. */
  now = (): number => this.context.currentTime;

  resume(): Promise<void> {
    return this.context.state === 'running' ? Promise.resolve() : this.context.resume().catch(() => undefined);
  }

  stop(): void {
    this.generation++;
    for (const n of this.nodes) {
      try {
        n.stop();
      } catch {
        /* never started */
      }
    }
    this.nodes = [];
  }

  /** Schedule the audio of every clip from `fromTicks`; the timeline time `fromTicks` plays at context time `startAt`. */
  async begin(project: EditorProject, decoder: PlaybackDecoder, fromTicks: number, startAt: number): Promise<void> {
    this.stop();
    const gen = this.generation;
    let t = fromTicks;
    for (;;) {
      const hit = clipAt(project, t);
      if (hit === null || gen !== this.generation) return;
      const el = hit.element;
      const clipEnd = el.startTime + el.duration;
      if (el.type === 'video' && !el.muted && !hit.track.muted) {
        const src = await decoder.source(el.assetId).catch(() => null);
        const chunks = src?.audio(hit.sourceTime / TICKS_PER_SECOND, (el.trimStart + el.duration) / TICKS_PER_SECOND) ?? null;
        if (chunks !== null) {
          for await (const c of chunks) {
            if (gen !== this.generation) return;
            // Timeline time of this chunk's start, in seconds from `fromTicks`.
            const at = startAt + (el.startTime + (c.timestamp * TICKS_PER_SECOND - el.trimStart) - fromTicks) / TICKS_PER_SECOND;
            const node = this.context.createBufferSource();
            node.buffer = c.buffer;
            node.connect(this.context.destination);
            const skip = Math.max(0, this.context.currentTime - at);
            if (skip >= c.duration) continue;
            node.start(Math.max(at, this.context.currentTime), skip);
            this.nodes.push(node);
          }
        }
      }
      t = clipEnd;
    }
  }

  dispose(): void {
    this.stop();
    void this.ctx?.close().catch(() => undefined);
  }
}
