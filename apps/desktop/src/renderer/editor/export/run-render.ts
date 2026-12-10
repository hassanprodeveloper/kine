// Run the render path (E4-T03c, DL-134 (7)): open → audio → startVideo → frames → finish; abort on cancel or error.
import type { EditorProject, ExportRenderApi } from '@kine/schema';
import { renderAudio, type Resample, offlineResample } from './audio';
import { createExportSources, renderVideo, type FrameAt } from './video';
import type { ClipSource } from '../playback/decoder';

export interface RunRenderArgs {
  api: ExportRenderApi;
  projectId: string;
  exportId: string;
  project: EditorProject;
  signal: AbortSignal;
  /** 0..1 over audio then video. */
  onProgress?: (fraction: number) => void;
  /** Test seams; defaults read the project's original files. */
  frameAt?: FrameAt;
  source?: (assetId: string) => Promise<ClipSource>;
  resample?: Resample;
  createCanvas?: (w: number, h: number) => OffscreenCanvas;
}

const isCancelled = (e: unknown): boolean =>
  (e instanceof Error && (e.name === 'AbortError' || /cancelled/i.test(e.message))) || (typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'cancelled');

export async function runEditorRender(a: RunRenderArgs): Promise<'done' | 'cancelled'> {
  const { api, projectId, exportId, project, signal } = a;
  const sources = a.frameAt === undefined || a.source === undefined ? createExportSources(projectId) : null;
  const frameAt = a.frameAt ?? sources!.frameAt;
  const source = a.source ?? ((id: string) => sources!.source(id));
  let mainCancelled = false;
  try {
    const target = await api.open({ projectId, exportId });
    signal.throwIfAborted();
    try {
      await renderAudio(project, target, source, (pcm) => api.writeAudio({ exportId, pcm }), signal, a.resample ?? offlineResample);
    } catch (e) {
      if (isCancelled(e) && !signal.aborted) mainCancelled = true;
      throw e;
    }
    a.onProgress?.(0.1);
    signal.throwIfAborted();
    await api.startVideo({ exportId });
    try {
      await renderVideo(
        project,
        target,
        frameAt,
        (rgba) => api.writeFrame({ exportId, rgba }),
        signal,
        (done, total) => a.onProgress?.(0.1 + 0.9 * (done / total)),
        a.createCanvas,
      );
    } catch (e) {
      if (isCancelled(e) && !signal.aborted) mainCancelled = true;
      throw e;
    }
    await api.finish({ exportId });
    return 'done';
  } catch (e) {
    if (isCancelled(e) || signal.aborted) {
      if (!mainCancelled) await api.abort({ exportId }).catch(() => undefined);
      return 'cancelled';
    }
    await api.abort({ exportId }).catch(() => undefined);
    throw e;
  } finally {
    sources?.dispose();
  }
}
