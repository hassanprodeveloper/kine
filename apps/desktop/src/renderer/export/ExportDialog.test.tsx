// Export dialog (V16-T03): the logic runs against a stubbed bridge; the view is checked as markup (no DOM in renderer unit tests).
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { EditorProject, ExportRenderApi } from '@kine/schema';
import { FilmNodeView } from '../canvas/design/FilmNodeView';
import { runEditorRender } from '../editor/export/run-render';
import { beginRender, buildScope, changeDestination, loadFormats, ExportDialogView, firstAvailable, isDeliveryFailure, jobFromUpdate, retryDelivery, startExport, CLIP_FORMATS, type ExportClient, type ExportDialogViewProps } from './ExportDialog';

vi.mock('../editor/export/run-render', () => ({ runEditorRender: vi.fn() }));

const stub = (answers: Record<string, unknown> = {}) => {
  const sent: { type: string; payload: unknown }[] = [];
  const client = { command: (type: string, payload: unknown) => (sent.push({ type, payload }), Promise.resolve(answers[type] ?? {})), query: () => Promise.resolve({ formats: [] }), subscribe: () => () => undefined } as unknown as ExportClient;
  return { client, sent };
};
const formats = [{ format: 'mp4_h264' as const, available: false }, { format: 'mp4_h265' as const, available: true }, { format: 'mov_prores_422_hq' as const, available: false }];
const view = (o: Partial<ExportDialogViewProps> = {}) =>
  renderToStaticMarkup(createElement(ExportDialogView, { mode: 'clips', scenes: [], hasSelection: false, formats, scopeKind: 'project', sceneIds: [], format: 'mp4_h265', fps: 24, destination: '/out', job: { phase: 'form', pct: 0, error: null }, ...o }));

