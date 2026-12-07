// `?fixture=export-dialog` (DL101 behavior spec): the Export dialog on a stub bridge. ProRes 422 HQ is unavailable on this
// "computer"; the destination picker answers a folder the first time and a cancel the second; every command is recorded in
// `window.__kineFixtureCommands`. `window.__kineExportEvents` lets the spec push `export.updated` events to the dialog.
import { useState } from 'react';
import { ExportDialog, type ExportClient, type ExportMode } from '../export/ExportDialog';

type Sent = { type: string; payload: unknown; stream: string }[];
type Listener = (f: { stream: string; fromSeq: number; toSeq: number; events: unknown[] }) => void;

const commands: Sent = [];
const listeners = new Set<Listener>();
let picks = 0;
(window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands = commands;
(window as unknown as { __kineExportEvents: (data: unknown) => void }).__kineExportEvents = (data) =>
  listeners.forEach((l) => l({ stream: 'project:p1', fromSeq: 1, toSeq: 1, events: [{ seq: 1, ts: 1, type: 'export.updated', entityId: 'job1', data }] }));

const client = {
  command: (type: string, payload: unknown, stream = '') => {
    commands.push({ type, payload, stream });
    if (type === 'export.takes' || type === 'export.timeline') return Promise.resolve({ exportId: 'job1' });
    if (type === 'export.chooseDestination') return Promise.resolve({ path: picks++ === 0 ? '/Volumes/Out/Films' : null });
    return Promise.resolve({});
  },
  query: () =>
    Promise.resolve({
      formats: [
        { format: 'mp4_h264', available: true },
        { format: 'mp4_h265', available: true },
        { format: 'mov_prores_422', available: true },
        { format: 'mov_prores_422_hq', available: false, reason: 'No encoder' },
        { format: 'edl', available: true },
        { format: 'fcpxml', available: true },
      ],
    }),
  subscribe: (_s: string, _a: number | null, onFrame: Listener) => {
    listeners.add(onFrame);
    return () => void listeners.delete(onFrame);
  },
} as unknown as ExportClient;

const SCENES = [
  { id: 's1', no: 'S01', title: 'Kitchen' },
  { id: 's2', no: 'S02', title: 'Street' },
];

export default function ExportDialogFixture() {
  const [mode, setMode] = useState<ExportMode | null>(null);
  return (
    <div style={{ padding: 24, display: 'flex', gap: 8 }}>
      <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setMode('clips')}>Export clips</button>
      <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setMode('timeline')}>Export timeline</button>
      {mode !== null ? <ExportDialog mode={mode} projectId="p1" scenes={SCENES} destination="/Users/me/Exports" client={client} onClose={() => setMode(null)} /> : null}
    </div>
  );
}
