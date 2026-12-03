// Export job runner (10 §7, PLAN 4.03): renders the selected takes scene by scene into `<film>/tmp/export-<jobId>/`.
// The job row already exists (node-first, the command made it). Delivery to the user's folder is V16-T09.
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExportScope, KineError } from '@kine/schema';
import { KineErrorException, kineError } from '../errors';
import type { OpenProject } from '../project/service';
import { diskLevel, freeBytesAt } from '../storage/disk';
import { writeEdl, type Timeline, type TimelineFps } from './edl';
import { exportArgs, exportClipName, type ExportFormat } from './export';
import { writeFcpxml } from './fcpxml';
import { selectedTakes, type ScopeEntry, type ScopeSkip } from './export-scope';
import type { FfmpegRunner } from './ffmpeg';

export interface ExportRunnerDeps {
  project: OpenProject;
  runner: Pick<FfmpegRunner, 'run' | 'probe'>;
  platform: NodeJS.Platform;
  /** Free bytes on the film's volume; default `statfs` (10 §11 disk check before export). */
  freeBytes?: (dir: string) => Promise<number>;
  now: () => number;
}

export interface ExportRunner {
  /** Runs the queued job to a terminal state; never rejects. */
  start(jobId: string): Promise<void>;
  /** Aborts a running job; false when it is not running here. */
  cancel(jobId: string): boolean;
}

interface JobRow {
  id: string;
  kind: 'clips' | 'edl' | 'fcpxml';
  params_json: string;
  state: string;
  tmp_rel_path: string;
}
interface Params {
  scope: ExportScope;
  format: ExportFormat | 'edl' | 'fcpxml';
  skipped?: ScopeSkip[];
}

const pad = (n: number, w: number): string => String(n).padStart(w, '0');
/** Timeline clips are the takes' own files copied under the 10 §3 name (A-V16-T08-1). */
const TIMELINE_CLIP_FORMAT: ExportFormat = 'mp4_h264';

