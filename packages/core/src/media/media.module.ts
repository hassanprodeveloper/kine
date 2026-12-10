// Media module (Task 1.29, 07 §10): listens to committed `asset.updated` (take ready, Q-1-40), then
// queues ffprobe -> poster -> proxy on a bounded queue. 07 §11: on project open, ready takes that
// lack derived assets are enqueued again. Projects closing cancel their jobs (10 §5). It also installs
// the ffprobe check into the downloader (`Downloader.setProbe`, Q-1-97 (5)).
import { existsSync } from 'node:fs';
import { defineModule } from '../modules';
import { kineError } from '../errors';
import type { OpenProject } from '../project/service';
import { createExportRunner, type ExportRunner, type RenderJobTarget } from './export-runner';
import { checkEncoders, type EncoderStatus } from './export';
import { FfmpegRunner, downloadProbe, ffmpegBinaries } from './ffmpeg';
import { captureLastFrame } from './last-frame';
import { makePoster } from './poster';
import { sampleFrames, type SampleFramesResult } from './sample-frames';
import { canMakeProxy, probeAndFillAsset, makeProxy, type MediaDeriveDeps } from './proxy';
import { MediaQueue } from './queue';
import { measureQc, type QcMeasured } from '../qc/checks';
import { writeReviewSheets, type ReviewSheetsResult } from './review-sheets';

export interface MediaService {
  /** `ready` when the bundled ffmpeg was found; otherwise why not (the engine keeps playing originals). */
  status(): { available: true } | { available: false; reason: string };
  enqueueTake(projectId: string, assetId: string): void;
  /** Fills dims/mime of an image asset (imported sheets, 2.07); no poster, no proxy. */
  enqueueProbe(projectId: string, assetId: string): void;
  /** Review frames of a video take (DL-99 (2)); cached on disk. Needs the bundled ffmpeg. */
  sampleFrames(a: { videoAbs: string; framesDirAbs: string; durationMs: number; frameMs?: number; signal?: AbortSignal }): Promise<SampleFramesResult>;
  /** Free deterministic checks of a video take (V9-T03): probe, black, silence, loudness. Needs the bundled ffmpeg (optional so older test stubs stay valid). */
  runQc?(a: { videoAbs: string; signal?: AbortSignal }): Promise<QcMeasured>;
  /** Contact sheet and action strips of a video take (V9-T04); atomic, existing files reused. Optional like `runQc`. */
  writeReviewSheets?(a: { videoAbs: string; dirAbs: string; durationMs: number; momentsMs: readonly number[]; signal?: AbortSignal }): Promise<ReviewSheetsResult>;
  /** Resolves when the queue is empty (tests). */
  idle(): Promise<void>;
}

/** Export jobs (10 §7), a separate service so the many `MediaService` stubs stay unchanged. */
export interface MediaExportService {
  /** Starts a queued `export_job` in the background (10 §7); the row exists already. */
  startExport(projectId: string, jobId: string): void;
  /** Aborts a running export; false when it is not running. */
  cancelExport(projectId: string, jobId: string): boolean;
  /** Delivers a failed job's kept temp output again. */
  retryDelivery(projectId: string, jobId: string): void;
  /** Render path (E4-T03a): the size, ffmpeg arguments and paths main needs for the job; throws `invalid_request` for an unknown project or job. */
  renderTarget(projectId: string, jobId: string): Promise<RenderJobTarget>;
  renderProgress(projectId: string, jobId: string, pct: number): void;
  renderFinished(projectId: string, jobId: string, ok: boolean, message?: string): Promise<void>;
  /** Which export encoders this computer has (`checkEncoders`, 1-frame test encodes). */
  checkEncoders(): Promise<EncoderStatus[]>;
  /** Resolves when no export is running (tests). */
  idle(): Promise<void>;
}

declare module '../modules' {
  interface EngineServices {
    media: MediaService;
    mediaExport: MediaExportService;
  }
}

const PRIORITY = { probe: 0, poster: 1, lastFrame: 1, proxy: 2 } as const;

