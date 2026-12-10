// Export job runner (10 §7, PLAN 4.03): renders the selected takes scene by scene into `<film>/tmp/export-<jobId>/`.
// The job row already exists (node-first, the command made it). Delivery to the user's folder goes through `storage/deliver.ts` (V16-T09).
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { ExportScope, KineError } from '@kine/schema';
import { planEditorExport } from '../editor/export-plan';
import { projectFps, readEditorProject } from '../editor/store';
import { renderEditorFast } from './editor-export';
import { KineErrorException, kineError } from '../errors';
import type { OpenProject } from '../project/service';
import { deliverExport, type DeliverDeps } from '../storage/deliver';
import { diskLevel, freeBytesAt } from '../storage/disk';
import { writeEdl, type Timeline, type TimelineFps } from './edl';
import { writeCreditsText } from '../export/credits-text';
import { writeCueList } from '../export/cue-list';
import { writeSrt } from '../export/subtitles';
import { readCreditsLedger } from '../credits/ledger';
import { buildDeliverableManifest, writeDeliverableManifest } from '../export/credits';
import { readTimeline } from '../timeline/read';
import type { Timeline as FilmTimeline } from '../timeline/types';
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
  /** Test seam for the delivery step (`storage/deliver.ts`). */
  deliverDeps?: Partial<DeliverDeps>;
}

export interface ExportRunner {
  /** Runs the queued job to a terminal state; never rejects. */
  start(jobId: string): Promise<void>;
  /** Aborts a running job; false when it is not running here. */
  cancel(jobId: string): boolean;
  /** Delivers a failed job's kept temp output again (DL-101 (3)); never rejects. */
  retryDelivery(jobId: string): Promise<void>;
}

interface JobRow {
  id: string;
  kind: 'clips' | 'edl' | 'fcpxml' | 'editor';
  params_json: string;
  state: string;
  tmp_rel_path: string;
  out_dir: string | null;
}
interface Params {
  /** Absent on `editor` jobs. */
  scope?: ExportScope;
  format: ExportFormat | 'edl' | 'fcpxml';
  /** `editor` jobs: the path the command chose; the run re-plans and fails when it changed (A-E4-2). */
  path?: 'fast' | 'render';
  skipped?: ScopeSkip[];
  /** Write the SRT, cue list and credits beside the video (default true; V16-T06). Timeline-only jobs never do. */
  sidecars?: boolean;
}

/** Scope word in the delivered folder name (A-V16-T09-1). */
const scopeWord = (scope: ExportScope | undefined): string => (scope === undefined ? 'edit' : scope.kind === 'project' ? 'all' : scope.kind);
const projectBase = (name: string): string => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '_') || 'film';
const pad = (n: number, w: number): string => String(n).padStart(w, '0');
/** Timeline clips are the takes' own files copied under the 10 §3 name (A-V16-T08-1). */
const TIMELINE_CLIP_FORMAT: ExportFormat = 'mp4_h264';

