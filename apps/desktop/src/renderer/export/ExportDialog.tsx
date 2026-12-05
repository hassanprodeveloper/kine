// Export dialog (PLAN 4.06, DL-101 (1), (3), W26): opened by the Film node footer. Layout is Unspecified (U15, A-V16-T03-3):
// nearest pattern `sheets/Dialog` with `k-*` classes. Opening runs nothing; Export sends `export.takes` / `export.timeline`.
// Progress comes from the volatile `export.progress` tick (store) and the persisted `export.updated` event (project stream).
import { useEffect, useRef, useState } from 'react';
import type { CommandMap, Event, QueryMap } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Dialog } from '../sheets/Dialog';
import { Progress } from '../ui';

export type ExportMode = 'clips' | 'timeline';
export type ScopeKind = 'project' | 'scenes' | 'selection';
export type ClipFormat = 'mp4_h264' | 'mp4_h265' | 'mov_prores_422' | 'mov_prores_422_hq';
export type TimelineFormat = 'edl' | 'fcpxml';
export type ExportClient = Pick<KineClient, 'command' | 'query' | 'subscribe'>;
type FormatRow = QueryMap['export.formats']['result']['formats'][number];

export const CLIP_FORMATS: readonly { id: ClipFormat; label: string }[] = [
  { id: 'mp4_h264', label: 'MP4 H.264' },
  { id: 'mp4_h265', label: 'MP4 H.265' },
  { id: 'mov_prores_422', label: 'MOV ProRes 422' },
  { id: 'mov_prores_422_hq', label: 'MOV ProRes 422 HQ' },
];
export const TIMELINE_FORMATS: readonly { id: TimelineFormat; label: string }[] = [
  { id: 'edl', label: 'EDL' },
  { id: 'fcpxml', label: 'FCPXML' },
];
export const UNAVAILABLE = 'Not available on this computer';

export interface SceneChoice {
  id: string;
  no: string;
  title: string;
}

/** The wire scope; null while a scene or selection scope has nothing picked. */
export function buildScope(kind: ScopeKind, sceneIds: readonly string[], cardId: string | null): CommandMap['export.takes']['payload']['scope'] | null {
  if (kind === 'project') return { kind: 'project' };
  if (kind === 'scenes') return sceneIds.length > 0 ? { kind: 'scenes', sceneIds: [...sceneIds] } : null;
  return cardId === null ? null : { kind: 'selection', cardIds: [cardId] };
}

/** The first format of the list this computer can write, or null. */
export function firstAvailable<T extends string>(list: readonly { id: T }[], rows: readonly FormatRow[]): T | null {
  return list.find((f) => rows.find((r) => r.format === f.id)?.available !== false)?.id ?? null;
}

/** The formats this computer can write. `export.formats` is an app-stream query; a failed query gives no rows (every format then counts as writable and the engine judges it on Export). */
export function loadFormats(client: Pick<ExportClient, 'query'>): Promise<readonly FormatRow[]> {
  return client.query('export.formats', {}, 'app').then((r) => r?.formats ?? [], () => []);
}

export interface StartArgs {
  mode: ExportMode;
  scope: NonNullable<ReturnType<typeof buildScope>>;
  format: ClipFormat | TimelineFormat;
  destination: string | null;
}

/** Sends the one start command; the destination is omitted when none is remembered (the engine then falls back). */
export function startExport(client: ExportClient, a: StartArgs, stream: `project:${string}`): Promise<{ exportId: string }> {
  const dest = a.destination === null ? {} : { destination: a.destination };
  return a.mode === 'clips'
    ? client.command('export.takes', { scope: a.scope, format: a.format as ClipFormat, ...dest }, stream)
    : client.command('export.timeline', { scope: a.scope, format: a.format as TimelineFormat, ...dest }, stream);
}

/** Change…: the new path, or the old one when the picker is cancelled. */
export async function changeDestination(client: ExportClient, current: string | null): Promise<string | null> {
  const r = await client.command('export.chooseDestination', {});
  return r?.path ?? current;
}

/** Retry: re-delivers the rendered output to the folder shown; no destination is sent when none is known. */
export function retryDelivery(client: ExportClient, exportId: string, destination: string | null, stream: `project:${string}`): Promise<unknown> {
  return client.command('export.retryDelivery', { exportId, ...(destination === null ? {} : { destination }) }, stream);
}

export type Phase = 'form' | 'running' | 'done' | 'failed' | 'cancelled';
export interface JobView {
  phase: Phase;
  pct: number;
  error: { code: string; message: string } | null;
}

