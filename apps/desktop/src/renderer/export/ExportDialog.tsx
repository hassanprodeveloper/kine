// Export dialog (PLAN 4.06, DL-101 (1), (3), W26): opened by the Film node footer. Layout is Unspecified (U15, A-V16-T03-3):
// nearest pattern `sheets/Dialog` with `k-*` classes. Opening runs nothing; Export sends `export.takes` / `export.timeline`.
// Progress comes from the volatile `export.progress` tick (store) and the persisted `export.updated` event (project stream).
import { useEffect, useRef, useState } from 'react';
import type { CommandMap, EditorProject, Event, ExportRenderApi, QueryMap } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import { getKine } from '../kine';
import { runEditorRender } from '../editor/export/run-render';
import { useKine } from '../store';
import { Dialog } from '../sheets/Dialog';
import styles from './ExportDialog.module.css';
import { Button, Checkbox, ProgressBar, Radio, RadioGroup, Select, SelectItem, FormMessage } from '../ui/kit';

export type ExportMode = 'clips' | 'timeline' | 'editor';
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
  /** Unused in editor mode (the whole edited timeline is exported). */
  scope: NonNullable<ReturnType<typeof buildScope>> | null;
  format: ClipFormat | TimelineFormat;
  destination: string | null;
}

/** Sends the one start command; the destination is omitted when none is remembered (the engine then falls back). */
export function startExport(client: ExportClient, a: StartArgs, stream: `project:${string}`): Promise<{ exportId: string; path?: 'fast' | 'render' }> {
  const dest = a.destination === null ? {} : { destination: a.destination };
  if (a.mode === 'editor') return client.command('export.editor', { format: a.format as ClipFormat, ...dest }, stream);
  if (a.scope === null) return Promise.reject(new Error('Pick what to export'));
  return a.mode === 'clips'
    ? client.command('export.takes', { scope: a.scope, format: a.format as ClipFormat, ...dest }, stream)
    : client.command('export.timeline', { scope: a.scope, format: a.format as TimelineFormat, ...dest }, stream);
}