export interface MissingWork {
  id: string;
  probe: boolean;
  poster: boolean;
  proxy: boolean;
  lastFrame: boolean;
}

/**
 * 07 §11 boot scan: ready video takes still lacking work. A derived row in ANY state (including
 * `failed`) counts as done, so a failed proxy/poster is never retried automatically (Q-1-97 (3)); the
 * proxy is only wanted when a hardware encoder exists (Q-1-97 (4)).
 */
export function findMissingWork(p: OpenProject, hasProxyEncoder: boolean): MissingWork[] {
  const rows = p.tx(
    (tx) =>
      tx.sqlite
        .prepare(
          `SELECT a.id AS id, a.width IS NULL AS probe,
                  NOT EXISTS (SELECT 1 FROM asset c WHERE c.parent_asset_id = a.id AND c.role = 'poster') AS poster,
                  NOT EXISTS (SELECT 1 FROM asset c WHERE c.parent_asset_id = a.id AND c.role = 'proxy') AS proxy,
                  NOT EXISTS (SELECT 1 FROM asset c WHERE c.parent_asset_id = a.id AND c.role = 'keyframe') AS last_frame
           FROM asset a WHERE a.role = 'take' AND a.kind = 'video' AND a.state = 'ready'
           ORDER BY a.created_at, a.id`,
        )
        .all() as { id: string; probe: number; poster: number; proxy: number; last_frame: number }[],
  );
  return rows
    .map((r) => ({ id: r.id, probe: r.probe === 1, poster: r.poster === 1, proxy: r.proxy === 1 && hasProxyEncoder, lastFrame: r.last_frame === 1 }))
    .filter((r) => r.probe || r.poster || r.proxy || r.lastFrame);
}

