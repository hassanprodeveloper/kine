// Ruler seek (E1-T03): press or drag on the ruler seeks; pure over a content-x callback.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/controllers/seek-controller.ts and playhead-controller.ts (scrub session: down seeks, move seeks while down, up ends; element and bookmark snapping and the playhead-handle drag belong to E3).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorFps } from '@kine/schema';
import { xToTime } from './geometry';

export interface SeekConfig {
  getZoom(): number;
  getFps(): EditorFps;
  getDuration(): number;
  /** Content x (scroll included) of a pointer clientX. */
  clientToContentX(clientX: number): number;
  seek(ticks: number): void;
}

export class SeekController {
  private scrubbing = false;
  constructor(private readonly config: SeekConfig) {}

  get isScrubbing(): boolean {
    return this.scrubbing;
  }

  private seekAt(clientX: number): void {
    const { config } = this;
    config.seek(xToTime(config.clientToContentX(clientX), config.getZoom(), config.getFps(), config.getDuration()));
  }

  down(clientX: number, button = 0): void {
    if (button !== 0) return;
    this.scrubbing = true;
    this.seekAt(clientX);
  }

  move(clientX: number): void {
    if (this.scrubbing) this.seekAt(clientX);
  }

  up(): void {
    this.scrubbing = false;
  }
}