/** Starts the render path for an editor export; `abort` is Cancel (the engine's job is cancelled by `export.cancel`). */
export function beginRender(a: { api: ExportRenderApi; projectId: string; exportId: string; project: EditorProject }): { abort(): void; done: Promise<'done' | 'cancelled'> } {
  const ctl = new AbortController();
  return { abort: () => ctl.abort(), done: runEditorRender({ ...a, signal: ctl.signal }) };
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
  const editor = p.mode === 'editor';
  const list: readonly { id: string; label: string }[] = p.mode === 'timeline' ? TIMELINE_FORMATS : CLIP_FORMATS;
  const running = p.job.phase === 'running';
  const scope = buildScope(p.scopeKind, p.sceneIds, p.hasSelection ? 'x' : null);
  const form = p.job.phase === 'form';
  const items = list.map((f) => {
    const off = p.formats.find((r) => r.format === f.id)?.available === false;
    return { id: f.id, off, text: off ? `${f.label} · ${UNAVAILABLE}` : f.label };
  });
  return (
    <div className={styles['view']} data-testid="export-dialog" data-mode={p.mode} data-phase={p.job.phase}>
      <p className="k-dialog__text">{editor ? 'Export the edited timeline as one video file.' : p.mode === 'clips' ? 'Export the selected takes as video files.' : 'Export the cut as an editing timeline.'}</p>
      {form ? (
        <>
          {editor ? null : (
          <div className={styles['field']}>
            <RadioGroup label="Scope" orientation="horizontal" value={p.scopeKind} onChange={(v) => p.onScope?.(v as ScopeKind)}>
              <Radio value="project">Whole film</Radio>
              <Radio value="scenes">Scenes</Radio>
              <Radio value="selection" isDisabled={!p.hasSelection}>Selection</Radio>
            </RadioGroup>
          </div>
          )}
          {!editor && p.scopeKind === 'scenes' ? (
            <div className={styles['field']} role="group" aria-label="Scenes">
              {p.scenes.map((s) => (
                <Checkbox key={s.id} isSelected={p.sceneIds.includes(s.id)} onChange={() => p.onScene?.(s.id)}>{`${s.no} ${s.title}`}</Checkbox>
              ))}
            </div>
          ) : null}
          <div className={styles['field']}>
            <Select
              label="Format"
              selectedKey={p.format === '' ? null : p.format}
              onSelectionChange={(k) => p.onFormat?.(String(k))}
              disabledKeys={items.filter((f) => f.off).map((f) => f.id)}
              items={items}
            >
              {(f) => <SelectItem id={f.id} textValue={f.text}>{f.text}</SelectItem>}
            </Select>
          </div>
          {p.mode === 'timeline' ? (
            <div className={styles['field']}>
              <Select label="Timeline fps" isDisabled selectedKey={String(p.fps)} items={[24, 25, 30].map((n) => ({ id: String(n) }))}>
                {(n) => <SelectItem id={n.id}>{n.id}</SelectItem>}
              </Select>
            </div>
          ) : null}
        </>
      ) : null}
      <div className={styles['field']}>
        <span className="k-field__label">Destination</span>
        <div className="k-field__help" data-testid="export-destination">{p.destination ?? 'Not chosen yet'}</div>
        {form || (p.job.phase === 'failed' && isDeliveryFailure(p.job.error)) ? (
          <Button variant="secondary" size="sm" onPress={p.onChange}>Change…</Button>
        ) : null}
      </div>
      {running ? <ProgressBar value={p.job.pct} label="Export progress" /> : null}
      {p.job.phase === 'done' ? <ProgressBar value={100} tone="success" label="Export done" /> : null}
      {p.job.phase === 'failed' && p.job.error !== null ? <FormMessage>{p.job.error.message}</FormMessage> : null}
      {p.job.phase === 'cancelled' ? <div className="k-field__help">Export cancelled.</div> : null}
      <div className="k-dialog__actions">
        {running ? <Button variant="quiet" onPress={p.onCancel}>Cancel</Button> : null}
        {p.job.phase === 'done' ? <Button variant="secondary" onPress={p.onReveal}>Reveal</Button> : null}
        {p.job.phase === 'failed' && isDeliveryFailure(p.job.error) ? <Button variant="secondary" onPress={p.onRetry}>Retry</Button> : null}
        {running ? null : <Button variant="quiet" onPress={p.onClose}>{form ? 'Cancel' : 'Close'}</Button>}
        {form ? (
          <Button variant="primary" isDisabled={(!editor && scope === null) || p.busy === true || p.format === '' || p.destination === null} onPress={p.onExport}>Export</Button>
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
  /** Editor mode: the editor document at the moment of Export (the render path draws it). */
  editorProject?: EditorProject;
  /** Editor mode, when `window.kine.exportRender` is absent (fixtures, tests). */
  renderApi?: ExportRenderApi;
  /** The bridge; the live app passes none (the shared client), a test or fixture passes a stub. */
  client?: ExportClient;
  onClose(): void;
}

export function ExportDialog({ mode, projectId, scenes, selectedCardId = null, destination: initialDest, fps = 24, editorProject, renderApi, client = getKine(), onClose }: ExportDialogProps) {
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
  const abortRef = useRef<{ abort(): void } | null>(null);
  const unsub = useRef<(() => void) | null>(null);
  const tick = useKine((s) => (exportId === null ? undefined : (s.progress[`export.progress:${exportId}`] as { pct: number } | undefined)));

  // Formats are queried on open (a query, nothing runs); the first writable one is preselected.
  useEffect(() => {
    let live = true;
    void loadFormats(client).then((rows) => {
      if (!live) return;
      setFormats(rows);
      setFormat((cur) => cur || (firstAvailable(mode === 'timeline' ? TIMELINE_FORMATS : CLIP_FORMATS, rows) ?? ''));
    });
    return () => {
      live = false;
      abortRef.current?.abort();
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
  /** The render path (A-E4-2): the renderer draws the frames while the engine's job shows progress. */
  const render = (id: string): void => {
    const api = window.kine?.exportRender ?? renderApi;
    if (api === undefined || editorProject === undefined) {
      setError('Rendering is not available here');
      return;
    }
    const run = beginRender({ api, projectId, exportId: id, project: editorProject });
    abortRef.current = run;
    run.done.catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not render the film'));
  };
  const start = (): void => {
    const scope = buildScope(scopeKind, sceneIds, selectedCardId);
    if ((mode !== 'editor' && scope === null) || format === '') return;
    setBusy(true);
    setError(null);
    unsub.current = client.subscribe(stream, null, (f) => onFrame(f.events));
    startExport(client, { mode, scope, format: format as ClipFormat, destination }, stream).then(
      (r) => {
        idRef.current = r.exportId;
        setExportId(r.exportId);
        setJob({ phase: 'running', pct: 0, error: null });
        setBusy(false);
        if (mode === 'editor' && r.path === 'render') render(r.exportId);
      },
      (e: unknown) => {
        unsub.current?.();
        setBusy(false);
        setError(e instanceof Error ? e.message : 'Could not start the export');
      },
    );
  };
  const act = (type: 'export.cancel' | 'export.reveal'): void => {
    if (type === 'export.cancel') abortRef.current?.abort();
    if (exportId !== null) client.command(type, { exportId }, stream).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed'));
  };
  const retry = (): void => {
    if (exportId === null) return;
    setJob({ phase: 'running', pct: 0, error: null });
    retryDelivery(client, exportId, destination, stream).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed'));
  };
  const shown: JobView = job.phase === 'running' && tick !== undefined ? { ...job, pct: Math.max(job.pct, tick.pct) } : job;
  return (
    <Dialog title={mode === 'editor' ? 'Export film' : mode === 'clips' ? 'Export clips' : 'Export timeline'} onClose={onClose} width={460} dirty={shown.phase === 'running'}>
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
      {error !== null ? <FormMessage>{error}</FormMessage> : null}
    </Dialog>
  );
}