export function createExportRunner(deps: ExportRunnerDeps): ExportRunner {
  const { project, runner } = deps;
  const active = new Map<string, AbortController>();
  const freeBytes = deps.freeBytes ?? freeBytesAt;

  const read = (id: string): JobRow | undefined =>
    project.tx((tx) => tx.sqlite.prepare('SELECT id, kind, params_json, state, tmp_rel_path FROM export_job WHERE id = ?').get(id) as JobRow | undefined);

  /** One transaction: row update + `export.updated`. */
  const update = (id: string, p: { state: string; progress: number; outRel?: string | null; error?: KineError | null; params?: Params }): void => {
    const now = deps.now();
    const terminal = p.state === 'done' || p.state === 'failed' || p.state === 'cancelled';
    project.tx((tx) => {
      tx.sqlite
        .prepare(
          `UPDATE export_job SET state = ?, progress = ?, out_rel_path = COALESCE(?, out_rel_path), error_json = ?,
             params_json = COALESCE(?, params_json), updated_at = ?, finished_at = ? WHERE id = ?`,
        )
        .run(p.state, p.progress, p.outRel ?? null, p.error ? JSON.stringify(p.error) : null, p.params ? JSON.stringify(p.params) : null, now, terminal ? now : null, id);
      project.events.emit([
        { type: 'export.updated', entityId: id, data: { exportId: id, state: p.state as 'running', progress: p.progress, out_rel_path: p.outRel ?? null, error: p.error ?? null } },
      ]);
    });
  };

  async function renderClips(job: JobRow, params: Params, entries: ScopeEntry[], tmpAbs: string, signal: AbortSignal, tick: (done: number, frac: number) => void): Promise<void> {
    const format = params.format as ExportFormat;
    for (const [i, e] of entries.entries()) {
      if (signal.aborted) return;
      const inAbs = join(project.root, e.relPath);
      const probe = await runner.probe(inAbs, { signal });
      const outAbs = join(tmpAbs, exportClipName(e, format));
      const args = exportArgs(format, probe, inAbs, outAbs, deps.platform);
      const total = probe.durationMs ?? e.durationSec * 1000;
      await runner.run(args, {
        signal,
        onProgress: (p) => {
          if (p.outTimeMs !== null && total > 0) tick(i, Math.min(p.outTimeMs / total, 1));
        },
      });
      tick(i + 1, 0);
    }
    void job;
  }

  function writeTimeline(job: JobRow, params: Params, entries: ScopeEntry[], tmpAbs: string, signal: AbortSignal, tick: (done: number, frac: number) => void): void {
    const settings = project.tx((tx) => tx.sqlite.prepare('SELECT name, settings_json FROM project').get() as { name: string; settings_json: string });
    const fps = ((JSON.parse(settings.settings_json) as { timelineFps?: TimelineFps }).timelineFps ?? 24) as TimelineFps;
    const events: Timeline['events'] = [];
    for (const [i, e] of entries.entries()) {
      if (signal.aborted) return;
      const clipFile = exportClipName(e, TIMELINE_CLIP_FORMAT);
      copyFileSync(join(project.root, e.relPath), join(tmpAbs, clipFile));
      events.push({
        clipFile,
        reel: `S${pad(e.sceneOrder, 3)}${pad(e.shotOrder, 2)}${pad(e.takeOrder, 2)}`,
        durationFrames: Math.max(1, Math.round(e.durationSec * fps)),
        sceneLabel: `S${pad(e.sceneOrder, 3)}`,
      });
      tick(i + 1, 0);
    }
    const timeline: Timeline = { title: settings.name, fps, events };
    if (job.kind === 'fcpxml') writeFileSync(join(tmpAbs, `${settings.name}.fcpxml`), writeFcpxml(timeline));
    else {
      const files = writeEdl(timeline);
      files.forEach((text, n) => writeFileSync(join(tmpAbs, files.length > 1 ? `${settings.name}_${n + 1}.edl` : `${settings.name}.edl`), text));
    }
    void params;
  }

  async function run(id: string, ac: AbortController): Promise<void> {
    const job = read(id);
    if (!job || job.state !== 'queued') return;
    const tmpAbs = join(project.root, job.tmp_rel_path);
    let last = 0;
    try {
      update(id, { state: 'running', progress: 0 });
      const params = JSON.parse(job.params_json) as Params;
      const { entries, skipped } = project.tx((tx) => selectedTakes(tx.sqlite, params.scope));
      params.skipped = skipped;
      if (entries.length === 0) throw kineError('invalid_request', 'No selected takes in this scope to export');
      mkdirSync(project.root, { recursive: true });
      if (diskLevel(await freeBytes(project.root)) === 'pause') throw kineError('disk_full', 'Not enough free disk space to export');
      rmSync(tmpAbs, { recursive: true, force: true });
      mkdirSync(tmpAbs, { recursive: true });
      // Progress is monotonic and stays below 100 until the job is done.
      const tick = (done: number, frac: number): void => {
        const pct = Math.min(99, Math.floor(((done + frac) / entries.length) * 100));
        if (pct <= last) return;
        last = pct;
        project.events.emitVolatile('export.progress', id, { exportId: id, pct });
        if (frac === 0) update(id, { state: 'running', progress: pct });
      };
      if (job.kind === 'clips') await renderClips(job, params, entries, tmpAbs, ac.signal, tick);
      else writeTimeline(job, params, entries, tmpAbs, ac.signal, tick);
      if (ac.signal.aborted) throw new Error('aborted');
      project.events.emitVolatile('export.progress', id, { exportId: id, pct: 100 });
      update(id, { state: 'done', progress: 100, outRel: job.tmp_rel_path, params });
      project.tx(() =>
        project.events.emit([
          {
            type: 'notification.raised',
            entityId: id,
            data: { kind: 'export_done', title: 'Export finished', body: `${entries.length} clip${entries.length === 1 ? '' : 's'} exported`, target: { projectId: project.id } },
          },
        ]),
      );
    } catch (err) {
      rmSync(tmpAbs, { recursive: true, force: true });
      if (ac.signal.aborted) {
        update(id, { state: 'cancelled', progress: last });
        return;
      }
      const error: KineError =
        err instanceof KineErrorException ? err.kine : { code: 'internal', message: err instanceof Error ? err.message : String(err), retryable: false, at: deps.now() };
      update(id, { state: 'failed', progress: last, error });
    }
  }

  return {
    async start(jobId) {
      const ac = new AbortController();
      active.set(jobId, ac);
      try {
        await run(jobId, ac);
      } finally {
        active.delete(jobId);
      }
    },
    cancel(jobId) {
      const ac = active.get(jobId);
      if (!ac) return false;
      ac.abort();
      return true;
    },
  };
}