/** Folds one `export.updated` payload into the job view. */
export function jobFromUpdate(u: { state: string; progress: number; error: { code: string; message: string } | null }): JobView {
  const phase: Phase = u.state === 'done' ? 'done' : u.state === 'failed' ? 'failed' : u.state === 'cancelled' ? 'cancelled' : 'running';
  return { phase, pct: u.progress, error: u.error };
}

/** A delivery failure can be retried (DL-101 (3)). */
export const isDeliveryFailure = (e: JobView['error']): boolean => e !== null && e.code.startsWith('export_destination_');

export interface ExportDialogViewProps {
  mode: ExportMode;
  scenes: readonly SceneChoice[];
  hasSelection: boolean;
  formats: readonly FormatRow[];
  scopeKind: ScopeKind;
  sceneIds: readonly string[];
  format: string;
  fps: number;
  destination: string | null;
  job: JobView;
  busy?: boolean;
  onScope?(k: ScopeKind): void;
  onScene?(id: string): void;
  onFormat?(f: string): void;
  onChange?(): void;
  onExport?(): void;
  onCancel?(): void;
  onReveal?(): void;
  onRetry?(): void;
  onClose?(): void;
}

export function ExportDialogView(p: ExportDialogViewProps) {
  const list: readonly { id: string; label: string }[] = p.mode === 'clips' ? CLIP_FORMATS : TIMELINE_FORMATS;
  const running = p.job.phase === 'running';
  const scope = buildScope(p.scopeKind, p.sceneIds, p.hasSelection ? 'x' : null);
  const form = p.job.phase === 'form';
  return (
    <div data-testid="export-dialog" data-mode={p.mode} data-phase={p.job.phase}>
      <p className="k-dialog__text">{p.mode === 'clips' ? 'Export the selected takes as video files.' : 'Export the cut as an editing timeline.'}</p>
      {form ? (
        <>
          <div className="k-field">
            <label className="k-field__label" htmlFor="export-scope">Scope</label>
            <select id="export-scope" className="k-sel" value={p.scopeKind} onChange={(e) => p.onScope?.(e.target.value as ScopeKind)}>
              <option value="project">Whole film</option>
              <option value="scenes">Scenes</option>
              <option value="selection" disabled={!p.hasSelection}>Selection</option>
            </select>
          </div>
          {p.scopeKind === 'scenes' ? (
            <div className="k-field" role="group" aria-label="Scenes">
              {p.scenes.map((s) => (
                <label key={s.id} className="k-field__help">
                  <input type="checkbox" checked={p.sceneIds.includes(s.id)} onChange={() => p.onScene?.(s.id)} /> {s.no} {s.title}
                </label>
              ))}
            </div>
          ) : null}
          <div className="k-field">
            <label className="k-field__label" htmlFor="export-format">Format</label>
            <select id="export-format" className="k-sel" value={p.format} onChange={(e) => p.onFormat?.(e.target.value)}>
              {list.map((f) => {
                const off = p.formats.find((r) => r.format === f.id)?.available === false;
                return (
                  <option key={f.id} value={f.id} disabled={off}>
                    {off ? `${f.label} · ${UNAVAILABLE}` : f.label}
                  </option>
                );
              })}
            </select>
          </div>
          {p.mode === 'timeline' ? (
            <div className="k-field">
              <label className="k-field__label" htmlFor="export-fps">Timeline fps</label>
              <select id="export-fps" className="k-sel" value={p.fps} disabled>
                {[24, 25, 30].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
          ) : null}
        </>
      ) : null}
      <div className="k-field">
        <span className="k-field__label">Destination</span>
        <div className="k-field__help" data-testid="export-destination">{p.destination ?? 'Not chosen yet'}</div>
        {form || (p.job.phase === 'failed' && isDeliveryFailure(p.job.error)) ? (
          <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={p.onChange}>Change…</button>
        ) : null}
      </div>
      {running ? <Progress value={p.job.pct} label="Export progress" /> : null}
      {p.job.phase === 'done' ? <Progress value={100} tone="success" label="Export done" /> : null}
      {p.job.phase === 'failed' && p.job.error !== null ? <div role="alert" className="k-field__help k-field--error">{p.job.error.message}</div> : null}
      {p.job.phase === 'cancelled' ? <div className="k-field__help">Export cancelled.</div> : null}
      <div className="k-dialog__actions">
        {running ? <button type="button" className="k-btn k-btn--ghost" onClick={p.onCancel}>Cancel</button> : null}
        {p.job.phase === 'done' ? <button type="button" className="k-btn k-btn--secondary" onClick={p.onReveal}>Reveal</button> : null}
        {p.job.phase === 'failed' && isDeliveryFailure(p.job.error) ? <button type="button" className="k-btn k-btn--secondary" onClick={p.onRetry}>Retry</button> : null}
        {running ? null : <button type="button" className="k-btn k-btn--ghost" onClick={p.onClose}>{form ? 'Cancel' : 'Close'}</button>}
        {form ? (
          <button type="button" className="k-btn k-btn--primary" disabled={scope === null || p.busy === true || p.format === '' || p.destination === null} onClick={p.onExport}>Export</button>
        ) : null}
      </div>
    </div>
  );
}

export interface ExportDialogProps {
  mode: ExportMode;
  projectId: string;
  scenes: readonly SceneChoice[];
  /** The selected card, when one is selected on the canvas. */
  selectedCardId?: string | null;
  /** The remembered destination (app setting `lastExportDir`). */
  destination: string | null;
  fps?: number;
  /** The bridge; the live app passes none (the shared client), a test or fixture passes a stub. */
  client?: ExportClient;
  onClose(): void;
}

export function ExportDialog({ mode, projectId, scenes, selectedCardId = null, destination: initialDest, fps = 24, client = getKine(), onClose }: ExportDialogProps) {
  const stream: `project:${string}` = `project:${projectId}`;
  const [formats, setFormats] = useState<readonly FormatRow[]>([]);
  const [scopeKind, setScopeKind] = useState<ScopeKind>('project');
  const [sceneIds, setSceneIds] = useState<string[]>([]);
  const [format, setFormat] = useState<string>('');
  const [destination, setDestination] = useState<string | null>(initialDest);
  const [job, setJob] = useState<JobView>({ phase: 'form', pct: 0, error: null });
  const [exportId, setExportId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idRef = useRef<string | null>(null);
  const unsub = useRef<(() => void) | null>(null);
  const tick = useKine((s) => (exportId === null ? undefined : (s.progress[`export.progress:${exportId}`] as { pct: number } | undefined)));

  // Formats are queried on open (a query, nothing runs); the first writable one is preselected.
  useEffect(() => {
    let live = true;
    void loadFormats(client).then((rows) => {
      if (!live) return;
      setFormats(rows);
      setFormat((cur) => cur || (firstAvailable(mode === 'clips' ? CLIP_FORMATS : TIMELINE_FORMATS, rows) ?? ''));
    });
    return () => {
      live = false;
      unsub.current?.();
    };
  }, []);

  const onFrame = (events: Event[]): void => {
    for (const ev of events) {
      if (ev.type !== 'export.updated') continue;
      const u = ev.data as Parameters<typeof jobFromUpdate>[0] & { exportId: string };
      if (idRef.current === null || u.exportId !== idRef.current) continue;
      setJob(jobFromUpdate(u));
    }
  };
  const start = (): void => {
    const scope = buildScope(scopeKind, sceneIds, selectedCardId);
    if (scope === null || format === '') return;
    setBusy(true);
    setError(null);
    unsub.current = client.subscribe(stream, null, (f) => onFrame(f.events));
    startExport(client, { mode, scope, format: format as ClipFormat, destination }, stream).then(
      (r) => {
        idRef.current = r.exportId;
        setExportId(r.exportId);
        setJob({ phase: 'running', pct: 0, error: null });
        setBusy(false);
      },
      (e: unknown) => {
        unsub.current?.();
        setBusy(false);
        setError(e instanceof Error ? e.message : 'Could not start the export');
      },
    );
  };
  const act = (type: 'export.cancel' | 'export.reveal'): void => {
    if (exportId !== null) client.command(type, { exportId }, stream).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed'));
  };
  const retry = (): void => {
    if (exportId === null) return;
    setJob({ phase: 'running', pct: 0, error: null });
    retryDelivery(client, exportId, destination, stream).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed'));
  };
  const shown: JobView = job.phase === 'running' && tick !== undefined ? { ...job, pct: Math.max(job.pct, tick.pct) } : job;
  return (
    <Dialog title={mode === 'clips' ? 'Export clips' : 'Export timeline'} onClose={onClose} width={460}>
      <ExportDialogView
        mode={mode}
        scenes={scenes}
        hasSelection={selectedCardId !== null}
        formats={formats}
        scopeKind={scopeKind}
        sceneIds={sceneIds}
        format={format}
        fps={fps}
        destination={destination}
        job={shown}
        busy={busy}
        onScope={setScopeKind}
        onScene={(id) => setSceneIds((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))}
        onFormat={setFormat}
        onChange={() => void changeDestination(client, destination).then(setDestination, () => undefined)}
        onExport={start}
        onCancel={() => act('export.cancel')}
        onReveal={() => act('export.reveal')}
        onRetry={retry}
        onClose={onClose}
      />
      {error !== null ? <div role="alert" className="k-field__help k-field--error">{error}</div> : null}
    </Dialog>
  );
}
