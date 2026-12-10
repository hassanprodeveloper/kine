// Render-path export protocol (E4-T03a, A-E4-4/A-E4-5, DL-134 (7)): the renderer draws frames, main pipes them to ffmpeg.
// Main and renderer both import this; the engine owns the job, the output path and the ffmpeg arguments.
import * as z from "zod";

export const RENDER_SAMPLE_RATE = 48000;
export const RENDER_CHANNELS = 2;
/** Frames the renderer may have written but main has not yet acknowledged. */
export const RENDER_MAX_IN_FLIGHT = 2;

const Id = z.string().min(1);

export const ExportRenderOpenSchema = z.strictObject({ projectId: Id, exportId: Id });
export const ExportRenderWriteAudioSchema = z.strictObject({ exportId: Id, pcm: z.instanceof(ArrayBuffer) });
export const ExportRenderStartVideoSchema = z.strictObject({ exportId: Id });
export const ExportRenderWriteFrameSchema = z.strictObject({ exportId: Id, rgba: z.instanceof(ArrayBuffer) });
export const ExportRenderFinishSchema = z.strictObject({ exportId: Id });
export const ExportRenderAbortSchema = z.strictObject({ exportId: Id });

/** What `open` answers: the size, rate and length the renderer must draw. */
export const ExportRenderTargetSchema = z.strictObject({
  width: z.number().int().min(2),
  height: z.number().int().min(2),
  fps: z.number().positive(),
  durationFrames: z.number().int().min(1),
  sampleRate: z.literal(RENDER_SAMPLE_RATE),
  channels: z.literal(RENDER_CHANNELS),
});
export type RenderTarget = z.infer<typeof ExportRenderTargetSchema>;

/** `window.kine.exportRender`: each call resolves only after main has written the bytes (backpressure). */
export interface ExportRenderApi {
  open(a: z.input<typeof ExportRenderOpenSchema>): Promise<RenderTarget>;
  writeAudio(a: z.input<typeof ExportRenderWriteAudioSchema>): Promise<void>;
  startVideo(a: z.input<typeof ExportRenderStartVideoSchema>): Promise<void>;
  writeFrame(a: z.input<typeof ExportRenderWriteFrameSchema>): Promise<void>;
  finish(a: z.input<typeof ExportRenderFinishSchema>): Promise<void>;
  abort(a: z.input<typeof ExportRenderAbortSchema>): Promise<void>;
}