export function createExportRunner(deps: ExportRunnerDeps): ExportRunner {
  const { project, runner } = deps;
  const active = new Map<string, AbortController>();
  const freeBytes = deps.freeBytes ?? freeBytesAt;

  const read = (id: string): JobRow | undefined =>
    project.tx((tx) => tx.sqlite.prepare('SELECT id, kind, params_json, state, tmp_rel_path, out_dir FROM export_job WHERE id = ?').get(id) as JobRow | undefined);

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

  /** SRT + cue list + credits text into the temp folder; the scope's scenes in film order, each scene's clock appended (V16-T06). */
  function writeSidecars(entries: ScopeEntry[], tmpAbs: string): void {
    const inVideo = new Set(entries.map((e) => e.shotId));
    const sceneIds = [...new Map(entries.map((e) => [e.sceneId, e.sceneOrder])).entries()].sort((x, y) => x[1] - y[1]).map(([id]) => id);
    const { name, tl, ledger } = project.tx((tx) => {
      const merged: FilmTimeline = { items: [], orphans: [], durationSec: 0 };
      for (const id of sceneIds) {
        const t = readTimeline(tx.sqlite, { sceneId: id });
        // Only shots that are in the video count: others drop out and later shots move up by their planned duration.
        const shots = tx.sqlite.prepare('SELECT id, duration_sec AS d FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(id) as { id: string; d: number }[];
        const shift = new Map<string, number>();
        let dropped = 0;
        let kept = 0;
        for (const sh of shots) {
          shift.set(sh.id, dropped);
          if (inVideo.has(sh.id)) kept += sh.d;
          else dropped += sh.d;
        }
        const off = merged.durationSec;
        for (const i of t.items) {
          if (!inVideo.has(i.shotId)) continue;
          const d = (shift.get(i.shotId) ?? 0) - off;
          merged.items.push({ ...i, start: i.start - d, end: i.end - d });
        }
        merged.durationSec += kept;
      }
      merged.items.sort((a, b) => a.start - b.start);
      return { name: (tx.sqlite.prepare('SELECT name FROM project').get() as { name: string }).name, tl: merged, ledger: readCreditsLedger(tx.sqlite) };
    });
    const base = projectBase(name);
    const srt = writeSrt(tl);
    if (srt !== null) writeFileSync(join(tmpAbs, `${base}.srt`), srt);
    writeFileSync(join(tmpAbs, `${base}_cues.csv`), writeCueList(tl));
    writeFileSync(join(tmpAbs, `${base}_credits.txt`), writeCreditsText(name, ledger));
  }

  /** `editor` job (A-E4-2/3): re-read the document, re-plan, cut and join. Returns 1 (one file). */
  async function runEditor(job: JobRow, params: Params, tmpAbs: string, signal: AbortSignal, setLast: (p: number) => void, getLast: () => number): Promise<number> {
    const { project: doc, fps, name, assets } = project.tx((tx) => {
      const d = readEditorProject(tx.sqlite).project;
      const rows = tx.sqlite.prepare("SELECT id, rel_path FROM asset WHERE state = 'ready'").all() as { id: string; rel_path: string }[];
      return { project: d, fps: projectFps(tx.sqlite), name: (tx.sqlite.prepare('SELECT name FROM project').get() as { name: string }).name, assets: new Map(rows.map((r) => [r.id, r.rel_path])) };
    });
    const plan = planEditorExport(doc, fps);
    if (plan.segments.length === 0 && plan.durationTicks === 0) throw kineError('invalid_request', 'timeline_changed: the timeline is empty now');
    if (plan.path !== params.path) throw kineError('invalid_request', `timeline_changed: the export path is now ${plan.path}`);
    if (plan.path === 'render') throw kineError('invalid_request', 'Render path arrives in E4-T03');
    mkdirSync(project.root, { recursive: true });
    if (diskLevel(await freeBytes(project.root)) === 'pause') throw kineError('disk_full', 'Not enough free disk space to export');
    rmSync(tmpAbs, { recursive: true, force: true });
    mkdirSync(tmpAbs, { recursive: true });
    const total = plan.segments.length + 1;
    const tick = (done: number, frac: number): void => {
      const pct = Math.min(99, Math.floor(((done + frac) / total) * 100));
      if (pct <= getLast()) return;
      setLast(pct);
      project.events.emitVolatile('export.progress', job.id, { exportId: job.id, pct });
      if (frac === 0) update(job.id, { state: 'running', progress: pct });
    };
    const assetAbs = (assetId: string): string => {
      const rel = assets.get(assetId);
      if (rel === undefined) throw kineError('invalid_request', `timeline_changed: asset ${assetId} is not ready`);
      return join(project.root, rel);
    };
    await renderEditorFast({ runner, platform: deps.platform, assetAbs, base: projectBase(name) }, plan, fps, tmpAbs, params.format as ExportFormat, signal, tick);
    return 1;
  }

  async function run(id: string, ac: AbortController): Promise<void> {
    const job = read(id);
    if (!job || job.state !== 'queued') return;
    const tmpAbs = join(project.root, job.tmp_rel_path);
    let last = 0;
    let count = 0;
    const params = JSON.parse(job.params_json) as Params;
    try {
      update(id, { state: 'running', progress: 0 });
      if (job.kind === 'editor') {
        count = await runEditor(job, params, tmpAbs, ac.signal, (p) => (last = p), () => last);
        if (ac.signal.aborted) throw new Error('aborted');
        await deliver(job, params, count, last);
        return;
      }
      const { entries, skipped } = project.tx((tx) => selectedTakes(tx.sqlite, params.scope as ExportScope));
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
      if (job.kind === 'clips') {
        await renderClips(job, params, entries, tmpAbs, ac.signal, tick);
        if (params.sidecars !== false && !ac.signal.aborted) writeSidecars(entries, tmpAbs);
      }
      else writeTimeline(job, params, entries, tmpAbs, ac.signal, tick);
      if (ac.signal.aborted) throw new Error('aborted');
      count = entries.length;
    } catch (err) {
      rmSync(tmpAbs, { recursive: true, force: true });
      if (ac.signal.aborted) {
        update(id, { state: 'cancelled', progress: last });
        return;
      }
      update(id, { state: 'failed', progress: last, error: toError(err) });
      return;
    }
    await deliver(job, params, count, last);
  }

  const toError = (err: unknown): KineError =>
    err instanceof KineErrorException ? err.kine : { code: 'internal', message: err instanceof Error ? err.message : String(err), retryable: false, at: deps.now() };

  /** Rewrites deliverable/manifest.json after a delivered clips export (V11-T03); a failure never fails the delivered export. */
  function refreshManifest(): void {
    try {
      const m = project.tx((tx) => buildDeliverableManifest(tx.sqlite, (tx.sqlite.prepare('SELECT name FROM project').get() as { name: string }).name, deps.now()));
      writeDeliverableManifest(project.root, m);
    } catch {
      // The manifest can be rewritten with credits.writeManifest.
    }
  }

  /** Moves `tmp/export-<id>` to the job's destination; a failure keeps the temp output for a retry (DL-101 (3)). */
  async function deliver(job: JobRow, params: Params, count: number, progress: number): Promise<void> {
    const id = job.id;
    try {
      if (job.out_dir === null) throw kineError('export_destination_missing', 'Choose an export folder', { at: deps.now() });
      const filmSlug = basename(project.root);
      const { path } = await deliverExport(
        { sourceDir: join(project.root, job.tmp_rel_path), destination: job.out_dir, filmSlug, scope: scopeWord(params.scope), now: deps.now() },
        deps.deliverDeps,
      );
      project.events.emitVolatile('export.progress', id, { exportId: id, pct: 100 });
      update(id, { state: 'done', progress: 100, outRel: path, params });
      if (job.kind === 'clips') refreshManifest();
      const body = job.kind === 'editor' ? 'Film exported' : `${count} clip${count === 1 ? '' : 's'} exported`;
      project.tx(() =>
        project.events.emit([
          {
            type: 'notification.raised',
            entityId: id,
            data: { kind: 'export_done', title: 'Export finished', body, target: { projectId: project.id } },
          },
        ]),
      );
    } catch (err) {
      update(id, { state: 'failed', progress, error: toError(err) });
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
    async retryDelivery(jobId) {
      const job = read(jobId);
      if (!job || job.state !== 'failed' || !existsSync(join(project.root, job.tmp_rel_path))) return;
      const params = JSON.parse(job.params_json) as Params;
      const count = job.kind === 'editor' || params.scope === undefined ? 1 : project.tx((tx) => selectedTakes(tx.sqlite, params.scope!).entries.length);
      update(jobId, { state: 'running', progress: 99 });
      await deliver(job, params, count, 99);
    },
    cancel(jobId) {
      const ac = active.get(jobId);
      if (!ac) return false;
      ac.abort();
      return true;
    },
  };
}