export const mediaModule = defineModule({
  id: 'media',
  dependsOn: ['project', 'downloader'],
  init(ctx) {
    const platform = process.platform;
    const bins = ffmpegBinaries(ctx.paths.resources, platform, process.arch);
    const available = existsSync(bins.ffmpeg) && existsSync(bins.ffprobe);
    const runner = new FfmpegRunner({ process: ctx.host.process, ffmpegPath: bins.ffmpeg, ffprobePath: bins.ffprobe, platform });
    const queue = new MediaQueue({ concurrency: 2 });
    const open = new Map<string, OpenProject>();
    const exporters = new Map<string, ExportRunner>();
    const exporting = new Set<Promise<void>>();
    const unsubs = new Map<string, () => void>();
    if (available) ctx.get('downloader').setProbe(downloadProbe(runner));

    const deps = (p: OpenProject): MediaDeriveDeps => ({ runner, project: p, clock: ctx.host.clock, platform });
    // Hardware H.264 or the VP9 fallback (Q-1-104): either one means a proxy can be made.
    const hasProxyEncoder = (): Promise<boolean> => canMakeProxy(runner, platform).catch(() => false);

    const enqueueTake = async (p: OpenProject, assetId: string, need = { probe: true, poster: true, proxy: true, lastFrame: true }): Promise<void> => {
      if (!available) return;
      const group = p.id;
      const proxy = need.proxy && (await hasProxyEncoder());
      if (need.probe) queue.add({ key: `${p.id}:probe:${assetId}`, priority: PRIORITY.probe, group, run: async (signal) => void (await probeAndFillAsset(deps(p), assetId, signal)) });
      if (need.poster) queue.add({ key: `${p.id}:poster:${assetId}`, priority: PRIORITY.poster, group, run: async (signal) => void (await makePoster(deps(p), assetId, { signal })) });
      if (need.lastFrame) queue.add({ key: `${p.id}:last-frame:${assetId}`, priority: PRIORITY.lastFrame, group, run: async (signal) => void (await captureLastFrame(deps(p), assetId, { signal })) });
      if (proxy) queue.add({ key: `${p.id}:proxy:${assetId}`, priority: PRIORITY.proxy, group, run: async (signal) => void (await makeProxy(deps(p), assetId, { signal })) });
    };
    // idle() must also wait for enqueues still awaiting the encoder list.
    let pending = Promise.resolve();
    const schedule = (f: () => Promise<void>): void => void (pending = pending.then(f, f));

    const isReadyVideoTake = (p: OpenProject, assetId: string): boolean =>
      p.tx((tx) => tx.sqlite.prepare("SELECT 1 FROM asset WHERE id = ? AND role = 'take' AND kind = 'video' AND state = 'ready'").get(assetId) !== undefined);

    ctx.get('projects').onOpened((p) => {
      if (p.readOnly) return;
      open.set(p.id, p);
      unsubs.set(
        p.id,
        p.events.on('asset.updated', (e) => {
          if (e.data.state === 'ready' && isReadyVideoTake(p, e.entityId)) schedule(() => enqueueTake(p, e.entityId));
        }),
      );
      if (!available) return;
      schedule(async () => {
        const enc = await hasProxyEncoder();
        for (const m of findMissingWork(p, enc)) await enqueueTake(p, m.id, m);
      });
    });
    ctx.get('projects').onClosed((id) => {
      unsubs.get(id)?.();
      unsubs.delete(id);
      open.delete(id);
      exporters.delete(id);
      queue.cancelGroup(id);
    });

    ctx.provide('media', {
      status: () => (available ? { available: true } : { available: false, reason: `ffmpeg not found at ${bins.ffmpeg}` }),
      enqueueTake(projectId, assetId) {
        const p = open.get(projectId);
        if (p) schedule(() => enqueueTake(p, assetId));
      },
      enqueueProbe(projectId, assetId) {
        const p = open.get(projectId);
        if (p) schedule(() => enqueueTake(p, assetId, { probe: true, poster: false, proxy: false, lastFrame: false }));
      },
      sampleFrames: (a) => sampleFrames(runner, a),
      writeReviewSheets: (a) => writeReviewSheets(runner, a),
      runQc: (a) => measureQc({ runner, process: ctx.host.process, ffmpegPath: bins.ffmpeg }, a),
      idle: async () => {
        await pending;
        await queue.idle();
      },
    });
    const exporterFor = (p: OpenProject): ExportRunner => {
      let ex = exporters.get(p.id);
      if (!ex) {
        exporters.set(
          p.id,
          (ex = createExportRunner({
            project: p, runner, platform, now: () => ctx.host.clock.now(), ffmpegPath: bins.ffmpeg, timers: ctx.host.timers,
            abortRender: (exportId) => (ctx.has('hostRpc') ? ctx.get('hostRpc').call('export.abortRender', { exportId }) : undefined),
          })),
        );
      }
      return ex;
    };
    const renderRunner = (projectId: string, jobId: string): ExportRunner => {
      const ex = exporters.get(projectId);
      if (ex === undefined) throw kineError('invalid_request', `No export ${jobId} is running in project ${projectId}`, { at: ctx.host.clock.now() });
      return ex;
    };
    ctx.provide('mediaExport', {
      renderTarget: async (projectId, jobId) => renderRunner(projectId, jobId).renderTarget(jobId),
      renderProgress: (projectId, jobId, pct) => renderRunner(projectId, jobId).renderProgress(jobId, pct),
      renderFinished: async (projectId, jobId, ok, message) => renderRunner(projectId, jobId).renderFinished(jobId, ok, message),
      startExport(projectId, jobId) {
        const p = open.get(projectId);
        if (!p || !available) return;
        const ex = exporterFor(p);
        const run = ex.start(jobId).finally(() => exporting.delete(run));
        exporting.add(run);
      },
      retryDelivery(projectId, jobId) {
        const p = open.get(projectId);
        if (!p || !available) return;
        const run = exporterFor(p).retryDelivery(jobId).finally(() => exporting.delete(run));
        exporting.add(run);
      },
      cancelExport: (projectId, jobId) => exporters.get(projectId)?.cancel(jobId) ?? false,
      checkEncoders: () => checkEncoders(runner, platform),
      idle: () => Promise.all([...exporting]).then(() => undefined),
    });
  },
});

export default mediaModule;
