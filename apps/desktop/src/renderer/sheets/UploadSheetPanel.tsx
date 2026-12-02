// "Upload sheet" panel (W12, reference/canvas-node-spec.html "Upload sheet"): a Name field, a dashed "Choose file" well, the
// selected file with its size, Cancel and Add. The file comes from `sheet.probeUpload` (the engine opens the host file
// dialog, A-31); Add sends `sheet.upload {subjectId, name, path}`, which makes the new named variant. Shown in the shared
// dialog shell so G1 holds: focus moves in, Tab stays inside, Esc closes, focus returns to the opener.
import { useState } from 'react';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { Badge, Button, Input } from '../ui';
import { Dialog } from './Dialog';

export interface PickedFile {
  path: string;
  width: number | null;
  height: number | null;
  ok: boolean;
}

/** G9: the reason, then the next step. */
export const UPLOAD_REFUSED = 'That file is not a PNG or JPG image. Choose a PNG or JPG file.';

const baseName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

export interface UploadSheetPanelViewProps {
  name: string;
  file: PickedFile | null;
  busy: boolean;
  error: string | null;
  onName(name: string): void;
  onChoose(): void;
  onCancel(): void;
  onAdd(): void;
}

export function UploadSheetPanelView(p: UploadSheetPanelViewProps) {
  const ready = p.file !== null && p.file.ok;
  return (
    <>
      <div className="k-field">
        <label className="k-field__label" htmlFor="upload-sheet-name">
          Name
        </label>
        <Input id="upload-sheet-name" value={p.name} disabled={p.busy} onChange={(e) => p.onName(e.target.value)} />
      </div>
      <div
        style={{
          border: '1px dashed var(--border-strong)',
          borderRadius: 'var(--radius-md)',
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
          color: 'var(--text-secondary)',
          font: '400 13px/18px var(--font-sans)',
          textAlign: 'center',
        }}
      >
        <Icon name="upload" size={26} />
        <div>Choose a sheet from this computer</div>
        <span className="k-field__help">PNG or JPG. One image holding every view.</span>
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={p.busy} onClick={p.onChoose}>
          <Icon name="image" size={15} />
          Choose file
        </button>
      </div>
      {p.file !== null && p.file.ok ? (
        <div className="k-section" data-testid="upload-selected">
          <div className="k-overline">Selected file</div>
          <div>
            <div className="k-code">{baseName(p.file.path)}</div>
            <div className="k-node__sub" style={{ marginTop: 4 }}>
              {p.file.width !== null && p.file.height !== null ? `${p.file.width} × ${p.file.height} · ` : ''}copied into the project folder
            </div>
          </div>
        </div>
      ) : null}
      {p.error !== null ? (
        <div role="alert">
          <Badge tone="danger">{p.error}</Badge>
        </div>
      ) : null}
      <div className="k-dialog__actions">
        <Button variant="secondary" onClick={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" disabled={p.busy || !ready || p.name.trim() === ''} onClick={p.onAdd}>
          Add
        </Button>
      </div>
    </>
  );
}

export interface UploadSheetPanelProps {
  projectId: string;
  subjectId: string;
  /** Prefilled variant name (A-30 numbering); the user can change it. */
  defaultName: string;
  onClose(): void;
  /** The new variant, so the node can show it. */
  onAdded?(lookId: string): void;
  /** DL-84 (S12-T03): upload into this variant; without it a variant is created first. */
  lookId?: string;
}

export function UploadSheetPanel({ projectId, subjectId, defaultName, onClose, onAdded, lookId: givenLookId }: UploadSheetPanelProps) {
  const stream = `project:${projectId}` as const;
  const [name, setName] = useState(defaultName);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

  const choose = (): void => {
    setError(null);
    getKine()
      .query('sheet.probeUpload', {}, stream)
      .then((r) => {
        if (r.path === null) return; // the dialog was cancelled: keep what was chosen before
        setFile({ path: r.path, width: r.width, height: r.height, ok: r.ok });
        if (!r.ok) setError(UPLOAD_REFUSED);
      })
      .catch((err: unknown) => setError(message(err)));
  };
  const add = (): void => {
    if (file === null || !file.ok) return;
    setBusy(true);
    setError(null);
    // DL-84: `sheet.upload` targets a variant, so the named variant is created first (S12-T04 replaces this panel).
    (givenLookId !== undefined ? Promise.resolve({ lookId: givenLookId }) : getKine().command('look.create', { subjectId, name: name.trim() }, stream))
      .then((created) => {
        // A stub engine may acknowledge with null; the new look id is only used to show the variant.
        const lookId = (created as { lookId?: string } | null)?.lookId ?? '';
        return getKine()
          .command('sheet.upload', { lookId, path: file.path }, stream)
          .then(() => {
            if (lookId !== '') onAdded?.(lookId);
            onClose();
          });
      })
      .catch((err: unknown) => {
        setError(message(err));
        setBusy(false);
      });
  };
  return (
    <Dialog title="Upload sheet" onClose={onClose}>
      <UploadSheetPanelView name={name} file={file} busy={busy} error={error} onName={setName} onChoose={choose} onCancel={onClose} onAdd={add} />
    </Dialog>
  );
}