describe('Export dialog', () => {
  it('both Film footer buttons expose handlers the node can wire', () => {
    const html = renderToStaticMarkup(createElement(FilmNodeView, { sub: '', badge: { tone: 'brand', icon: 'loader', label: 'x' }, rows: [], onExportClips: () => undefined, onExportTimeline: () => undefined } as never));
    expect(html).toContain('Export clips');
    expect(html).toContain('Export timeline');
  });

  it('a disabled format cannot be picked and says why; the first writable one is preselected', () => {
    expect(view()).toMatch(/<option value="mp4_h264">MP4 H\.264 · Not available on this computer<\/option>/);
    expect(view()).toMatch(/<option value="mp4_h265" selected="">MP4 H\.265<\/option>/);
    expect(firstAvailable(CLIP_FORMATS, formats)).toBe('mp4_h265');
    expect(firstAvailable(CLIP_FORMATS, CLIP_FORMATS.map((f) => ({ format: f.id, available: false })))).toBeNull();
  });

  it('asks for the formats on the app stream (the query is app-scoped); a failed query gives no rows', async () => {
    const asked: string[] = [];
    const ok = { query: (_t: string, _p: unknown, stream: string) => (asked.push(stream), Promise.resolve({ formats })) } as unknown as ExportClient;
    expect(await loadFormats(ok)).toEqual(formats);
    expect(asked).toEqual(['app']);
    const bad = { query: () => Promise.reject(new Error('x')) } as unknown as ExportClient;
    expect(await loadFormats(bad)).toEqual([]);
  });

  it('timeline mode lists EDL and FCPXML and the 24/25/30 fps', () => {
    const html = view({ mode: 'timeline', format: 'edl' });
    expect(html).toContain('FCPXML');
    expect(html).toMatch(/<option value="24" selected="">24<\/option><option value="25">25<\/option><option value="30">30/);
    expect(html).toMatch(/<select tabindex="-1" disabled="">/);
    expect(html).not.toContain('MP4 H.264');
  });

  it('Change… shows the returned path; a cancelled picker keeps the old one', async () => {
    const a = stub({ 'export.chooseDestination': { path: '/new' } });
    expect(await changeDestination(a.client, '/old')).toBe('/new');
    expect(a.sent).toEqual([{ type: 'export.chooseDestination', payload: {} }]);
    expect(await changeDestination(stub({ 'export.chooseDestination': { path: null } }).client, '/old')).toBe('/old');
    expect(view({ destination: '/new' })).toContain('/new');
  });

  it('Export sends export.takes / export.timeline with scope, format and destination; nothing is sent before', async () => {
    const { client, sent } = stub({ 'export.takes': { exportId: 'e1' } });
    expect(sent).toEqual([]);
    const scope = buildScope('scenes', ['s1'], null)!;
    expect(await startExport(client, { mode: 'clips', scope, format: 'mp4_h265', destination: '/out' }, 'project:p')).toEqual({ exportId: 'e1' });
    await startExport(client, { mode: 'timeline', scope: { kind: 'project' }, format: 'edl', destination: null }, 'project:p');
    expect(sent).toEqual([
      { type: 'export.takes', payload: { scope: { kind: 'scenes', sceneIds: ['s1'] }, format: 'mp4_h265', destination: '/out' } },
      { type: 'export.timeline', payload: { scope: { kind: 'project' }, format: 'edl' } },
    ]);
    expect(buildScope('scenes', [], null)).toBeNull();
    expect(buildScope('selection', [], 'c1')).toEqual({ kind: 'selection', cardIds: ['c1'] });
  });

  it('progress renders from events; Cancel while running, Reveal when done, Retry on a delivery failure', () => {
    const running = jobFromUpdate({ state: 'running', progress: 42, error: null });
    expect(running).toEqual({ phase: 'running', pct: 42, error: null });
    const html = view({ job: running });
    expect(html).toContain('aria-valuenow="42"');
    expect(html).toContain('>Cancel<');
    expect(html).not.toContain('>Reveal<');
    expect(view({ job: jobFromUpdate({ state: 'done', progress: 100, error: null }) })).toContain('>Reveal<');
    const err = { code: 'export_destination_unwritable', message: "Can't write", retryable: true, at: 1 };
    expect(isDeliveryFailure(err)).toBe(true);
    expect(view({ job: jobFromUpdate({ state: 'failed', progress: 100, error: err }) })).toContain('>Retry<');
    const other = { ...err, code: 'internal' };
    expect(view({ job: jobFromUpdate({ state: 'failed', progress: 100, error: other }) })).not.toContain('>Retry<');
  });

  it('Export is disabled while no destination is known, enabled with one', () => {
    const none = view({ destination: null });
    expect(none).toContain('Not chosen yet');
    expect(none).toMatch(/<button[^>]*disabled=""[^>]*>Export<\/button>/);
    expect(view({ destination: '/out' })).not.toMatch(/<button[^>]*disabled=""[^>]*>Export<\/button>/);
  });

  it('Scope is a radio group (Selection disabled without a selection); scenes are checkboxes', () => {
    const html = view({ scenes: [{ id: 's1', no: 'S01', title: 'Kitchen' }], scopeKind: 'scenes' });
    expect(html).toMatch(/type="radio"[^>]*value="project"/);
    expect(html).toMatch(/<input[^>]*type="radio"[^>]*disabled=""[^>]*value="selection"/);
    expect(view({ hasSelection: true })).not.toMatch(/disabled=""[^>]*value="selection"/);
    expect(html).toMatch(/role="group" aria-label="Scenes"/);
    expect(html).toMatch(/type="checkbox"/);
    expect(html).toContain('S01 Kitchen');
  });

  it('after a delivery failure Change… sits beside Retry; Retry sends the picked folder, none after a cancelled pick', async () => {
    const err = { code: 'export_destination_missing', message: 'Export folder not found', retryable: true, at: 1 };
    const failed = view({ job: jobFromUpdate({ state: 'failed', progress: 100, error: err }) });
    expect(failed).toContain('>Change…<');
    expect(failed).toContain('>Retry<');
    expect(view({ job: jobFromUpdate({ state: 'failed', progress: 100, error: { ...err, code: 'internal' } }) })).not.toContain('>Change…<');
    const a = stub({ 'export.chooseDestination': { path: '/picked' } });
    const dest = await changeDestination(a.client, '/old');
    expect(view({ destination: dest }) ).toContain('/picked');
    await retryDelivery(a.client, 'e1', dest, 'project:p');
    const b = stub({ 'export.chooseDestination': { path: null } });
    const kept = await changeDestination(b.client, null);
    await retryDelivery(b.client, 'e1', kept, 'project:p');
    expect(a.sent.at(-1)).toEqual({ type: 'export.retryDelivery', payload: { exportId: 'e1', destination: '/picked' } });
    expect(b.sent.at(-1)).toEqual({ type: 'export.retryDelivery', payload: { exportId: 'e1' } });
  });

  it('editor mode hides Scope and Scenes, has no fps, and says what it exports', () => {
    const html = view({ mode: 'editor', format: 'mp4_h265' });
    expect(html).toContain('Export the edited timeline as one video file.');
    expect(html).not.toContain('Scope');
    expect(html).not.toContain('Timeline fps');
    expect(html).toContain('Format');
    expect(html).toContain('MP4 H.264');
  });

  it('editor mode sends export.editor with the format and destination, and no scope', async () => {
    const a = stub({ 'export.editor': { exportId: 'e1', path: 'render' } });
    expect(await startExport(a.client, { mode: 'editor', scope: null, format: 'mp4_h264', destination: '/out' }, 'project:p1')).toEqual({ exportId: 'e1', path: 'render' });
    await startExport(a.client, { mode: 'editor', scope: null, format: 'mp4_h264', destination: null }, 'project:p1');
    expect(a.sent).toEqual([{ type: 'export.editor', payload: { format: 'mp4_h264', destination: '/out' } }, { type: 'export.editor', payload: { format: 'mp4_h264' } }]);
  });

  it('the render path calls the injected render api with the editor project; Cancel aborts it', () => {
    const api = {} as ExportRenderApi;
    const project = { id: 'proj' } as unknown as EditorProject;
    const run = vi.mocked(runEditorRender);
    run.mockResolvedValue('cancelled');
    const r = beginRender({ api, projectId: 'p1', exportId: 'e1', project });
    const arg = run.mock.calls[0]![0];
    expect(arg).toMatchObject({ api, projectId: 'p1', exportId: 'e1', project });
    expect(arg.signal.aborted).toBe(false);
    r.abort();
    expect(arg.signal.aborted).toBe(true);
  });
});
