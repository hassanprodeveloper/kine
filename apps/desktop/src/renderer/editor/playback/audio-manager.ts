// Audio for the preview (E1-T04): one AudioContext, whose currentTime is the playback clock.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/core/managers/audio-manager.ts, reduced: it schedules the decoded buffers of the
// audible elements from a timeline time on (E5-T02b, A-E5-3: every audible element of every track at once, each through its own GainNode).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { TICKS_PER_SECOND, type EditorProject } from '@kine/schema';
import type { PlaybackDecoder } from './decoder';
import { audioSpans } from '../audio/mix';
import { stretchPcm } from '../audio/stretch';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private nodes: AudioBufferSourceNode[] = [];
  private gains: GainNode[] = [];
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
    for (const g of this.gains) g.disconnect();
    this.gains = [];
  }

  /** Schedule the audio of every audible element from `fromTicks`; the timeline time `fromTicks` plays at context time `startAt`. */
  async begin(project: EditorProject, decoder: PlaybackDecoder, fromTicks: number, startAt: number): Promise<void> {
    this.stop();
    const gen = this.generation;
    const end = project.tracks.main.elements.reduce((m, e) => Math.max(m, e.startTime + e.duration), 0);
    const all = [...project.tracks.overlay, ...project.tracks.audio].flatMap((t) => t.elements);
    const last = all.reduce((m, e) => Math.max(m, e.startTime + e.duration), end);
    await Promise.all(
      audioSpans(project, fromTicks, last).map(async (span) => {
        const src = await decoder.source(span.assetId).catch(() => null);
        if (gen !== this.generation) return;
        const from = span.sourceFrom / TICKS_PER_SECOND;
        const chunks = src?.audio(from, from + ((span.timelineTo - span.timelineFrom) * span.rate) / TICKS_PER_SECOND) ?? null;
        if (chunks === null) return;
        const gain = this.context.createGain();
        gain.gain.value = span.gain;
        gain.connect(this.context.destination);
        this.gains.push(gain);
        for await (const c of chunks) {
          if (gen !== this.generation) return;
          // Timeline time of this chunk's start, in seconds from `fromTicks`.
          const at = startAt + (span.timelineFrom + (c.timestamp * TICKS_PER_SECOND - span.sourceFrom) / span.rate - fromTicks) / TICKS_PER_SECOND;
          const node = this.context.createBufferSource();
          const buffer = span.keepPitch ? this.stretched(c.buffer, span.rate) : c.buffer;
          node.buffer = buffer;
          node.playbackRate.value = span.keepPitch ? 1 : span.rate;
          node.connect(gain);
          const played = span.keepPitch ? 1 : span.rate; // buffer seconds per context second
          const skip = Math.max(0, this.context.currentTime - at) * played;
          if (skip >= buffer.duration) continue;
          node.start(Math.max(at, this.context.currentTime), skip);
          this.nodes.push(node);
        }
      }),
    );
  }

  /** Keep pitch (E5-T04c): a pre-rendered pitch-keeping copy of the chunk, played at rate 1. */
  private stretched(buffer: AudioBuffer, rate: number): AudioBuffer {
    const channels = Math.min(2, buffer.numberOfChannels);
    const l = buffer.getChannelData(0);
    const [sl, sr] = stretchPcm([l, channels > 1 ? buffer.getChannelData(1) : l], buffer.sampleRate, rate);
    const out = this.context.createBuffer(channels, sl.length, buffer.sampleRate);
    out.copyToChannel(sl as Float32Array<ArrayBuffer>, 0);
    if (channels > 1) out.copyToChannel(sr as Float32Array<ArrayBuffer>, 1);
    return out;
  }

  dispose(): void {
    this.stop();
    void this.ctx?.close().catch(() => undefined);
  }
}
