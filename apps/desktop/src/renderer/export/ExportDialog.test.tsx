// Export dialog (V16-T03): the logic runs against a stubbed bridge; the view is checked as markup (no DOM in renderer unit tests).
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { FilmNodeView } from '../canvas/design/FilmNodeView';
import { buildScope, changeDestination, loadFormats, ExportDialogView, firstAvailable, isDeliveryFailure, jobFromUpdate, retryDelivery, startExport, CLIP_FORMATS, type ExportClient, type ExportDialogViewProps } from './ExportDialog';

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
    expect(view()).toMatch(/<option value="mp4_h264" disabled="">MP4 H\.264 · Not available on this computer/);
    expect(view()).not.toMatch(/<option value="mp4_h265" disabled/);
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
    expect(html).toMatch(/>24<\/option><option value="25">25<\/option><option value="30">30/);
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
});
